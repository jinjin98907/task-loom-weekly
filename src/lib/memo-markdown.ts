/** Text remains the canonical format for backups, history and cloud sync. */
export type BlockKind = 'text' | 'toggle' | 'h1' | 'h2' | 'h3' | 'bullet' | 'todo' | 'quote' | 'divider';
export const DIVIDER = '---';
export function readBlock(raw: string): { indent: string; prefix: string; kind: BlockKind; content: string; checked: boolean } {
  const indent = /^[ \t]*/.exec(raw)?.[0] ?? '';
  const body = raw.slice(indent.length);
  if (body === DIVIDER) return { indent, prefix: DIVIDER, kind: 'divider', content: '', checked: false };
  const match = /^(> |### |## |# |[-*] |\[[ xX]?\] |["“”|] )/.exec(body);
  const prefix = match?.[0] ?? '';
  const kind: BlockKind = prefix === '> ' ? 'toggle' : prefix === '# ' ? 'h1' : prefix === '## ' ? 'h2' : prefix === '### ' ? 'h3' : /^[-*] /.test(prefix) ? 'bullet' : prefix.startsWith('[') ? 'todo' : prefix ? 'quote' : 'text';
  return { indent, prefix, kind, content: body.slice(prefix.length), checked: /\[[xX]\]/.test(prefix) };
}
export const blockPrefixes: Record<BlockKind, string> = { text: '', toggle: '> ', h1: '# ', h2: '## ', h3: '### ', bullet: '- ', todo: '[ ] ', quote: '" ', divider: DIVIDER };
export function changeBlock(raw: string, kind: BlockKind) {
  const block = readBlock(raw);
  return block.indent + blockPrefixes[kind] + (kind === 'divider' ? '' : block.content);
}
export function editBlock(raw: string, content: string) {
  const block = readBlock(raw);
  return block.indent + block.prefix + content;
}
/** Enter splits a block; toggles start indented content, empty lists exit formatting. */
export function splitBlock(raw: string, start: number, end = start) {
  const block = readBlock(raw);
  if (!block.content && block.kind !== 'text') return [block.indent, null] as const;
  const nextPrefix = block.kind === 'bullet' || block.kind === 'todo' || block.kind === 'quote' ? blockPrefixes[block.kind] : '';
  const nextIndent = block.indent + (block.kind === 'toggle' ? '  ' : '');
  return [block.indent + block.prefix + block.content.slice(0, start), nextIndent + nextPrefix + block.content.slice(end)] as const;
}
/** Checks or unchecks a checkbox line; other lines are returned unchanged. */
export function toggleTodo(raw: string) {
  const block = readBlock(raw);
  return block.kind === 'todo' ? block.indent + (block.checked ? '[ ] ' : '[x] ') + block.content : raw;
}

const depthOf = (raw: string | undefined) => Math.floor((/^[ \t]*/.exec(raw ?? '')?.[0] ?? '').replace(/\t/g, '  ').length / 2);
const isBlank = (raw: string | undefined) => !raw || raw.trim() === '';
/** Last line of the block starting at idx: the line plus the more-indented lines under it. */
export function blockEnd(lines: string[], idx: number) {
  const depth = depthOf(lines[idx]);
  let end = idx;
  for (let j = idx + 1; j < lines.length; j++) {
    if (isBlank(lines[j])) continue;
    if (depthOf(lines[j]) <= depth) break;
    end = j;
  }
  return end;
}
/**
 * Moves a line, together with the indented lines under it, above the previous block or below the next one.
 * `order[newIndex]` is the old index, so callers can carry per-line state such as folded toggles.
 */
export function moveBlock(lines: string[], idx: number, dir: -1 | 1) {
  if (idx < 0 || idx >= lines.length) return null;
  const end = blockEnd(lines, idx);
  const all = lines.map((_, i) => i);
  const own = all.slice(idx, end + 1);
  let order: number[];
  let next: number;
  if (dir === -1) {
    if (idx === 0) return null;
    let start = idx - 1;
    if (!isBlank(lines[start])) {
      const depth = depthOf(lines[idx]);
      while (start > 0 && (isBlank(lines[start]) || depthOf(lines[start]) > depth)) start--;
    }
    order = [...all.slice(0, start), ...own, ...all.slice(start, idx), ...all.slice(end + 1)];
    next = start;
  } else {
    const below = end + 1;
    if (below >= lines.length) return null;
    const belowEnd = isBlank(lines[below]) ? below : blockEnd(lines, below);
    order = [...all.slice(0, idx), ...all.slice(below, belowEnd + 1), ...own, ...all.slice(belowEnd + 1)];
    next = idx + belowEnd - below + 1;
  }
  return { lines: order.map(i => lines[i] ?? ''), idx: next, order };
}

/** Indents or outdents every line from `from` to `to`; blank lines stay blank when indenting. */
export function indentLines(lines: string[], from: number, to: number, out: boolean) {
  return lines.map((line, i) => i < from || i > to ? line : out ? line.replace(/^(  |\t| )/, '') : line.trim() === '' ? line : '  ' + line);
}
/** Removes the lines from `from` to `to`, always leaving at least one empty line to type in. */
export function removeLines(lines: string[], from: number, to: number) {
  const next = [...lines];
  next.splice(from, to - from + 1);
  return next.length ? next : [''];
}

/** Clipboard text as lines: line ends are normalised and one trailing line break is dropped. */
export function clipboardLines(text: string) {
  return text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
}
/**
 * Pastes lines at the caret of a block: the first joins the text before the caret, the last takes the text
 * after it, and every other line becomes a block of its own at the same indent. `pos` is the caret in the last line.
 */
export function pasteIntoBlock(raw: string, start: number, end: number, pasted: string[]) {
  const block = readBlock(raw);
  const before = block.content.slice(0, start);
  const after = block.content.slice(end);
  const lines = pasted.map((line, i) => {
    if (i > 0) return block.indent + line;
    // A pasted line that brings its own marker replaces the marker of an empty block.
    const own = !before && readBlock(line).kind !== 'text';
    return block.indent + (own ? '' : block.prefix + before) + line;
  });
  const last = lines.length - 1;
  lines[last] = (lines[last] ?? '') + after;
  return { lines, pos: Math.max(0, readBlock(lines[last] ?? '').content.length - after.length) };
}
