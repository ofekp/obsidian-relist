const {
  handleOffset, indentWidth, findItemEnd, isNoopDrop, computeMove,
  isListItem, precedingItemIndent, canIndent, canOutdent, shiftIndent,
} = require('../src/list-lines');

// A document made from a string, shaped like the `doc` computeMove expects.
function makeDoc(str) {
  const lines = str.split('\n');
  const starts = [];
  let pos = 0;
  for (const l of lines) { starts.push(pos); pos += l.length + 1; }
  return {
    lines,
    lineCount: lines.length,
    length: str.length,
    lineFrom: (i) => starts[i],
    lineTo: (i) => starts[i] + lines[i].length,
    slice: (from, to) => str.slice(from, to),
  };
}

// Applies changes given in original positions, as CodeMirror does.
function apply(str, changes) {
  const sorted = [...changes].sort((a, b) => (b.from - a.from) || ((b.to ?? b.from) - (a.to ?? a.from)));
  let out = str;
  for (const c of sorted) out = out.slice(0, c.from) + (c.insert ?? '') + out.slice(c.to ?? c.from);
  return out;
}

function move(str, start, end, target, transform) {
  const changes = computeMove(makeDoc(str), start, end, target, transform);
  return changes ? apply(str, changes) : str;
}

describe('handleOffset, tasks only (the default)', () => {
  test.each([
    ['- [ ] open', 0],
    ['- [x] done', 0],
    ['- [X] done', 0],
    ['- [/] in progress', 0],
    ['- [ ]', 0],
    ['\t- [ ] tab', 1],
    ['    - [x] spaces', 4],
    ['* [ ] star task', 0],
    ['+ [x] plus task', 0],
    ['1. [ ] numbered task', 0],
    ['12) [/] numbered task', 0],
    ['\t* [ ] nested star task', 1],
  ])('%j gets a handle', (text, offset) => {
    expect(handleOffset(text, false)).toBe(offset);
  });

  test.each([
    ['- [?] other status'],
    ['- [-] cancelled'],
    ['* [?] other status'],
    ['- plain bullet'],
    ['* star'],
    ['1. numbered'],
    ['[ ] no marker'],
    ['-[ ] no space'],
    ['- [ ]x no space after'],
    ['- [] empty box'],
    ['text - [ ] later'],
  ])('%j gets none', (text) => {
    expect(handleOffset(text, false)).toBe(-1);
  });
});

describe('handleOffset, every list item', () => {
  test.each([
    ['- [ ] task', 0],
    ['- [?] other status', 0],
    ['* [ ] star task', 0],
    ['- plain bullet', 0],
    ['* star', 0],
    ['+ plus', 0],
    ['1. numbered', 0],
    ['12) numbered', 0],
    ['\t\t- nested', 2],
    ['- ', 0],
  ])('%j gets a handle', (text, offset) => {
    expect(handleOffset(text, true)).toBe(offset);
  });

  test.each([
    ['-'],
    ['-no space'],
    ['1.no space'],
    ['---'],
    ['- - -'],
    ['* * *'],
    ['paragraph'],
    ['# heading'],
  ])('%j gets none', (text) => {
    expect(handleOffset(text, true)).toBe(-1);
  });
});

describe('indentWidth', () => {
  test('expands tabs to the tab size', () => {
    expect(indentWidth('\t- a', 4)).toBe(4);
    expect(indentWidth('  \t- a', 4)).toBe(4);
    expect(indentWidth('\t\t- a', 2)).toBe(4);
    expect(indentWidth('- a', 4)).toBe(0);
  });
});

describe('findItemEnd', () => {
  const end = (str, start) => {
    const lines = str.split('\n');
    return findItemEnd((i) => lines[i], lines.length, start, 4);
  };

  test('a line with no deeper lines is the whole item', () => {
    expect(end('- [ ] a\n- [ ] b', 0)).toBe(0);
  });

  test('takes sub-items and stops at the next sibling', () => {
    expect(end('- [ ] a\n\t- [ ] a1\n\t\t- [ ] a1x\n- [ ] b', 0)).toBe(2);
  });

  test('a sub-item stops at its parent\'s next sibling', () => {
    expect(end('- [ ] a\n\t- [ ] a1\n\t- [ ] a2\n- [ ] b', 1)).toBe(1);
  });

  test('keeps blank lines between sub-items, not after the last one', () => {
    expect(end('- [ ] a\n\t- [ ] a1\n\n\t- [ ] a2\n\n- [ ] b', 0)).toBe(3);
  });

  test('stops at a less indented line of any kind', () => {
    expect(end('\t- [ ] a\n\t\t- [ ] a1\nparagraph', 0)).toBe(1);
  });
});

describe('isNoopDrop', () => {
  test('drops on or next to the moved lines change nothing', () => {
    expect(isNoopDrop(2, 4, 2)).toBe(true);
    expect(isNoopDrop(2, 4, 5)).toBe(true);
    expect(isNoopDrop(2, 4, 3)).toBe(true);
    expect(isNoopDrop(2, 4, 1)).toBe(false);
    expect(isNoopDrop(2, 4, 6)).toBe(false);
  });
});

describe('computeMove', () => {
  const doc = 'a\nb\nc\nd';

  test('moves a line up', () => {
    expect(move(doc, 2, 2, 0)).toBe('c\na\nb\nd');
  });

  test('moves a line down', () => {
    expect(move(doc, 0, 0, 3)).toBe('b\nc\na\nd');
  });

  test('moves a line to the end', () => {
    expect(move(doc, 1, 1, 4)).toBe('a\nc\nd\nb');
  });

  test('moves the last line up', () => {
    expect(move(doc, 3, 3, 1)).toBe('a\nd\nb\nc');
  });

  test('moves the last line to the top', () => {
    expect(move(doc, 3, 3, 0)).toBe('d\na\nb\nc');
  });

  test('moves several lines, indentation as it is', () => {
    const src = '- [ ] a\n\t- [ ] a1\n- [ ] b\n- [ ] c';
    expect(move(src, 0, 1, 4)).toBe('- [ ] b\n- [ ] c\n- [ ] a\n\t- [ ] a1');
    expect(move(src, 0, 1, 3)).toBe('- [ ] b\n- [ ] a\n\t- [ ] a1\n- [ ] c');
  });

  test('moves an indented item to a place with no parent', () => {
    expect(move('# T\n- [ ] a\n\t- [ ] a1', 2, 2, 0)).toBe('\t- [ ] a1\n# T\n- [ ] a');
  });

  test('keeps a trailing newline', () => {
    expect(move('a\nb\n', 0, 0, 2)).toBe('b\na\n');
  });

  test('moves the last line above an empty line', () => {
    expect(move('p\n\nb', 2, 2, 1)).toBe('p\nb\n');
  });

  test('returns null for a drop that changes nothing', () => {
    expect(computeMove(makeDoc(doc), 1, 2, 3)).toBeNull();
  });
});

describe('computeMove with a transform', () => {
  const indent = (t) => shiftIndent(t, 1, '\t', 4);
  const outdent = (t) => shiftIndent(t, -1, '\t', 4);

  test('indents an item as it moves', () => {
    const src = '- [ ] a\n- [ ] b\n- [ ] c';
    expect(move(src, 2, 2, 1, indent)).toBe('- [ ] a\n\t- [ ] c\n- [ ] b');
  });

  test('outdents an item and its sub-items as they move', () => {
    const src = '- [ ] a\n\t- [ ] a1\n\t\t- [ ] a2\n- [ ] b';
    expect(move(src, 1, 2, 4, outdent)).toBe('- [ ] a\n- [ ] b\n- [ ] a1\n\t- [ ] a2');
  });

  test('indents in place, for a drop where the item is', () => {
    const src = '- [ ] a\n- [ ] b\n\t- [ ] b1\n- [ ] c';
    expect(move(src, 1, 2, 1, indent)).toBe('- [ ] a\n\t- [ ] b\n\t\t- [ ] b1\n- [ ] c');
    expect(move(src, 1, 2, 3, indent)).toBe('- [ ] a\n\t- [ ] b\n\t\t- [ ] b1\n- [ ] c');
  });

  test('outdents the last line in place', () => {
    expect(move('- a\n\t- b', 1, 1, 1, outdent)).toBe('- a\n- b');
  });

  test('returns null when the transform changes nothing in place', () => {
    expect(computeMove(makeDoc('a\nb'), 0, 0, 0, (t) => t)).toBeNull();
  });
});

describe('isListItem', () => {
  test.each([
    ['- a', true],
    ['\t* [ ] b', true],
    ['1. c', true],
    ['- - -', false],
    ['text', false],
    ['-no space', false],
  ])('%j -> %s', (text, expected) => {
    expect(isListItem(text)).toBe(expected);
  });
});

describe('precedingItemIndent and canIndent', () => {
  const lines = (str) => { const l = str.split('\n'); return (i) => l[i]; };

  test('finds the item above the drop', () => {
    const get = lines('- a\n\t- a1\n- b');
    expect(precedingItemIndent(get, 2, 2, 2, 4)).toBe(4);
    expect(precedingItemIndent(get, 2, 2, 1, 4)).toBe(0);
  });

  test('skips the moved lines, blank lines and wrapped text', () => {
    const get = lines('- a\n  wrapped\n\n- b\n- c');
    expect(precedingItemIndent(get, 3, 3, 4, 4)).toBe(0);
    expect(precedingItemIndent(get, 4, 4, 3, 4)).toBe(0);
  });

  test('is -1 at the top of the note or after text that is not a list', () => {
    expect(precedingItemIndent(lines('- a\n- b'), 0, 0, 0, 4)).toBe(-1);
    expect(precedingItemIndent(lines('# Title\n- a'), 1, 1, 1, 4)).toBe(-1);
    expect(precedingItemIndent(lines('- x\npara\n- a'), 2, 2, 2, 4)).toBe(-1);
  });

  test('indents only under an item that can be the parent', () => {
    const get = lines('- a\n- b\n\t- b1\n\t- b2');
    expect(canIndent(get, 1, 3, 1, 4)).toBe(true); // b under a
    expect(canIndent(get, 0, 0, 0, 4)).toBe(false); // nothing above a
    expect(canIndent(get, 3, 3, 1, 4)).toBe(false); // b2 after a: a is not deep enough
    expect(canIndent(get, 3, 3, 3, 4)).toBe(true); // b2 under b1
    expect(canIndent(get, 2, 2, 2, 4)).toBe(false); // b1 is already b's child
  });

  test('canOutdent needs indentation', () => {
    expect(canOutdent('- a', 4)).toBe(false);
    expect(canOutdent('\t- a', 4)).toBe(true);
    expect(canOutdent('  - a', 4)).toBe(true);
  });
});

describe('shiftIndent', () => {
  test('indents every line but blank ones', () => {
    expect(shiftIndent('- a\n\n\t- b', 1, '\t', 4)).toBe('\t- a\n\n\t\t- b');
    expect(shiftIndent('- a', 1, '    ', 4)).toBe('    - a');
  });

  test('outdents by one level', () => {
    expect(shiftIndent('\t- a\n\t\t- b', -1, '\t', 4)).toBe('- a\n\t- b');
    expect(shiftIndent('    - a\n        - b', -1, '    ', 4)).toBe('- a\n    - b');
  });

  test('outdents by no more than the item has, so sub-items stay under it', () => {
    expect(shiftIndent('  - a\n    - b', -1, '\t', 4)).toBe('- a\n  - b');
  });

  test('turns the rest of a partly removed tab into spaces', () => {
    expect(shiftIndent('  - a\n\t- b', -1, '  ', 4)).toBe('- a\n  - b');
  });

  test('delta 0 changes nothing', () => {
    expect(shiftIndent('\t- a', 0, '\t', 4)).toBe('\t- a');
  });
});
