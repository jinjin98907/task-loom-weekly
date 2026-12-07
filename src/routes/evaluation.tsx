import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppTabs } from "@/components/AppTabs";
import { AutoTextarea } from "@/components/AutoTextarea";
import {
  EVALUATION_KEY,
  EVALUATION_SUBJECTS,
  createDefaultEvaluation,
  evaluationProgress,
  loadEvaluation,
  partitionEvaluation,
  type EvaluationEntry,
  type EvaluationSubject,
} from "@/lib/evaluation";

export const Route = createFileRoute("/evaluation")({
  head: () => ({
    meta: [
      { title: "2026학년도 4학년 2학기 평가 계획 | Task Loom Weekly" },
      { name: "description", content: "21개 평가 항목의 방법을 기록하고 완료 여부와 과목별 진행률을 관리하는 학기 평가 계획" },
      { property: "og:title", content: "2026학년도 4학년 2학기 평가 계획" },
      { property: "og:description", content: "남은 평가를 먼저 확인하고 평가 방법과 완료 여부를 자동 저장하세요." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EvaluationPage,
});

type Filter = "전체" | EvaluationSubject;

function EvaluationPage() {
  const [entries, setEntries] = useState<EvaluationEntry[]>(createDefaultEvaluation);
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState<Filter>("전체");
  const [completedOpen, setCompletedOpen] = useState(true);

  useEffect(() => {
    const load = () => setEntries(loadEvaluation(localStorage));
    load();
    setReady(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === EVALUATION_KEY) load();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const progress = useMemo(() => evaluationProgress(entries), [entries]);
  const groups = useMemo(() => partitionEvaluation(entries, filter), [entries, filter]);

  const save = (next: EvaluationEntry[]) => {
    setEntries(next);
    if (!ready) return;
    const value = JSON.stringify(next);
    localStorage.setItem(EVALUATION_KEY, value);
    try {
      window.dispatchEvent(new StorageEvent("storage", { key: EVALUATION_KEY, newValue: value }));
    } catch {
      /* 구형 브라우저에서는 다음 자동 동기화 주기에 반영된다. */
    }
  };

  const patchEntry = (id: string, patch: Partial<Pick<EvaluationEntry, "method" | "completed">>) => {
    save(entries.map((entry) => entry.id === id ? { ...entry, ...patch } : entry));
  };

  return (
    <div className="min-h-screen bg-background p-2 sm:p-6">
      <AppTabs />
      <header className="mb-4">
        <h1 className="font-display text-2xl text-foreground sm:text-3xl">📋 2026학년도 4학년 2학기 평가 계획</h1>
        <p className="mt-1 text-sm text-muted-foreground">평가 방법과 완료 여부는 자동 저장되며, 로그인하면 다른 기기와도 동기화됩니다.</p>
      </header>

      <section aria-label="평가 진행률" className="rounded-2xl border bg-card p-3 shadow-sm sm:p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="전체 평가" value={`${progress.total}개`} />
          <Stat label="완료" value={`${progress.completed}개`} />
          <Stat label="남은 평가" value={`${progress.remaining}개`} />
          <Stat label="전체 완료율" value={`${progress.percent}%`} />
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-muted">
          <div
            role="progressbar"
            aria-label="전체 평가 완료율"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {progress.bySubject.map((row) => (
            <span key={row.subject} className={row.total > 0 && row.completed === row.total ? "font-semibold text-primary" : ""}>
              {row.subject} {row.completed}/{row.total}
            </span>
          ))}
        </div>
      </section>

      <nav aria-label="평가 과목 필터" className="my-4 flex flex-wrap gap-1.5">
        {(["전체", ...EVALUATION_SUBJECTS] as Filter[]).map((subject) => (
          <button
            key={subject}
            type="button"
            aria-pressed={filter === subject}
            onClick={() => setFilter(subject)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${filter === subject ? "border-primary bg-primary text-primary-foreground" : "border-sky-mid bg-sky-soft text-secondary-foreground hover:bg-sky-mid"}`}
          >
            {subject}
          </button>
        ))}
      </nav>

      <main className="space-y-4">
        <section aria-labelledby="pending-evaluation-title">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="pending-evaluation-title" className="font-display text-lg text-secondary-foreground">남은 평가</h2>
            <span className="rounded-full bg-sky-soft px-2.5 py-1 text-xs font-semibold text-secondary-foreground">{groups.pending.length}개</span>
          </div>
          {groups.pending.length ? (
            <EvaluationRows entries={groups.pending} onMethod={(id, method) => patchEntry(id, { method })} onToggle={(id) => patchEntry(id, { completed: true })} />
          ) : (
            <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">선택한 과목의 평가를 모두 완료했어요.</p>
          )}
        </section>

        <section aria-labelledby="completed-evaluation-title" className="rounded-2xl border bg-card shadow-sm">
          <button
            type="button"
            aria-expanded={completedOpen}
            onClick={() => setCompletedOpen((open) => !open)}
            className="flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left hover:bg-muted/60"
          >
            <span id="completed-evaluation-title" className="font-display text-lg text-muted-foreground">
              <span className={`mr-2 inline-block text-xs transition-transform ${completedOpen ? "rotate-90" : ""}`}>▶</span>
              완료된 평가
            </span>
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">{groups.completed.length}개</span>
          </button>
          {completedOpen && groups.completed.length > 0 && (
            <div className="border-t p-2 sm:p-3">
              <EvaluationRows completed entries={groups.completed} onMethod={(id, method) => patchEntry(id, { method })} onToggle={(id) => patchEntry(id, { completed: false })} />
            </div>
          )}
          {completedOpen && groups.completed.length === 0 && <p className="border-t p-5 text-center text-sm text-muted-foreground">아직 완료한 평가가 없어요.</p>}
        </section>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-sky-soft px-3 py-2 text-center">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-display text-xl text-secondary-foreground">{value}</div>
    </div>
  );
}

function SubjectTag({ children }: { children: string }) {
  return <span className="inline-block whitespace-nowrap rounded-full border border-sky-mid bg-sky-soft px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{children}</span>;
}

function MethodInput({ entry, completed, onMethod }: { entry: EvaluationEntry; completed: boolean; onMethod: (method: string) => void }) {
  return (
    <AutoTextarea
      aria-label={`${entry.subject} ${entry.element} 평가 방법`}
      value={entry.method}
      onChange={(event) => onMethod(event.target.value)}
      placeholder="평가 방법을 입력하세요"
      rows={1}
      className={`min-h-9 w-full resize-none overflow-hidden rounded-lg border border-sky-mid px-2 py-1.5 text-xs leading-relaxed outline-none placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-inset focus:ring-ring ${completed ? "bg-background/60 text-muted-foreground" : "bg-background text-foreground"}`}
    />
  );
}

function CompletionInput({ entry, onToggle }: { entry: EvaluationEntry; onToggle: () => void }) {
  return (
    <input
      type="checkbox"
      aria-label={`${entry.subject} ${entry.element} 완료 여부`}
      checked={entry.completed}
      onChange={onToggle}
      className="h-4 w-4 shrink-0 accent-sky-strong"
    />
  );
}

function EvaluationRows({ entries, completed = false, onMethod, onToggle }: {
  entries: EvaluationEntry[];
  completed?: boolean;
  onMethod: (id: string, method: string) => void;
  onToggle: (id: string) => void;
}) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border bg-card shadow-sm md:block">
        <table className="w-full min-w-[960px] table-fixed border-collapse text-left text-xs">
          <colgroup><col className="w-[8%]" /><col className="w-[18%]" /><col className="w-[11%]" /><col className="w-[24%]" /><col className="w-[31%]" /><col className="w-[8%]" /></colgroup>
          <thead className="bg-sky-soft text-secondary-foreground">
            <tr><th scope="col" className="px-2 py-2 text-center">과목</th><th scope="col" className="px-2 py-2">단원명</th><th scope="col" className="px-2 py-2">평가 영역</th><th scope="col" className="px-2 py-2">평가 요소</th><th scope="col" className="px-2 py-2">평가 방법</th><th scope="col" className="px-2 py-2 text-center">완료 여부</th></tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className={`border-t align-top ${completed ? "bg-muted/60 text-muted-foreground" : "text-foreground"}`}>
                <td className="px-2 py-2 text-center"><SubjectTag>{entry.subject}</SubjectTag></td>
                <td className="whitespace-pre-wrap break-words px-2 py-2 leading-relaxed">{entry.unit}</td>
                <td className="whitespace-pre-wrap break-words px-2 py-2 leading-relaxed">{entry.area}</td>
                <td className="whitespace-pre-wrap break-words px-2 py-2 leading-relaxed">{entry.element}</td>
                <td className="px-2 py-2"><MethodInput entry={entry} completed={completed} onMethod={(method) => onMethod(entry.id, method)} /></td>
                <td className="px-2 py-2 text-center"><div className="flex justify-center pt-2"><CompletionInput entry={entry} onToggle={() => onToggle(entry.id)} /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 md:hidden">
        {entries.map((entry) => (
          <article key={entry.id} className={`rounded-xl border p-3 shadow-sm ${completed ? "bg-muted/60 text-muted-foreground" : "bg-card text-foreground"}`}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <SubjectTag>{entry.subject}</SubjectTag>
              <label className="flex items-center gap-1.5 text-xs font-semibold"><CompletionInput entry={entry} onToggle={() => onToggle(entry.id)} />완료</label>
            </div>
            <dl className="space-y-1.5 text-xs leading-relaxed">
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2"><dt className="text-muted-foreground">단원명</dt><dd className="whitespace-pre-wrap break-words">{entry.unit}</dd></div>
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2"><dt className="text-muted-foreground">평가 영역</dt><dd className="whitespace-pre-wrap break-words">{entry.area}</dd></div>
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2"><dt className="text-muted-foreground">평가 요소</dt><dd className="whitespace-pre-wrap break-words">{entry.element}</dd></div>
            </dl>
            <div className="mt-2"><MethodInput entry={entry} completed={completed} onMethod={(method) => onMethod(entry.id, method)} /></div>
          </article>
        ))}
      </div>
    </>
  );
}
