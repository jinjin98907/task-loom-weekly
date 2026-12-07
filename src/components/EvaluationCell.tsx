import { EVALUATION_SUBJECTS, type EvaluationEntry } from "@/lib/evaluation";

type Props = {
  entries: EvaluationEntry[];
  selectedId: string;
  onSelect: (id: string) => void;
  onToggleDone: (id: string, done: boolean) => void;
};

/** 과목에 '평가'가 적힌 칸: 평가 계획 항목을 고르고 완료 체크 */
export function EvaluationCell({ entries, selectedId, onSelect, onToggleDone }: Props) {
  const sel = entries.find((e) => e.id === selectedId);
  return (
    <div className="min-w-0 space-y-0.5">
      <select
        aria-label="평가 항목 선택"
        value={selectedId}
        onChange={(e) => onSelect(e.target.value)}
        className="w-full min-w-0 rounded border border-sky-mid/70 bg-card px-1 py-0.5 text-[10px] text-secondary-foreground"
      >
        <option value="">평가 항목 선택…</option>
        {EVALUATION_SUBJECTS.map((s) => {
          const rows = entries.filter((e) => e.subject === s);
          return rows.length ? (
            <optgroup key={s} label={s}>
              {rows.map((e) => <option key={e.id} value={e.id}>{e.completed ? "✓ " : ""}{e.element}</option>)}
            </optgroup>
          ) : null;
        })}
      </select>
      {sel && (
        <>
          <div className="text-[10px] leading-tight text-muted-foreground">[{sel.subject}] {sel.unit}</div>
          <div className="break-words text-xs font-semibold leading-snug text-foreground">{sel.element}</div>
          <div className="whitespace-pre-wrap break-words text-[10px] text-secondary-foreground">📝 {sel.method.trim() || "평가 방법 미입력"}</div>
          <label className="flex items-center gap-1 text-[10px] text-secondary-foreground">
            <input type="checkbox" checked={sel.completed} onChange={(e) => onToggleDone(sel.id, e.target.checked)} />
            평가 완료
          </label>
        </>
      )}
    </div>
  );
}
