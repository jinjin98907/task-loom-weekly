import { useLayoutEffect, useRef, useState } from 'react';
import { AutoTextarea } from './AutoTextarea';
import { parseLines, visibleLines } from '@/lib/memos';
import { blockPrefixes, changeBlock, editBlock, readBlock, splitBlock, type BlockKind } from '@/lib/memo-markdown';

const commands: { label: string; kind: BlockKind | 'page' }[] = [
  { label: '본문', kind: 'text' }, { label: '토글', kind: 'toggle' },
  { label: '제목 1', kind: 'h1' }, { label: '제목 2', kind: 'h2' }, { label: '제목 3', kind: 'h3' },
  { label: '글머리 목록', kind: 'bullet' }, { label: '체크박스', kind: 'todo' }, { label: '하위 페이지', kind: 'page' },
];

export function MemoBlocks({ text, onChange, onAddPage }: { text: string; onChange: (text: string) => void; onAddPage: () => void }) {
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const [focused, setFocused] = useState<number | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const refs = useRef(new Map<number, HTMLTextAreaElement>());
  const [focusTarget, setFocusTarget] = useState<{ idx: number; pos?: number } | null>(null);
  const lines = text.split('\n');
  const rows = visibleLines(parseLines(text), closed);
  const focus = (idx: number, pos?: number) => setFocusTarget({ idx, ...(pos === undefined ? {} : { pos }) });
  useLayoutEffect(() => {
    if (!focusTarget) return;
    const el = refs.current.get(focusTarget.idx);
    if (el) { el.focus(); const p = focusTarget.pos ?? el.value.length; el.setSelectionRange(p, p); }
  }, [focusTarget]);
  const replace = (idx: number, raw: string) => onChange(lines.map((line, i) => i === idx ? raw : line).join('\n'));
  const apply = (idx: number, kind: BlockKind | 'page') => {
    const block = readBlock(lines[idx] ?? '');
    replace(idx, block.indent + (kind === 'page' ? '' : blockPrefixes[kind]));
    setDismissed(null); setMenuIndex(0);
    if (kind === 'page') onAddPage(); else focus(idx, 0);
  };
  return <div className="min-h-[40vh] py-2" aria-label="메모 본문">
    {rows.map(row => {
      const raw = lines[row.idx] ?? '';
      const block = readBlock(raw);
      const menu = focused === row.idx && dismissed !== row.idx && block.content.startsWith('/');
      const options = commands.filter(c => c.label.includes(block.content.slice(1).trim()));
      const style = block.kind === 'h1' ? 'text-2xl font-bold' : block.kind === 'h2' ? 'text-xl font-bold' : block.kind === 'h3' ? 'text-lg font-semibold' : 'text-sm';
      return <div key={row.idx} className="relative flex min-w-0 items-start gap-1 rounded-md focus-within:bg-sky-soft/30" style={{ marginLeft: Math.min(row.depth, 12) * 16 }}>
        <div className="flex w-6 shrink-0 justify-center pt-1.5">
          {block.kind === 'toggle' ? <button type="button" aria-label={`${closed.has(row.idx) ? '펼치기' : '접기'}: ${block.content || '토글'}`} aria-expanded={!closed.has(row.idx)} className="text-xs text-muted-foreground" onClick={() => setClosed(s => { const next = new Set(s); next.has(row.idx) ? next.delete(row.idx) : next.add(row.idx); return next; })}>{closed.has(row.idx) ? '▶' : '▼'}</button>
          : block.kind === 'todo' ? <input type="checkbox" aria-label={`완료: ${block.content || '할 일'}`} checked={block.checked} onChange={e => replace(row.idx, block.indent + (e.target.checked ? '[x] ' : '[ ] ') + block.content)} className="accent-primary" />
          : block.kind === 'bullet' ? <span aria-hidden="true">•</span> : null}
        </div>
        <AutoTextarea rows={1} ref={el => { if (el) refs.current.set(row.idx, el); else refs.current.delete(row.idx); }}
          aria-label={`메모 블록 ${row.idx + 1}`} value={block.content}
          placeholder={row.idx === 0 ? '내용을 입력하세요. / 로 메뉴 열기' : '내용 입력 또는 /'}
          className={`min-w-0 flex-1 resize-none overflow-hidden bg-transparent px-1 py-1 leading-relaxed text-foreground outline-none ${style} ${block.checked ? 'text-muted-foreground line-through' : ''}`}
          onFocus={() => { setFocused(row.idx); setMenuIndex(0); }}
          onChange={e => { replace(row.idx, editBlock(raw, e.target.value)); setDismissed(null); setMenuIndex(0); }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            const el = e.currentTarget;
            if (menu && options.length && ['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
              e.preventDefault();
              if (e.key === 'Enter') { const command = options[menuIndex % options.length]; if (command) apply(row.idx, command.kind); }
              else setMenuIndex(i => (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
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
            if (e.key === 'Enter') {
              e.preventDefault();
              const [left, right] = e.shiftKey ? [block.indent + block.prefix + block.content.slice(0, el.selectionStart), block.indent + block.content.slice(el.selectionEnd)] : splitBlock(raw, el.selectionStart, el.selectionEnd);
              const next = [...lines]; next.splice(row.idx, 1, left, ...(right === null ? [] : [right]));
              onChange(next.join('\n')); setClosed(new Set()); focus(right === null ? row.idx : row.idx + 1, 0); return;
            }
            if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
              if (block.prefix) { e.preventDefault(); replace(row.idx, block.indent + block.content); focus(row.idx, 0); }
              else if (block.indent) { e.preventDefault(); replace(row.idx, raw.replace(/^(  |\t| )/, '')); focus(row.idx, 0); }
              else if (row.idx > 0) {
                e.preventDefault(); const prev = readBlock(lines[row.idx - 1] ?? ''); const next = [...lines];
                next.splice(row.idx - 1, 2, (lines[row.idx - 1] ?? '') + block.content); onChange(next.join('\n')); setClosed(new Set()); focus(row.idx - 1, prev.content.length);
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
