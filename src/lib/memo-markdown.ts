/** Text remains the canonical format for backups, history and cloud sync. */
export type BlockKind = 'text' | 'toggle' | 'h1' | 'h2' | 'h3' | 'bullet' | 'todo';
export function readBlock(raw: string) {
  const indent = /^[ \t]*/.exec(raw)?.[0] ?? '';
  const body = raw.slice(indent.length);
  const match = /^(> |### |## |# |[-*] |\[[ xX]?\] )/.exec(body);
  const prefix = match?.[0] ?? '';
  const kind: BlockKind = prefix === '> ' ? 'toggle' : prefix === '# ' ? 'h1' : prefix === '## ' ? 'h2' : prefix === '### ' ? 'h3' : /^[-*] /.test(prefix) ? 'bullet' : prefix.startsWith('[') ? 'todo' : 'text';
  return { indent, prefix, kind, content: body.slice(prefix.length), checked: /\[[xX]\]/.test(prefix) };
}
export const blockPrefixes: Record<BlockKind, string> = { text: '', toggle: '> ', h1: '# ', h2: '## ', h3: '### ', bullet: '- ', todo: '[ ] ' };
export function changeBlock(raw: string, kind: BlockKind) {
  const block = readBlock(raw);
  return block.indent + blockPrefixes[kind] + block.content;
}
export function editBlock(raw: string, content: string) {
  const block = readBlock(raw);
  return block.indent + block.prefix + content;
}
/** Enter splits a block; toggles start indented content, empty lists exit formatting. */
export function splitBlock(raw: string, start: number, end = start) {
  const block = readBlock(raw);
  if (!block.content && block.kind !== 'text') return [block.indent, null] as const;
  const nextPrefix = block.kind === 'bullet' || block.kind === 'todo' ? blockPrefixes[block.kind] : '';
  const nextIndent = block.indent + (block.kind === 'toggle' ? '  ' : '');
  return [block.indent + block.prefix + block.content.slice(0, start), nextIndent + nextPrefix + block.content.slice(end)] as const;
}
