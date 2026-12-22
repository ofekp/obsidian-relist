'use strict';

// Pure text logic for ReList: which lines get a handle, what a drag moves,
// and the edit that moves it. No Obsidian or CodeMirror here, so it is tested
// on its own (tests/list-lines.test.js).

// Lines that get a handle by default: a task that is open, done or in
// progress ("[ ]", "[x]" or "[X]", "[/]"), after any indentation and a bullet
// (-, * or +) or number (1. or 1)), e.g. "- [ ]", "* [x]" or "1. [/]".
const TASK_RE = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+\[[ xX/]\](?:[ \t]|$)/;

// With the "Every list item" setting: any bullet (-, * or +) or numbered item
// (1. or 1)), with or without a checkbox. The marker needs a space after it.
const LIST_RE = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]/;

// A horizontal rule such as "- - -" or "* * *" looks like a list item to
// LIST_RE but is not one.
const RULE_RE = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/**
 * Offset of the list marker where the handle goes, or -1 when the line gets
 * no handle. everyListItem: false means tasks only (TASK_RE), true means
 * every list item (LIST_RE).
 */
function handleOffset(text, everyListItem) {
  if (everyListItem && RULE_RE.test(text)) return -1;
  const m = (everyListItem ? LIST_RE : TASK_RE).exec(text);
  return m ? m[1].length : -1;
}

/** Width of a line's leading whitespace, with tabs expanded to tabSize. */
function indentWidth(text, tabSize) {
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') width += 1;
    else if (ch === '\t') width += tabSize - (width % tabSize);
    else break;
  }
  return width;
}

/**
 * The last line (0-based) of the item that starts at line `start`: the item
 * and every line after it that is indented deeper (its sub-items and wrapped
 * text). Blank lines between them belong to the item; blank lines after its
 * last deeper line do not.
 */
function findItemEnd(getLine, lineCount, start, tabSize) {
  const base = indentWidth(getLine(start), tabSize);
  let end = start;
  for (let i = start + 1; i < lineCount; i++) {
    const text = getLine(i);
    if (text.trim() === '') continue;
    if (indentWidth(text, tabSize) <= base) break;
    end = i;
  }
  return end;
}

/**
 * Whether dropping lines start..end before line `target` leaves the document
 * as it is: a drop inside the moved lines, or right before or after them.
 */
function isNoopDrop(start, end, target) {
  return target >= start && target <= end + 1;
}

/**
 * The changes that move lines start..end (0-based, inclusive) to before line
 * `target` (0..lineCount; lineCount means after the last line). Without
 * `transform` the lines move as they are, indentation included; with it, they
 * are put down as transform(text) instead (see shiftIndent). A drop where the
 * lines already are (see isNoopDrop) then changes them in place. Returns null
 * when nothing would change.
 *
 * `doc` is { lineCount, length, lineFrom(i), lineTo(i), slice(from, to) }.
 * The changes are in the original document's positions, as CodeMirror takes
 * them: one deletion and one insertion, or one replacement in place.
 */
function computeMove(doc, start, end, target, transform) {
  const n = doc.lineCount;
  const from = doc.lineFrom(start);
  const to = doc.lineTo(end);
  const original = doc.slice(from, to);
  const text = transform ? transform(original) : original;

  if (isNoopDrop(start, end, target)) {
    return text === original ? null : [{ from, to, insert: text }];
  }

  // Take the lines out with the line break after them; if they are the last
  // lines, with the line break before them instead.
  const del = end < n - 1
    ? { from, to: doc.lineFrom(end + 1) }
    : { from: doc.lineTo(start - 1), to };

  const ins = target < n
    ? { from: doc.lineFrom(target), insert: text + '\n' }
    : { from: doc.length, insert: '\n' + text };

  return [del, ins];
}

/** Whether a line is a list item: a bullet or number, not a horizontal rule. */
function isListItem(text) {
  return LIST_RE.test(text) && !RULE_RE.test(text);
}

/**
 * The indentation width of the list item that lines start..end would follow
 * if dropped before line `target`: the nearest list item above the drop,
 * leaving out the moved lines themselves, blank lines, and indented text that
 * belongs to an item (wrapped text, for example). -1 when there is none: the
 * top of the note, or text that is not in a list.
 */
function precedingItemIndent(getLine, start, end, target, tabSize) {
  for (let i = target - 1; i >= 0; i--) {
    if (i >= start && i <= end) continue;
    const text = getLine(i);
    if (text.trim() === '') continue;
    const width = indentWidth(text, tabSize);
    if (isListItem(text)) return width;
    if (width === 0) return -1;
  }
  return -1;
}

/**
 * Whether the item at lines start..end can be indented one level when it is
 * dropped before line `target`: only when a list item above the drop can be
 * its parent, that is, one indented at least as deep as the item is now.
 * Dropped where it is (target start), that is the item above it.
 */
function canIndent(getLine, start, end, target, tabSize) {
  const above = precedingItemIndent(getLine, start, end, target, tabSize);
  return above >= 0 && indentWidth(getLine(start), tabSize) <= above;
}

/** Whether the item that starts with line `text` can be outdented: it is indented. */
function canOutdent(text, tabSize) {
  return indentWidth(text, tabSize) > 0;
}

/** `line` without its first `cols` columns of indentation. */
function dropColumns(line, cols, tabSize) {
  let width = 0;
  let i = 0;
  while (i < line.length && width < cols) {
    const ch = line[i];
    if (ch === ' ') width += 1;
    else if (ch === '\t') width += tabSize - (width % tabSize);
    else break;
    i++;
  }
  // A tab that goes past `cols` leaves the rest of its width as spaces.
  return ' '.repeat(Math.max(0, width - cols)) + line.slice(i);
}

/**
 * Lines `text` (an item with its sub-items) indented one level (delta 1) or
 * outdented one level (delta -1). `unit` is one level of indentation, such as
 * "\t" or "    ". Outdenting takes the same width off every line, at most
 * what the first line has, so sub-items stay under the item. Blank lines are
 * left as they are.
 */
function shiftIndent(text, delta, unit, tabSize) {
  const lines = text.split('\n');
  if (delta > 0) {
    return lines.map((l) => (l.trim() === '' ? l : unit + l)).join('\n');
  }
  if (delta < 0) {
    const cols = Math.min(indentWidth(unit, tabSize), indentWidth(lines[0], tabSize));
    return lines.map((l) => (l.trim() === '' ? l : dropColumns(l, cols, tabSize))).join('\n');
  }
  return text;
}

module.exports = {
  TASK_RE, LIST_RE, handleOffset, indentWidth, findItemEnd, isNoopDrop, computeMove,
  isListItem, precedingItemIndent, canIndent, canOutdent, shiftIndent,
};
