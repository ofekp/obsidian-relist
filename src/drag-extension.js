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
const { indentUnit, getIndentUnit } = require('@codemirror/language');
const {
  handleOffset, findItemEnd, isNoopDrop, computeMove, canIndent, canOutdent, shiftIndent,
} = require('./list-lines');

const AUTOSCROLL_ZONE = 48; // px from the editor's top or bottom edge
const AUTOSCROLL_MAX = 18; // px per frame at the very edge

// How far sideways the pointer goes, at least, before a drop indents or
// outdents the item: this share of one level's width, and never less than
// INDENT_MIN_PX, so a slightly crooked drag up or down does not do it.
const INDENT_SHARE = 0.75;
const INDENT_MIN_PX = 20;

// The most lines the faint copy shows; a longer item is cut off there.
const GHOST_MAX_LINES = 30;

const DEFAULT_OPTIONS = {
  everyListItem: false, // false gives handles to tasks only
  dragGhost: false, // a faint copy of the item follows the pointer
  dragToIndent: true, // dragging sideways indents or outdents the item
};

// The plugin's settings, as the editor sees them.
const optionsFacet = Facet.define({
  combine: (values) => Object.assign({}, DEFAULT_OPTIONS, ...values),
});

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
  const everyListItem = view.state.facet(optionsFacet).everyListItem;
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
      const settingChanged = u.startState.facet(optionsFacet).everyListItem
        !== u.state.facet(optionsFacet).everyListItem;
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
  const markerPos = line.from + Math.max(handleOffset(line.text, view.state.facet(optionsFacet).everyListItem), 0);
  activeSession = new DragSession(view, start, end, markerPos, e);
}

class DragSession {
  constructor(view, start, end, markerPos, e) {
    this.view = view;
    this.start = start;
    this.end = end;
    this.startDoc = view.state.doc; // a change while dragging cancels the drop
    this.target = null;
    this.level = 0; // -1, 0 or 1: the indentation change the drop makes
    this.x0 = e.clientX;
    this.y0 = e.clientY;
    this.x = e.clientX;
    this.y = e.clientY;
    this.pointerId = e.pointerId;
    this.body = view.dom.ownerDocument.body;
    this.win = view.dom.ownerDocument.defaultView;

    const options = view.state.facet(optionsFacet);
    const tabSize = view.state.tabSize;
    this.tabSize = tabSize;
    this.getLine = (i) => this.startDoc.line(i + 1).text;
    // One level of indentation, as the editor's Tab key adds it ("\t" or
    // spaces), and its width on screen.
    this.unit = view.state.facet(indentUnit);
    this.unitPx = Math.max(getIndentUnit(view.state), 1) * view.defaultCharacterWidth;
    this.dragToIndent = options.dragToIndent;
    this.canIndentHere = (target) => canIndent(this.getLine, start, end, target, tabSize);
    this.outdentable = canOutdent(this.getLine(start), tabSize);

    // The drop line starts at the dragged item's indentation, to show that
    // the item keeps it.
    const content = view.contentDOM.getBoundingClientRect();
    const marker = view.coordsAtPos(markerPos);
    this.left = marker ? marker.left : content.left;
    this.right = content.right;

    // Made before the dragged lines are dimmed, so the copy is not.
    this.ghost = options.dragGhost ? this.makeGhost() : null;
    this.overlay = this.body.createDiv({ cls: 'relist-drag-overlay' });
    this.indicator = this.body.createDiv({ cls: 'relist-indicator' });
    this.indicator.hide();
    view.dispatch({
      effects: setDragSource.of({ from: this.startDoc.line(start + 1).from, to: this.startDoc.line(end + 1).from }),
    });

    this.onMove = (ev) => {
      if (ev.pointerId !== this.pointerId) return;
      this.x = ev.clientX;
      this.y = ev.clientY;
      this.moveGhost();
      this.updateTarget();
    };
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

  // A faint copy of the dragged lines, as the editor shows them, that
  // follows the pointer. Only the lines on screen are copied. It goes in the
  // editor, so the note's styles apply to it.
  makeGhost() {
    const view = this.view;
    const doc = this.startDoc;
    const ghost = view.dom.createDiv({ cls: 'relist-ghost cm-content' });
    let top = null;
    const last = Math.min(this.end, this.start + GHOST_MAX_LINES - 1);
    for (let n = this.start + 1; n <= last + 1; n++) {
      const line = doc.line(n);
      if (line.from < view.viewport.from || line.from > view.viewport.to) continue;
      const lineEl = this.lineElement(line.from);
      if (!lineEl) continue;
      if (top === null) top = lineEl.getBoundingClientRect().top;
      const copy = lineEl.cloneNode(true);
      copy.classList.remove('cm-active', 'relist-source');
      copy.querySelectorAll('.relist-anchor').forEach((el) => el.remove());
      copy.removeAttribute('contenteditable');
      ghost.appendChild(copy);
    }
    if (top === null) { ghost.remove(); return null; }
    const content = view.contentDOM.getBoundingClientRect();
    ghost.setCssStyles({ left: `${content.left}px`, top: `${top}px`, width: `${content.width}px` });
    // An Obsidian container around the editor (with a transform or CSS
    // containment) can make "fixed" count from itself rather than the
    // window. Measure where the copy landed and move it by the difference, so
    // it starts right over the dragged lines.
    const placed = ghost.getBoundingClientRect();
    ghost.setCssStyles({
      left: `${2 * content.left - placed.left}px`,
      top: `${2 * top - placed.top}px`,
    });
    return ghost;
  }

  // The .cm-line element that shows the line at `pos`, or null.
  lineElement(pos) {
    let node = this.view.domAtPos(pos).node;
    while (node && node.parentNode !== this.view.contentDOM) node = node.parentNode;
    return node && node.nodeType === 1 ? node : null;
  }

  moveGhost() {
    if (!this.ghost) return;
    this.ghost.style.transform = `translate(${this.x - this.x0}px, ${this.y - this.y0}px)`;
  }

  // The indentation change the pointer asks for: 1 when it has gone right of
  // where the drag started, -1 when it has gone left, else 0.
  requestedLevel() {
    if (!this.dragToIndent) return 0;
    const dx = this.x - this.x0;
    const threshold = Math.max(this.unitPx * INDENT_SHARE, INDENT_MIN_PX);
    if (dx >= threshold) return 1;
    if (dx <= -threshold) return -1;
    return 0;
  }

  // Finds the line boundary nearest the pointer and shows the drop line
  // there, shifted right or left when the drop indents or outdents the item.
  updateTarget() {
    const view = this.view;
    const scroller = view.scrollDOM.getBoundingClientRect();
    const y = Math.min(Math.max(this.y, scroller.top), scroller.bottom);
    const docY = y - view.documentTop;
    // A block is one line, or several lines shown as one (a table, an embed).
    const block = view.lineBlockAtHeight(docY);
    const doc = view.state.doc;
    const before = docY < block.top + block.height / 2;
    let target = before ? doc.lineAt(block.from).number - 1 : doc.lineAt(block.to).number;
    let lineY = before ? block.top : block.bottom;

    // A drop where the item already is only changes its indentation; the
    // drop line goes above the item.
    const inPlace = isNoopDrop(this.start, this.end, target);
    if (inPlace) {
      target = this.start;
      lineY = view.lineBlockAt(this.startDoc.line(this.start + 1).from).top;
    }

    let level = this.requestedLevel();
    // Indent only under a list item that can be the item's parent.
    if (level > 0 && !this.canIndentHere(target)) level = 0;
    if (level < 0 && !this.outdentable) level = 0;

    if (inPlace && level === 0) {
      this.target = null;
      this.level = 0;
      this.indicator.hide();
      return;
    }
    this.target = target;
    this.level = level;
    const left = this.left + level * this.unitPx;
    this.indicator.toggleClass('relist-indicator-indent', level > 0);
    this.indicator.toggleClass('relist-indicator-outdent', level < 0);
    this.indicator.setCssStyles({
      top: `${lineY + view.documentTop - 1}px`,
      left: `${left}px`,
      width: `${Math.max(this.right - left, 24)}px`,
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
    const level = this.level;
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
    }, this.start, this.end, target,
    level ? (text) => shiftIndent(text, level, this.unit, this.tabSize) : undefined);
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
    if (this.ghost) this.ghost.remove();
  }
}

/**
 * The editor extension: handles on task lines (or on every list item when
 * options.everyListItem is true), and dragging them. `options` holds the
 * plugin's settings; see DEFAULT_OPTIONS.
 */
function reListExtension(options) {
  return [optionsFacet.of(options || {}), dragSourceField, handlesPlugin];
}

/** Cancels a drag in progress, e.g. when the plugin unloads. */
function cancelActiveDrag() {
  if (activeSession) activeSession.cancel();
}

module.exports = { reListExtension, cancelActiveDrag };
