'use strict';

// The editor side of ReList: a CodeMirror 6 extension that puts a
// six-dot handle before every task line and moves the item when the handle is
// dragged. It works the same on desktop and mobile: Pointer Events cover the
// mouse, touch and pen, and the CSS decides when the handles show.
//
// Everything is created in, and listens on, the window the editor is in, so
// it also works in pop-out windows.

const { setIcon } = require('obsidian');
const { ViewPlugin, Decoration, WidgetType, EditorView } = require('@codemirror/view');
const { StateField, StateEffect, RangeSetBuilder, Facet } = require('@codemirror/state');
const { handleOffset, findItemEnd, isNoopDrop, computeMove } = require('./list-lines');

const AUTOSCROLL_ZONE = 48; // px from the editor's top or bottom edge
const AUTOSCROLL_MAX = 18; // px per frame at the very edge

// The "Every list item" setting: false gives handles to tasks only.
const everyListItemFacet = Facet.define({ combine: (values) => values.some(Boolean) });

// ── The lines being dragged, dimmed ─────────────────────────────────────────

const setDragSource = StateEffect.define(); // value: { from, to } or null

const dragSourceField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(setDragSource)) continue;
      if (!e.value) { deco = Decoration.none; continue; }
      const builder = new RangeSetBuilder();
      const doc = tr.state.doc;
      for (let n = doc.lineAt(e.value.from).number; n <= doc.lineAt(e.value.to).number; n++) {
        const line = doc.line(n);
        builder.add(line.from, line.from, Decoration.line({ class: 'relist-source' }));
      }
      deco = builder.finish();
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ── The handle ──────────────────────────────────────────────────────────────

class HandleWidget extends WidgetType {
  eq() { return true; }

  toDOM(view) {
    // A zero-width anchor at the list marker; the handle hangs to its left,
    // so the text does not move.
    const anchor = view.dom.ownerDocument.createElement('span');
    anchor.className = 'relist-anchor';
    const handle = anchor.createSpan({ cls: 'relist-handle', attr: { 'aria-label': 'Drag to move' } });
    setIcon(handle, 'grip-vertical');

    handle.addEventListener('pointerdown', (e) => startDrag(view, handle, e));
    // On touch screens, keep the tap from focusing the editor, opening the
    // keyboard or starting a text selection.
    handle.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    handle.addEventListener('contextmenu', (e) => e.preventDefault());
    return anchor;
  }

  // CodeMirror leaves events on the handle alone: no cursor placement.
  ignoreEvent() { return true; }
}

const HANDLE = Decoration.widget({ widget: new HandleWidget(), side: -1 });

function buildHandles(view) {
  const builder = new RangeSetBuilder();
  const doc = view.state.doc;
  const everyListItem = view.state.facet(everyListItemFacet);
  let lastLine = 0;
  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (line.number > lastLine) {
        lastLine = line.number;
        const offset = handleOffset(line.text, everyListItem);
        if (offset >= 0) builder.add(line.from + offset, line.from + offset, HANDLE);
      }
      pos = line.to + 1;
    }
  }
  return builder.finish();
}

const handlesPlugin = ViewPlugin.fromClass(
  class {
    constructor(view) { this.view = view; this.decorations = buildHandles(view); }
    update(u) {
      const settingChanged = u.startState.facet(everyListItemFacet) !== u.state.facet(everyListItemFacet);
      if (u.docChanged || u.viewportChanged || settingChanged) this.decorations = buildHandles(u.view);
    }
    destroy() {
      if (activeSession && activeSession.view === this.view) activeSession.cancel();
    }
  },
  { decorations: (p) => p.decorations },
);

// ── Dragging ────────────────────────────────────────────────────────────────

let activeSession = null;

function startDrag(view, handle, e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  if (activeSession) activeSession.cancel();

  const doc = view.state.doc;
  const line = doc.lineAt(view.posAtDOM(handle));
  const start = line.number - 1;
  const end = findItemEnd((i) => doc.line(i + 1).text, doc.lines, start, view.state.tabSize);
  const markerPos = line.from + Math.max(handleOffset(line.text, view.state.facet(everyListItemFacet)), 0);
  activeSession = new DragSession(view, start, end, markerPos, e);
}

class DragSession {
  constructor(view, start, end, markerPos, e) {
    this.view = view;
    this.start = start;
    this.end = end;
    this.startDoc = view.state.doc; // a change while dragging cancels the drop
    this.target = null;
    this.y = e.clientY;
    this.pointerId = e.pointerId;
    this.body = view.dom.ownerDocument.body;
    this.win = view.dom.ownerDocument.defaultView;

    // The drop line starts at the dragged item's indentation, to show that
    // the item keeps it.
    const content = view.contentDOM.getBoundingClientRect();
    const marker = view.coordsAtPos(markerPos);
    this.left = marker ? marker.left : content.left;
    this.right = content.right;

    this.overlay = this.body.createDiv({ cls: 'relist-drag-overlay' });
    this.indicator = this.body.createDiv({ cls: 'relist-indicator' });
    this.indicator.hide();
    view.dispatch({
      effects: setDragSource.of({ from: this.startDoc.line(start + 1).from, to: this.startDoc.line(end + 1).from }),
    });

    this.onMove = (ev) => { if (ev.pointerId === this.pointerId) { this.y = ev.clientY; this.updateTarget(); } };
    this.onUp = (ev) => { if (ev.pointerId === this.pointerId) this.finish(); };
    this.onCancel = (ev) => { if (ev.pointerId === this.pointerId) this.cancel(); };
    this.onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); this.cancel(); } };
    this.win.addEventListener('pointermove', this.onMove);
    this.win.addEventListener('pointerup', this.onUp);
    this.win.addEventListener('pointercancel', this.onCancel);
    this.win.addEventListener('keydown', this.onKey, true);

    this.frame = this.win.requestAnimationFrame(() => this.autoscroll());
    this.updateTarget();
  }

  // Finds the line boundary nearest the pointer and shows the drop line there.
  updateTarget() {
    const view = this.view;
    const scroller = view.scrollDOM.getBoundingClientRect();
    const y = Math.min(Math.max(this.y, scroller.top), scroller.bottom);
    const docY = y - view.documentTop;
    // A block is one line, or several lines shown as one (a table, an embed).
    const block = view.lineBlockAtHeight(docY);
    const doc = view.state.doc;
    const before = docY < block.top + block.height / 2;
    const target = before ? doc.lineAt(block.from).number - 1 : doc.lineAt(block.to).number;

    if (isNoopDrop(this.start, this.end, target)) {
      this.target = null;
      this.indicator.hide();
      return;
    }
    this.target = target;
    const lineY = (before ? block.top : block.bottom) + view.documentTop;
    this.indicator.setCssStyles({
      top: `${lineY - 1}px`,
      left: `${this.left}px`,
      width: `${Math.max(this.right - this.left, 24)}px`,
    });
    this.indicator.show();
  }

  // Scrolls the editor while the pointer is near its top or bottom edge.
  autoscroll() {
    const scroller = this.view.scrollDOM;
    const r = scroller.getBoundingClientRect();
    let dy = 0;
    if (this.y < r.top + AUTOSCROLL_ZONE) dy = -AUTOSCROLL_MAX * Math.min(1, (r.top + AUTOSCROLL_ZONE - this.y) / AUTOSCROLL_ZONE);
    else if (this.y > r.bottom - AUTOSCROLL_ZONE) dy = AUTOSCROLL_MAX * Math.min(1, (this.y - (r.bottom - AUTOSCROLL_ZONE)) / AUTOSCROLL_ZONE);
    if (dy) {
      const before = scroller.scrollTop;
      scroller.scrollTop += dy;
      if (scroller.scrollTop !== before) this.updateTarget();
    }
    this.frame = this.win.requestAnimationFrame(() => this.autoscroll());
  }

  finish() {
    const target = this.target;
    this.cleanup();
    const view = this.view;
    if (target === null || view.state.doc !== this.startDoc) {
      view.dispatch({ effects: setDragSource.of(null) });
      return;
    }
    const doc = view.state.doc;
    const changes = computeMove({
      lineCount: doc.lines,
      length: doc.length,
      lineFrom: (i) => doc.line(i + 1).from,
      lineTo: (i) => doc.line(i + 1).to,
      slice: (from, to) => doc.sliceString(from, to),
    }, this.start, this.end, target);
    view.dispatch({
      changes: changes || [],
      effects: setDragSource.of(null),
      userEvent: 'move.line',
    });
  }

  cancel() {
    this.cleanup();
    this.view.dispatch({ effects: setDragSource.of(null) });
  }

  cleanup() {
    if (activeSession === this) activeSession = null;
    this.win.cancelAnimationFrame(this.frame);
    this.win.removeEventListener('pointermove', this.onMove);
    this.win.removeEventListener('pointerup', this.onUp);
    this.win.removeEventListener('pointercancel', this.onCancel);
    this.win.removeEventListener('keydown', this.onKey, true);
    this.indicator.remove();
    this.overlay.remove();
  }
}

/**
 * The editor extension: handles on task lines (or on every list item when
 * everyListItem is true), and dragging them.
 */
function reListExtension(everyListItem) {
  return [everyListItemFacet.of(everyListItem), dragSourceField, handlesPlugin];
}

/** Cancels a drag in progress, e.g. when the plugin unloads. */
function cancelActiveDrag() {
  if (activeSession) activeSession.cancel();
}

module.exports = { reListExtension, cancelActiveDrag };
