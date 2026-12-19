import { describe, expect, it } from 'vitest';
import { blockEnd, clipboardLines, pasteIntoBlock, changeBlock, editBlock, moveBlock, indentLines, removeLines, readBlock, splitBlock, toggleTodo } from './memo-markdown';
describe('smart memo markdown', () => {
  it.each([['> ', 'toggle'], ['# ', 'h1'], ['## ', 'h2'], ['### ', 'h3'], ['- ', 'bullet'], ['* ', 'bullet'], ['[] ', 'todo'], ['[ ] ', 'todo']])('converts %s after Space', (prefix, kind) => {
    expect(readBlock(prefix + '내용').kind).toBe(kind);
    expect(readBlock(prefix + '내용').content).toBe('내용');
  });
  it('leaves old plain text unchanged', () => { expect(editBlock('기존 메모', '수정')).toBe('수정'); });
  it('preserves nesting and format when editing', () => { expect(editBlock('  > 제목', '새 제목')).toBe('  > 새 제목'); });
  it('starts toggle children indented', () => { expect(splitBlock('> 제목', 2)).toEqual(['> 제목', '  ']); });
  it('splits text at selection and discards selected text', () => { expect(splitBlock('abcdef', 2, 4)).toEqual(['ab', 'ef']); });
  it('continues bullets', () => { expect(splitBlock('- 항목', 2)).toEqual(['- 항목', '- ']); });
  it('continues todos unchecked', () => { expect(splitBlock('[x] 완료', 2)).toEqual(['[x] 완료', '[ ] ']); });
  it('exits an empty formatted block without adding a line', () => { expect(splitBlock('  - ', 0)).toEqual(['  ', null]); });
  it('changes type preserving content and indentation', () => { expect(changeBlock('  ## 수업', 'toggle')).toBe('  > 수업'); });
  it.each(['" ', '| '])('reads %s as a quote and continues it on Enter', prefix => {
    expect(readBlock(prefix + '말')).toMatchObject({ kind: 'quote', content: '말' });
    expect(splitBlock(prefix + '말', 1)).toEqual([prefix + '말', '" ']);
  });
  it('reads three dashes as a divider, keeping indentation', () => {
    expect(readBlock('  ---')).toMatchObject({ kind: 'divider', indent: '  ', content: '' });
    expect(readBlock('--- 메모').kind).toBe('text');
    expect(changeBlock('  내용', 'divider')).toBe('  ---');
  });
  it('checks and unchecks only checkbox lines', () => {
    expect(toggleTodo('  [ ] 숙제')).toBe('  [x] 숙제');
    expect(toggleTodo('[x] 숙제')).toBe('[ ] 숙제');
    expect(toggleTodo('- 숙제')).toBe('- 숙제');
  });
  it('moves a line up past the line above', () => {
    expect(moveBlock(['가', '나', '다'], 2, -1)).toMatchObject({ lines: ['가', '다', '나'], idx: 1, order: [0, 2, 1] });
  });
  it('moves a toggle down together with its indented lines, past the next block and its lines', () => {
    const lines = ['> 가', '  가1', '> 나', '  나1', '다'];
    expect(moveBlock(lines, 0, 1)).toMatchObject({ lines: ['> 나', '  나1', '> 가', '  가1', '다'], idx: 2 });
  });
  it('moves a line up above the whole block before it', () => {
    expect(moveBlock(['> 가', '  가1', '', '  가2', '나'], 4, -1)).toMatchObject({ lines: ['나', '> 가', '  가1', '', '  가2'], idx: 0 });
  });
  it('does not move past the first or last line', () => {
    expect(moveBlock(['가', '나'], 0, -1)).toBeNull();
    expect(moveBlock(['가', '> 나', '  나1'], 1, 1)).toBeNull();
  });
  it('indents and outdents only the selected lines', () => {
    expect(indentLines(['a', 'b', '', 'c'], 1, 3, false)).toEqual(['a', '  b', '', '  c']);
    expect(indentLines(['  a', '  b', 'c'], 0, 1, true)).toEqual(['a', 'b', 'c']);
  });
  it('removes the selected lines and keeps one empty line', () => {
    expect(removeLines(['a', 'b', 'c'], 0, 1)).toEqual(['c']);
    expect(removeLines(['a', 'b'], 0, 1)).toEqual(['']);
  });
  it('splits pasted text into one block per line', () => {
    expect(clipboardLines('가\r\n나\n')).toEqual(['가', '나']);
    expect(pasteIntoBlock('  - 앞뒤', 1, 1, ['A', '[ ] B', 'C'])).toEqual({ lines: ['  - 앞A', '  [ ] B', '  C뒤'], pos: 1 });
  });
  it('replaces the selected text and keeps a pasted marker on an empty block', () => {
    expect(pasteIntoBlock('가나다', 1, 2, ['X', 'Y'])).toEqual({ lines: ['가X', 'Y다'], pos: 1 });
    expect(pasteIntoBlock('- ', 0, 0, ['# 제목', '본문'])).toEqual({ lines: ['# 제목', '본문'], pos: 2 });
  });
  it('finds the last child so whole-line paste cannot split a parent from its children', () => {
    expect(blockEnd(['> 부모', '  자식', '    손자', '다음'], 0)).toBe(2);
    expect(blockEnd(['> 부모', '  자식', '다음'], 2)).toBe(2);
  });
});
