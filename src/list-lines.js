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
 * `target` (0..lineCount; lineCount means after the last line). The lines move
 * as they are, indentation included. Returns null when nothing would change.
 *
 * `doc` is { lineCount, length, lineFrom(i), lineTo(i), slice(from, to) }.
 * The changes are in the original document's positions, as CodeMirror takes
 * them: one deletion and one insertion.
 */
function computeMove(doc, start, end, target) {
  if (isNoopDrop(start, end, target)) return null;
  const n = doc.lineCount;
  const text = doc.slice(doc.lineFrom(start), doc.lineTo(end));

  // Take the lines out with the line break after them; if they are the last
  // lines, with the line break before them instead.
  const del = end < n - 1
    ? { from: doc.lineFrom(start), to: doc.lineFrom(end + 1) }
    : { from: doc.lineTo(start - 1), to: doc.lineTo(end) };

  const ins = target < n
    ? { from: doc.lineFrom(target), insert: text + '\n' }
    : { from: doc.length, insert: '\n' + text };

  return [del, ins];
}

module.exports = { TASK_RE, LIST_RE, handleOffset, indentWidth, findItemEnd, isNoopDrop, computeMove };
