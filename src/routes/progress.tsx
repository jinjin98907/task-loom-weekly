import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppTabs } from "@/components/AppTabs";
import { BUILTIN_PLANS, parsePlanText, plansOf, PROGRESS_KEY, PROGRESS_SUBJECTS, renumber, unitSummary, type Lesson, type ProgressStore } from "@/lib/progress";
import { loadProgress, saveProgress } from "@/lib/progress-store";

export const Route = createFileRoute("/progress")({
  head: () => ({
    meta: [
      { title: "진도표 관리 | Task Loom Weekly" },
      { name: "description", content: "교과별 연간지도계획을 등록하고 주간 대시보드 시간표에 수업 진도를 연결해요." },
      { property: "og:title", content: "진도표 관리" },
      { property: "og:description", content: "연간지도계획 PDF를 올려 차시 목록을 등록하고 수정하세요." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProgressPage,
});

const blank = (unit = ""): Lesson => ({ seq: 0, week: 0, period: "", unit, topic: "", lesson: 0, total: 0, pages: "", note: "" });

async function pdfToText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    for (const it of c.items) {
      if (!("str" in it)) continue;
      out += it.str;
      if (it.hasEOL) out += "\n";
    }
    out += "\n";
  }
  return out;
}

function ProgressPage() {
  const [store, setStore] = useState<ProgressStore>({});
  const [subject, setSubject] = useState<string>("국어");
  const [draft, setDraft] = useState<Lesson[] | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setStore(loadProgress(localStorage));
    const on = (e: StorageEvent) => { if (e.key === PROGRESS_KEY) setStore(loadProgress(localStorage)); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);

  const plans = useMemo(() => plansOf(store), [store]);
  const registered = plans[subject];
  const rows = draft ?? registered ?? [];
  const summary = unitSummary(rows);

  const write = (next: ProgressStore) => { saveProgress(next); setStore(next); };
  const register = () => {
    if (!draft) return;
    const clean = renumber(draft.filter((l) => l.topic.trim() || l.unit.trim()));
    if (!clean.length) { setMsg("등록할 차시가 없어요."); return; }
    write({ ...store, plans: { ...store.plans, [subject]: clean } });
    setDraft(null);
    setMsg(`${subject} 진도표 ${clean.length}차시를 등록했어요.`);
  };
  const edit = (i: number, patch: Partial<Lesson>) => setDraft(rows.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <div className="min-h-screen bg-background p-2 sm:p-6">
      <AppTabs />
      <header className="mb-4">
        <h1 className="font-display text-2xl text-foreground">📚 진도표 관리</h1>
        <p className="text-sm text-muted-foreground">교과별 연간지도계획을 등록하면 주간 대시보드 시간표의 같은 과목 칸에 차시가 순서대로 이어져 표시돼요.</p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-sm text-muted-foreground">
          과목
          <select aria-label="과목 선택" value={subject} onChange={(e) => { setSubject(e.target.value); setDraft(null); setMsg(""); }} className="rounded-lg border border-sky-mid bg-card px-2 py-1.5 text-sm font-semibold text-secondary-foreground">
            {PROGRESS_SUBJECTS.map((s) => <option key={s} value={s}>{s}{plans[s] ? ` (${plans[s]!.length}차시)` : " (미등록)"}</option>)}
          </select>
        </label>
        <label className="cursor-pointer rounded-lg border border-sky-mid bg-sky-soft px-3 py-1.5 text-sm font-semibold text-secondary-foreground hover:bg-sky-mid">
          📄 연간지도계획 PDF 올리기
          <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = "";
            if (!f) return;
            setMsg("PDF를 읽는 중…");
            try {
              const list = parsePlanText(await pdfToText(f));
              if (!list.length) { setMsg("표에서 차시를 찾지 못했어요. 아래에서 직접 입력해 주세요."); setDraft([blank()]); return; }
              setDraft(list);
              setMsg(`${list.length}차시를 찾았어요. 확인·수정한 뒤 [진도표 등록]을 눌러 주세요.`);
            } catch { setMsg("PDF를 읽지 못했어요. 아래에서 직접 입력해 주세요."); setDraft(rows.length ? rows : [blank()]); }
          }} />
        </label>
        {!draft && <button type="button" onClick={() => setDraft(rows.length ? rows : [blank()])} className="rounded-lg border border-sky-mid bg-card px-3 py-1.5 text-sm font-semibold text-secondary-foreground hover:bg-sky-soft">✏️ 직접 입력·수정</button>}
        {draft && <>
          <button type="button" onClick={register} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:opacity-90">✅ 진도표 등록</button>
          <button type="button" onClick={() => { setDraft(null); setMsg(""); }} className="rounded-lg border border-sky-mid bg-card px-3 py-1.5 text-sm text-muted-foreground hover:bg-sky-soft">취소</button>
        </>}
        {!draft && store.plans?.[subject] && (
          <button type="button" onClick={() => {
            if (!confirm(BUILTIN_PLANS[subject] ? "등록한 진도표를 지우고 기본 진도표로 되돌릴까요?" : `${subject} 진도표를 삭제할까요?`)) return;
            const p = { ...store.plans }; delete p[subject]; write({ ...store, plans: p });
          }} className="rounded-lg border border-sky-mid bg-card px-3 py-1.5 text-sm text-muted-foreground hover:bg-sky-soft">{BUILTIN_PLANS[subject] ? "기본값으로 되돌리기" : "진도표 삭제"}</button>
        )}
        {msg && <span role="status" className="text-sm text-secondary-foreground">{msg}</span>}
      </div>

      {!rows.length ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">{subject} 진도표 미등록 — 연간지도계획 PDF를 올리거나 직접 입력해 주세요.</p>
      ) : (<>
        <section className="mb-4 rounded-xl border bg-card p-3">
          <h2 className="mb-2 text-sm font-semibold text-secondary-foreground">{draft ? "미리보기 · " : ""}단원별 차시 수 — 전체 {rows.length}차시</h2>
          <div className="flex flex-wrap gap-1.5">
            {summary.map((u, i) => <span key={i} className="rounded-full bg-sky-soft px-2 py-0.5 text-xs text-secondary-foreground">{u.unit || "(단원 없음)"} · {u.count}</span>)}
          </div>
        </section>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-xs">
            <thead className="bg-sky-soft text-secondary-foreground">
              <tr>{["순번", "주", "기간", "단원명", "학습 주제", "차시", "쪽수", "비고", ""].map((h) => <th key={h} className="px-2 py-1.5 text-left font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((l, i) => (
                <tr key={i} className="border-t align-top">
                  <td className="px-2 py-1 text-muted-foreground">{i + 1}</td>
                  {draft ? (<>
                    <td className="px-1 py-0.5"><input aria-label="주" value={l.week || ""} onChange={(e) => edit(i, { week: Number(e.target.value) || 0 })} className="w-10 rounded border px-1" /></td>
                    <td className="px-1 py-0.5"><input aria-label="기간" value={l.period} onChange={(e) => edit(i, { period: e.target.value })} className="w-24 rounded border px-1" /></td>
                    <td className="px-1 py-0.5"><input aria-label="단원명" value={l.unit} onChange={(e) => edit(i, { unit: e.target.value })} className="w-48 rounded border px-1" /></td>
                    <td className="px-1 py-0.5"><input aria-label="학습 주제" value={l.topic} onChange={(e) => edit(i, { topic: e.target.value })} className="w-full min-w-64 rounded border px-1" /></td>
                    <td className="px-2 py-1 text-muted-foreground">자동</td>
                    <td className="px-1 py-0.5"><input aria-label="쪽수" value={l.pages} onChange={(e) => edit(i, { pages: e.target.value })} className="w-20 rounded border px-1" /></td>
                    <td className="px-1 py-0.5"><input aria-label="비고" value={l.note} onChange={(e) => edit(i, { note: e.target.value })} className="w-28 rounded border px-1" /></td>
                    <td className="whitespace-nowrap px-1 py-0.5">
                      <button type="button" title="아래에 차시 추가" onClick={() => setDraft([...rows.slice(0, i + 1), blank(l.unit), ...rows.slice(i + 1)])} className="rounded px-1 hover:bg-sky-soft">＋</button>
                      <button type="button" title="차시 삭제" onClick={() => setDraft(rows.filter((_, j) => j !== i))} className="rounded px-1 text-muted-foreground hover:bg-sky-soft">✕</button>
                    </td>
                  </>) : (<>
                    <td className="px-2 py-1">{l.week || ""}</td>
                    <td className="px-2 py-1 whitespace-nowrap">{l.period}</td>
                    <td className="px-2 py-1">{l.unit}</td>
                    <td className="px-2 py-1 font-medium">{l.topic}</td>
                    <td className="px-2 py-1 whitespace-nowrap">{l.lesson}/{l.total}</td>
                    <td className="px-2 py-1 whitespace-nowrap">{l.pages}</td>
                    <td className="px-2 py-1">{l.note}</td>
                    <td />
                  </>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>)}
    </div>
  );
}
