import { describe, expect, it } from 'vitest';
import { changeBlock, editBlock, readBlock, splitBlock } from './memo-markdown';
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
});
