import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { MemoBlocks } from "./MemoBlocks";
import { AutoTextarea } from "@/components/AutoTextarea";
import {
  MEMOS_KEY, descendantIds, indentLines, loadMemos, newMemoId, searchMemos, type Memo,
} from "@/lib/memos";

/** 하위 페이지 트리·검색·토글/들여쓰기를 지원하는 메모장. 분할 패널과 단독 페이지가 함께 쓴다. */
export function MemoEditor() {
  const [memos, setMemos] = useState<Memo[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"edit" | "view">("view");
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const load = () => {
      const list = loadMemos(localStorage);
      const safe = list.length ? list : [{ id: newMemoId(), title: "메모 1", text: "" }];
      setMemos(safe);
      setActiveId((cur) => (safe.some((m) => m.id === cur) ? cur : safe[0]!.id));
    };
    load();
    setReady(true);
    const onStorage = (e: StorageEvent) => { if (e.key === MEMOS_KEY) load(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);


  const save = (next: Memo[]) => {
    setMemos(next);
    if (!ready) return;
    const value = JSON.stringify(next);
    localStorage.setItem(MEMOS_KEY, value);
    try { window.dispatchEvent(new StorageEvent("storage", { key: MEMOS_KEY, newValue: value })); } catch { /* ignore */ }
  };

  const active = memos.find((m) => m.id === activeId) ?? memos[0];
  const patch = (id: string, p: Partial<Memo>) => save(memos.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const update = (p: Partial<Memo>) => active && patch(active.id, p);

  const add = (parentId?: string) => {
    const m: Memo = { id: newMemoId(), title: parentId ? "새 하위 페이지" : `메모 ${memos.filter((x) => !x.parentId).length + 1}`, text: "" };
    if (parentId) m.parentId = parentId;
    save([...memos.map((x) => (x.id === parentId ? { ...x, closed: false } : x)), m]);
    setActiveId(m.id);
    setQuery("");
  };
  const remove = (id: string) => {
    const ids = descendantIds(memos, id);
    const m = memos.find((x) => x.id === id);
    const sub = ids.length - 1;
    if ((m?.text || sub) && !confirm(`'${m?.title || "메모"}'${sub ? `와 하위 페이지 ${sub}개` : ""}를 지울까요?`)) return;
    const next = memos.filter((x) => !ids.includes(x.id));
    const safe = next.length ? next : [{ id: newMemoId(), title: "메모 1", text: "" }];
    save(safe);
    if (ids.includes(activeId)) setActiveId(m?.parentId && safe.some((x) => x.id === m.parentId) ? m.parentId : safe[0]!.id);
  };

  // 현재 페이지 위치(상위 경로)
  const crumbs: Memo[] = [];
  for (let c = active; c?.parentId; ) { c = memos.find((x) => x.id === c!.parentId); if (c) crumbs.unshift(c); else break; }
  const children = active ? memos.filter((m) => m.parentId === active.id) : [];

  const setText = (text: string, s?: number, e?: number) => {
    update({ text });
    if (s !== undefined) requestAnimationFrame(() => { const t = taRef.current; if (t) { t.focus(); t.setSelectionRange(s, e ?? s); } });
  };
  const onKey = (ev: KeyboardEvent<HTMLTextAreaElement>) => {
    if (ev.key !== "Tab" || !active) return;
    ev.preventDefault();
    const t = ev.currentTarget;
    const r = indentLines(active.text, t.selectionStart, t.selectionEnd, ev.shiftKey);
    setText(r.text, r.start, r.end);
  };
  const indentBtn = (out: boolean) => {
    const t = taRef.current;
    if (!t || !active) return;
    const r = indentLines(active.text, t.selectionStart, t.selectionEnd, out);
    setText(r.text, r.start, r.end);
  };
  const insertToggle = () => {
    if (!active) return;
    setMode("view");
    const t = mode === "edit" ? taRef.current : null;
    const pos = t ? t.selectionStart : active.text.length;
    const ls = active.text.lastIndexOf("\n", pos - 1) + 1;
    const indent = /^\s*/.exec(active.text.slice(ls))![0];
    const before = active.text.slice(0, pos);
    const lead = before && !before.endsWith("\n") ? "\n" + indent : "";
    const ins = `${lead}> 토글 제목\n${indent}  `;
    const titleStart = pos + lead.length + 2;
    setText(before + ins + active.text.slice(pos), titleStart, titleStart + 5);
  };

  const results = query.trim() ? searchMemos(memos, query) : [];
  const snippet = (m: Memo) => {
    const k = query.trim().toLowerCase();
    const i = m.text.toLowerCase().indexOf(k);
    if (i < 0) return "";
    return (i > 15 ? "…" : "") + m.text.slice(Math.max(0, i - 15), i + 40).replace(/\n/g, " ");
  };


  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <section aria-label="단축키 안내" className="shrink-0 border-b border-sky-mid bg-sky-soft/50 px-3 py-2 text-xs text-muted-foreground">
        <h2 className="mb-1 font-semibold text-primary">단축키 안내</h2>
        <div className="flex flex-wrap gap-x-3 gap-y-1 leading-relaxed">
          {[
            ["> + Space", "토글"],
            ["# / ## / ### + Space", "제목"],
            ["- / * + Space", "목록"],
            ["[] + Space", "체크박스"],
            ['" + Space', "인용"],
            ["---", "구분선"],
            ["/", "명령어 메뉴"],
            ["Enter", "다음 블록"],
            ["Shift+Enter", "일반 줄 추가"],
            ["Tab / Shift+Tab", "들여쓰기 / 내어쓰기"],
            ["↑ / ↓", "위아래 줄로 이동"],
            ["Alt+Shift+↑ / ↓", "줄 순서 옮기기"],
            ["Shift+↑ / ↓", "여러 줄 선택 (Delete 삭제 · Tab 들여쓰기)"],
            ["Ctrl(⌘)+C / X", "줄 복사 · 잘라내기 (글자 선택이 없을 때)"],
            ["Ctrl(⌘)+V", "붙여넣기 (여러 줄은 줄마다 블록으로)"],
            ["Ctrl(⌘)+Enter", "체크 완료 · 토글 접기"],
          ].map(([keys, label]) => (
            <span key={keys}><kbd className="rounded border border-sky-mid bg-background px-1 font-sans text-foreground">{keys}</kbd> {label}</span>
          ))}
        </div>
        <p className="mt-1 leading-relaxed">줄 시작에서 기호 입력 후 Space · 메뉴: ↑↓ 선택, Enter 실행, Esc 닫기<br />Ctrl(⌘)+Alt+0~3: 본문·제목 · 4: 체크박스 · 5: 목록 · 7: 토글</p>
      </section>
      <div className="flex items-center gap-1 border-b border-sky-mid px-2 py-1.5">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔍 메모 검색 (제목·내용)"
          className="min-w-0 flex-1 rounded-md border border-sky-mid bg-background px-2 py-1 text-xs outline-none focus:border-primary" />
        {query && <button onClick={() => setQuery("")} className="px-1 text-xs text-muted-foreground">✕</button>}
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-sky-mid px-2 py-1">
        {memos.filter((m) => !m.parentId).map((m) => {
          const on = m.id === active?.id || crumbs[0]?.id === m.id;
          return (
            <div key={m.id} className={`group flex shrink-0 items-center rounded-md border text-xs ${on ? "border-primary bg-sky-soft text-primary" : "border-sky-mid text-foreground hover:bg-sky-soft/60"}`}>
              <button onClick={() => { setActiveId(m.id); setQuery(""); }} className="max-w-[9rem] truncate py-0.5 pl-2 pr-1">📄 {m.title || "제목 없음"}</button>
              <button onClick={() => remove(m.id)} title="지우기" className="pr-1.5 opacity-50 hover:opacity-100">✕</button>
            </div>
          );
        })}
        <button onClick={() => add()} title="새 페이지" className="shrink-0 rounded-md border border-dashed border-sky-mid px-2 py-0.5 text-xs text-primary hover:bg-sky-soft">＋</button>
      </div>

      {query.trim() && (
        <div className="max-h-48 overflow-auto border-b border-sky-mid p-1">
          {results.length ? results.map((m) => (
            <button key={m.id} onClick={() => { setActiveId(m.id); setQuery(""); }}
              className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-sky-soft">
              <div className="truncate font-medium">📄 {m.title || "제목 없음"}</div>
              {snippet(m) && <div className="truncate text-[10px] text-muted-foreground">{snippet(m)}</div>}
            </button>
          )) : <p className="p-2 text-xs text-muted-foreground">검색 결과가 없어요.</p>}
        </div>
      )}

      <div className="flex min-h-0 flex-1">

        {active && (
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {crumbs.length > 0 && (
              <div className="mb-1 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                {crumbs.map((c) => (
                  <span key={c.id}><button onClick={() => setActiveId(c.id)} className="hover:text-primary hover:underline">{c.title || "제목 없음"}</button> /</span>
                ))}
              </div>
            )}
            <input value={active.title} onChange={(e) => update({ title: e.target.value })} aria-label="메모 제목" placeholder="제목"
              className="mb-2 w-full border-b border-sky-mid bg-transparent pb-2 text-xl font-bold text-foreground outline-none" />

            <div className="mb-2 flex flex-wrap items-center gap-1 text-xs">
              <div className="flex overflow-hidden rounded-md border border-sky-mid">
                <button onClick={() => setMode("edit")} className={`px-2 py-0.5 ${mode === "edit" ? "bg-sky-soft text-primary" : "text-muted-foreground"}`}>원문 편집</button>
                <button onClick={() => setMode("view")} className={`px-2 py-0.5 ${mode === "view" ? "bg-sky-soft text-primary" : "text-muted-foreground"}`}>블록 편집</button>
              </div>
              <button onClick={insertToggle} className="rounded-md border border-sky-mid px-2 py-0.5 text-primary hover:bg-sky-soft">▶ 토글</button>
              {mode === "edit" && <>
                <button onClick={() => indentBtn(false)} title="들여쓰기 (Tab)" className="rounded-md border border-sky-mid px-2 py-0.5 text-primary hover:bg-sky-soft">→ 들여쓰기</button>
                <button onClick={() => indentBtn(true)} title="내어쓰기 (Shift+Tab)" className="rounded-md border border-sky-mid px-2 py-0.5 text-primary hover:bg-sky-soft">← 내어쓰기</button>
              </>}
              <button onClick={() => add(active.id)} className="rounded-md border border-sky-mid px-2 py-0.5 text-primary hover:bg-sky-soft">＋ 하위 페이지</button>
            </div>

            {mode === "edit" ? (
              <>
                <AutoTextarea ref={taRef} value={active.text} onChange={(e) => update({ text: e.target.value })} onKeyDown={onKey}
                  placeholder={"떠오르는 아이디어를 자유롭게 적어보세요. 자동 저장돼요.\nTab: 들여쓰기 · Shift+Tab: 내어쓰기 · '> '로 시작하면 토글"}
                  className="min-h-[40vh] w-full resize-none overflow-hidden bg-transparent font-sans text-sm leading-relaxed text-foreground outline-none" />
              </>
            ) : (
              <MemoBlocks key={active.id} text={active.text} onChange={(text) => update({ text })} onAddPage={() => add(active.id)} />
            )}

            {children.length > 0 && (
              <div className="mt-4 border-t border-sky-mid pt-2">
                <p className="mb-1 text-[11px] text-muted-foreground">하위 페이지</p>
                {children.map((c) => (
                  <button key={c.id} onClick={() => setActiveId(c.id)} className="block w-full truncate rounded px-2 py-1 text-left text-xs hover:bg-sky-soft">📄 {c.title || "제목 없음"}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
