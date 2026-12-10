const { handleOffset, indentWidth, findItemEnd, isNoopDrop, computeMove } = require('../src/list-lines');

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

function move(str, start, end, target) {
  const changes = computeMove(makeDoc(str), start, end, target);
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
