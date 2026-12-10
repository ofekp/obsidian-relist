'use strict';

// Pure text logic for ReList: which lines get a handle, what a drag moves,
// and the edit that moves it. No Obsidian or CodeMirror here, so it is tested
// on its own (tests/list-lines.test.js).

// A task line: indentation, a list marker (-, *, + or 1. / 1)), spaces, then
// a checkbox such as [ ], [x] or [/], followed by a space or the line's end.
const TASK_RE = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+\[.\](?:[ \t]|$)/;

/** Offset of the list marker in a task line, or -1 when it is not a task line. */
function taskMarkerOffset(text) {
  const m = TASK_RE.exec(text);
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

module.exports = { TASK_RE, taskMarkerOffset, indentWidth, findItemEnd, isNoopDrop, computeMove };
