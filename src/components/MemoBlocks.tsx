import { useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { AutoTextarea } from './AutoTextarea';
import { parseLines, visibleLines } from '@/lib/memos';
import { blockEnd, blockPrefixes, changeBlock, clipboardLines, editBlock, pasteIntoBlock, indentLines, moveBlock, readBlock, removeLines, splitBlock, toggleTodo, type BlockKind } from '@/lib/memo-markdown';

const commands: { label: string; kind: BlockKind | 'page' }[] = [
  { label: '본문', kind: 'text' }, { label: '토글', kind: 'toggle' },
  { label: '제목 1', kind: 'h1' }, { label: '제목 2', kind: 'h2' }, { label: '제목 3', kind: 'h3' },
  { label: '글머리 목록', kind: 'bullet' }, { label: '체크박스', kind: 'todo' },
  { label: '인용', kind: 'quote' }, { label: '구분선', kind: 'divider' }, { label: '하위 페이지', kind: 'page' },
];

/** Text of the last whole-line copy: pasting it back adds lines instead of merging into the caret's text. */
let copiedLines: string | null = null;

const mirrored = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'padding-top', 'padding-left', 'padding-right', 'border-left-width', 'border-left-style', 'box-sizing', 'white-space', 'word-break', 'overflow-wrap'];
/** Whether the caret is on the first or last displayed line of a block whose text may wrap. */
function caretEdges(el: HTMLTextAreaElement, pos = el.selectionStart) {
  const cs = getComputedStyle(el);
  const mirror = document.createElement('div');
  for (const name of mirrored) mirror.style.setProperty(name, cs.getPropertyValue(name));
  mirror.style.position = 'absolute'; mirror.style.visibility = 'hidden'; mirror.style.left = '-9999px'; mirror.style.top = '0';
  mirror.style.width = `${el.getBoundingClientRect().width}px`;
  const mark = () => { const s = document.createElement('span'); s.textContent = '\u200b'; return s; };
  const [start, caret, end] = [mark(), mark(), mark()];
  mirror.append(start, el.value.slice(0, pos), caret, el.value.slice(pos), end);
  document.body.append(mirror);
  const edges = { first: caret.offsetTop <= start.offsetTop, last: caret.offsetTop >= end.offsetTop };
  mirror.remove();
  return edges;
}

export function MemoBlocks({ text, onChange, onAddPage }: { text: string; onChange: (text: string) => void; onAddPage: () => void }) {
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const [focused, setFocused] = useState<number | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const refs = useRef(new Map<number, HTMLElement>());
  const [focusTarget, setFocusTarget] = useState<{ idx: number; pos?: number } | null>(null);
  const lines = text.split('\n');
  const rows = visibleLines(parseLines(text), closed);
  const focus = (idx: number, pos?: number) => setFocusTarget({ idx, ...(pos === undefined ? {} : { pos }) });
  useLayoutEffect(() => {
    if (!focusTarget) return;
    const el = refs.current.get(focusTarget.idx);
    if (!el) return;
    el.focus();
    if (el instanceof HTMLTextAreaElement) { const p = Math.min(focusTarget.pos ?? el.value.length, el.value.length); el.setSelectionRange(p, p); }
  }, [focusTarget]);
  const setRef = (idx: number) => (el: HTMLElement | null) => { if (el) refs.current.set(idx, el); else refs.current.delete(idx); };
  const replace = (idx: number, raw: string) => onChange(lines.map((line, i) => i === idx ? raw : line).join('\n'));
  /** Replaces `remove` lines at idx with `added`, then puts the caret on line `to`. */
  const splice = (idx: number, remove: number, added: string[], to: number, pos?: number) => {
    const next = [...lines]; next.splice(idx, remove, ...added);
    onChange(next.join('\n')); setClosed(new Set()); focus(Math.max(0, to), pos);
  };
  /** Whole-line selection made with Shift+↑↓: line indexes of where it started and where it reaches. */
  const [sel, setSel] = useState<{ anchor: number; head: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const selA = sel ? rows.findIndex(r => r.idx === sel.anchor) : -1;
  const selH = sel ? rows.findIndex(r => r.idx === sel.head) : -1;
  const range = sel && selA >= 0 && selH >= 0 ? { from: Math.min(selA, selH), to: Math.max(selA, selH) } : null;
  // Lines covered by the selection, including lines hidden inside a folded toggle at its end.
  const firstLine = range ? rows[range.from]?.idx ?? 0 : 0;
  const lastLine = range ? (rows[range.to + 1]?.idx ?? lines.length) - 1 : -1;
  const select = (anchor: number, head = anchor) => { setSel({ anchor, head }); box.current?.focus({ preventScroll: true }); };
  const removeSelected = () => {
    const next = removeLines(lines, firstLine, lastLine);
    onChange(next.join('\n')); setClosed(new Set()); setSel(null); focus(Math.min(firstLine, next.length - 1), 0);
  };
  const selectKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!sel || !range || e.target !== e.currentTarget) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const up = e.key === 'ArrowUp';
      if (e.shiftKey) {
        const target = e.altKey || mod ? undefined : rows[selH + (up ? -1 : 1)];
        if (target) { setSel({ anchor: sel.anchor, head: target.idx }); refs.current.get(target.idx)?.scrollIntoView({ block: 'nearest' }); }
      } else {
        const edge = rows[up ? range.from : range.to];
        setSel(null); if (edge) focus(edge.idx, up ? 0 : undefined);
      }
    } else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); removeSelected(); }
    else if (e.key === 'Tab') { e.preventDefault(); onChange(indentLines(lines, firstLine, lastLine, e.shiftKey).join('\n')); }
    else if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); setSel(null); focus(sel.head); }
    else if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      const [first, last] = [rows[0], rows[rows.length - 1]];
      if (first && last) setSel({ anchor: first.idx, head: last.idx });
    }
  };
  const copySelected = (e: ClipboardEvent<HTMLDivElement>, cut: boolean) => {
    if (!range || e.target !== e.currentTarget) return;
    e.preventDefault();
    copiedLines = lines.slice(firstLine, lastLine + 1).join('\n');
    e.clipboardData.setData('text/plain', copiedLines);
    if (cut) removeSelected();
  };
  /** Ctrl+V over selected lines replaces them with the clipboard's lines. */
  const pasteSelected = (e: ClipboardEvent<HTMLDivElement>) => {
    if (!range || e.target !== e.currentTarget) return;
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    e.preventDefault();
    const pasted = clipboardLines(text);
    setSel(null); splice(firstLine, lastLine - firstLine + 1, pasted, firstLine + pasted.length - 1);
  };
  /** Shift+↑↓ at the top or bottom edge of a block's text starts selecting whole lines. */
  const startSelect = (e: KeyboardEvent<HTMLElement>, idx: number, atEdge: (up: boolean) => boolean) => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
    if (atEdge(e.key === 'ArrowUp')) { e.preventDefault(); select(idx); }
    return true;
  };
  const flip = (idx: number) => setClosed(s => { const next = new Set(s); if (next.has(idx)) next.delete(idx); else next.add(idx); return next; });
  const apply = (idx: number, kind: BlockKind | 'page') => {
    const block = readBlock(lines[idx] ?? '');
    setDismissed(null); setMenuIndex(0);
    if (kind === 'divider') { splice(idx, 1, [block.indent + blockPrefixes.divider, block.indent], idx + 1, 0); return; }
    replace(idx, block.indent + (kind === 'page' ? '' : blockPrefixes[kind]));
    if (kind === 'page') onAddPage(); else focus(idx, 0);
  };
  /** Moves the caret to the block shown above or below; false when there is none. */
  const go = (idx: number, dir: -1 | 1, pos?: number) => {
    const at = rows.findIndex(r => r.idx === idx);
    const target = at < 0 ? undefined : rows[at + dir];
    if (!target) return false;
    focus(target.idx, pos);
    return true;
  };
  /** Alt/Ctrl(⌘)+Shift+↑↓ carries the block, and the lines indented under it, up or down. */
  const moveKeys = (e: KeyboardEvent<HTMLElement>, idx: number, pos?: number) => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !e.shiftKey || !(e.altKey || e.ctrlKey || e.metaKey)) return false;
    e.preventDefault();
    const moved = moveBlock(lines, idx, e.key === 'ArrowUp' ? -1 : 1);
    if (!moved) return true;
    onChange(moved.lines.join('\n'));
    setClosed(s => new Set(moved.order.flatMap((old, i) => s.has(old) ? [i] : [])));
    focus(moved.idx, pos);
    return true;
  };
  return <div ref={box} tabIndex={-1} className="min-h-[40vh] py-2 outline-hidden" aria-label="메모 본문"
    onKeyDown={selectKeys} onCopy={e => copySelected(e, false)} onCut={e => copySelected(e, true)} onPaste={pasteSelected}
    onBlur={e => { if (e.target === e.currentTarget) setSel(null); }}>
    {rows.map((row, at) => {
      const picked = range !== null && at >= range.from && at <= range.to;
      const raw = lines[row.idx] ?? '';
      const block = readBlock(raw);
      const indentStyle = { marginLeft: Math.min(row.depth, 12) * 16 };
      if (block.kind === 'divider') return <div key={row.idx} ref={setRef(row.idx)} tabIndex={0} role="separator" aria-label={`구분선 ${row.idx + 1}`}
        data-selected={picked || undefined}
        className={`cursor-pointer rounded-md px-1 py-3 outline-none focus:bg-sky-soft/60 ${picked ? 'bg-sky-mid/60' : ''}`} style={indentStyle}
        onFocus={() => setSel(null)}
        onKeyDown={e => {
          if (moveKeys(e, row.idx)) return;
          if (startSelect(e, row.idx, () => true)) return;
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); if (e.key === 'ArrowUp') go(row.idx, -1); else go(row.idx, 1, 0); }
          else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); splice(row.idx, 1, [], row.idx - 1); }
          else if (e.key === 'Enter') { e.preventDefault(); splice(row.idx + 1, 0, [block.indent], row.idx + 1, 0); }
        }}><hr className="border-sky-mid" /></div>;
      const menu = focused === row.idx && dismissed !== row.idx && block.content.startsWith('/');
      const options = commands.filter(c => c.label.includes(block.content.slice(1).trim()));
      const style = block.kind === 'h1' ? 'text-2xl font-bold' : block.kind === 'h2' ? 'text-xl font-bold' : block.kind === 'h3' ? 'text-lg font-semibold' : block.kind === 'quote' ? 'border-l-2 border-primary/50 pl-2 text-sm text-muted-foreground' : 'text-sm';
      return <div key={row.idx} data-selected={picked || undefined} className={`relative flex min-w-0 items-start gap-1 rounded-md focus-within:bg-sky-soft/30 ${picked ? 'bg-sky-mid/60' : ''}`} style={indentStyle}>
        <div className="flex w-6 shrink-0 justify-center pt-1.5">
          {block.kind === 'toggle' ? <button type="button" aria-label={`${closed.has(row.idx) ? '펼치기' : '접기'}: ${block.content || '토글'}`} aria-expanded={!closed.has(row.idx)} className="text-xs text-muted-foreground" onClick={() => flip(row.idx)}>{closed.has(row.idx) ? '▶' : '▼'}</button>
          : block.kind === 'todo' ? <input type="checkbox" aria-label={`완료: ${block.content || '할 일'}`} checked={block.checked} onChange={() => replace(row.idx, toggleTodo(raw))} className="accent-primary" />
          : block.kind === 'bullet' ? <span aria-hidden="true">•</span> : null}
        </div>
        <AutoTextarea rows={1} ref={setRef(row.idx)}
          aria-label={`메모 블록 ${row.idx + 1}`} value={block.content}
          placeholder={row.idx === 0 ? '내용을 입력하세요. / 로 메뉴 열기' : '내용 입력 또는 /'}
          className={`min-w-0 flex-1 resize-none overflow-hidden bg-transparent px-1 py-1 leading-relaxed text-foreground outline-none ${style} ${block.checked ? 'text-muted-foreground line-through' : ''}`}
          onFocus={() => { setFocused(row.idx); setMenuIndex(0); setSel(null); }}
          onChange={e => {
            const next = editBlock(raw, e.target.value);
            setDismissed(null); setMenuIndex(0);
            // Typing --- turns the line into a divider and continues on a new line below it.
            if (block.kind === 'text' && readBlock(next).kind === 'divider') splice(row.idx, 1, [next, block.indent], row.idx + 1, 0);
            else replace(row.idx, next);
          }}
          // With nothing selected, Ctrl+C / Ctrl+X take the whole line, marker included.
          // A folded toggle carries the lines hidden under it.
          onCopy={e => {
            const el = e.currentTarget;
            if (el.selectionStart !== el.selectionEnd || !raw.trim()) return;
            const own = lines.slice(row.idx, (closed.has(row.idx) ? blockEnd(lines, row.idx) : row.idx) + 1).join('\n');
            e.preventDefault(); copiedLines = own; e.clipboardData.setData('text/plain', own);
          }}
          onCut={e => {
            const el = e.currentTarget;
            if (el.selectionStart !== el.selectionEnd || !raw.trim()) return;
            const to = closed.has(row.idx) ? blockEnd(lines, row.idx) : row.idx;
            const own = lines.slice(row.idx, to + 1).join('\n');
            e.preventDefault(); copiedLines = own; e.clipboardData.setData('text/plain', own);
            const next = removeLines(lines, row.idx, to);
            onChange(next.join('\n')); setClosed(new Set()); focus(Math.min(row.idx, next.length - 1), 0);
          }}
          onPaste={e => {
            const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
            const el = e.currentTarget;
            if (text && text === copiedLines) {
              // Whole lines copied here go in as lines of their own: over an empty block, otherwise below this one and the lines indented under it.
              e.preventDefault();
              const pasted = text.split('\n');
              const below = blockEnd(lines, row.idx) + 1;
              if (raw.trim()) splice(below, 0, pasted, below + pasted.length - 1);
              else splice(row.idx, 1, pasted, row.idx + pasted.length - 1);
              return;
            }
            if (!text.includes('\n')) return;
            e.preventDefault();
            const made = pasteIntoBlock(raw, el.selectionStart, el.selectionEnd, clipboardLines(text));
            splice(row.idx, 1, made.lines, row.idx + made.lines.length - 1, made.pos);
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            const el = e.currentTarget;
            if (menu && options.length && ['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
              e.preventDefault();
              if (e.key === 'Enter') { const command = options[menuIndex % options.length]; if (command) apply(row.idx, command.kind); }
              else setMenuIndex(i => (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
              return;
            }
            if (moveKeys(e, row.idx, el.selectionStart)) return;
            // Inside wrapped text Shift+↑↓ keeps selecting characters until it reaches the block's edge.
            if (startSelect(e, row.idx, up => { const edges = caretEdges(el, el.selectionDirection === 'backward' ? el.selectionStart : el.selectionEnd); return up ? edges.first : edges.last; })) return;
            if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
              if (el.selectionStart !== el.selectionEnd) return;
              const up = e.key === 'ArrowUp';
              const edges = caretEdges(el);
              if ((up ? edges.first : edges.last) && go(row.idx, up ? -1 : 1, el.selectionStart)) e.preventDefault();
              return;
            }
            if (e.key === 'Escape') { setDismissed(row.idx); return; }
            if ((e.ctrlKey || e.metaKey) && e.altKey && /^[0-7]$/.test(e.key)) {
              const kinds: BlockKind[] = ['text', 'h1', 'h2', 'h3', 'todo', 'bullet', 'bullet', 'toggle'];
              const kind = kinds[Number(e.key)]; if (kind) { e.preventDefault(); replace(row.idx, changeBlock(raw, kind)); } return;
            }
            if (e.key === 'Tab') {
              e.preventDefault(); replace(row.idx, e.shiftKey ? raw.replace(/^(  |\t| )/, '') : '  ' + raw); focus(row.idx, el.selectionStart); return;
            }
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              if (block.kind === 'todo') replace(row.idx, toggleTodo(raw)); else if (block.kind === 'toggle') flip(row.idx);
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              const [left, right] = e.shiftKey ? [block.indent + block.prefix + block.content.slice(0, el.selectionStart), block.indent + block.content.slice(el.selectionEnd)] : splitBlock(raw, el.selectionStart, el.selectionEnd);
              splice(row.idx, 1, [left, ...(right === null ? [] : [right])], right === null ? row.idx : row.idx + 1, 0); return;
            }
            if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
              if (block.prefix) { e.preventDefault(); replace(row.idx, block.indent + block.content); focus(row.idx, 0); }
              else if (block.indent) { e.preventDefault(); replace(row.idx, raw.replace(/^(  |\t| )/, '')); focus(row.idx, 0); }
              else if (row.idx > 0) {
                e.preventDefault(); const prev = readBlock(lines[row.idx - 1] ?? '');
                // A divider above is removed rather than merged into the text.
                if (prev.kind === 'divider') splice(row.idx - 1, 1, [], row.idx - 1, 0);
                else splice(row.idx - 1, 2, [(lines[row.idx - 1] ?? '') + block.content], row.idx - 1, prev.content.length);
              }
            }
          }} />
        {menu && <div role="menu" aria-label="메모 명령어" className="absolute left-6 top-full z-20 w-52 rounded-lg border border-sky-mid bg-background p-1 shadow-lg">
          {options.length ? options.map((c, i) => <button key={c.kind} type="button" role="menuitem" onMouseDown={e => e.preventDefault()} onClick={() => apply(row.idx, c.kind)} className={`block w-full rounded px-3 py-2 text-left text-xs ${i === menuIndex ? 'bg-sky-soft text-primary' : 'text-foreground'}`}>{c.label}</button>) : <p className="p-2 text-xs text-muted-foreground">일치하는 명령어가 없어요.</p>}
        </div>}
      </div>;
    })}
  </div>;
}
