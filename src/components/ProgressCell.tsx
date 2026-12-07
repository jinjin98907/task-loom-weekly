import type { Assignment, Lesson } from "@/lib/progress";
import { unitSummary } from "@/lib/progress";

type Props = {
  assignment: Assignment | undefined;
  lessons: Lesson[] | undefined;
  onSet: (seq: number) => void;
  onToggleSkip: () => void;
};

const arrow = "flex h-5 w-5 shrink-0 items-center justify-center rounded border border-sky-mid/70 bg-card text-[10px] leading-none text-secondary-foreground hover:bg-sky-mid disabled:cursor-not-allowed disabled:opacity-30";

/** 시간표 칸 안 진도 표시: 단원 · 학습 주제 · 차시/쪽수 · 비고 태그, 좌우 화살표와 차시 바로 선택 */
export function ProgressCell({ assignment: a, lessons, onSet, onToggleSkip }: Props) {
  if (!a) return <div className="text-[10px] text-muted-foreground/50">—</div>;
  if (a.kind === "unregistered") return <div className="text-[10px] text-muted-foreground">진도표 미등록</div>;
  if (a.kind === "skip") return (
    <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
      <span>수업 없음 · 차시 미사용</span>
      <button type="button" onClick={onToggleSkip} className="rounded border border-sky-mid/70 px-1 hover:bg-sky-mid">되돌리기</button>
    </div>
  );
  const list = lessons ?? [];
  if (a.kind === "done") return (
    <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
      <button type="button" aria-label="이전 차시" className={arrow} onClick={() => onSet(list.length)}>◀</button>
      <span>{a.subject} 전체 {a.count}차시 완료</span>
    </div>
  );
  const l = a.lesson;
  const groups = unitSummary(list);
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="truncate text-[10px] leading-tight text-muted-foreground" title={l.unit}>{l.unit}</div>
      <div className="break-words text-xs font-semibold leading-snug text-foreground">{l.topic}</div>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] text-secondary-foreground">
        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap">
        <button type="button" aria-label="이전 차시" title="이전 차시" className={arrow} disabled={a.index <= 0} onClick={() => onSet(l.seq - 1)}>◀</button>
        <span className="relative rounded px-0.5 underline decoration-dotted underline-offset-2 hover:bg-sky-mid/60">
          {l.lesson}/{l.total}차시
          <select
            aria-label="차시 직접 선택"
            title="차시 직접 선택"
            value={l.seq}
            onChange={(e) => onSet(Number(e.target.value))}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          >
            {groups.map((g) => (
              <optgroup key={g.unit} label={g.unit}>
                {list.filter((x) => x.unit === g.unit).map((x) => (
                  <option key={x.seq} value={x.seq}>{x.lesson}/{x.total} {x.topic}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </span>
        <button type="button" aria-label="다음 차시" title="다음 차시" className={arrow} disabled={a.index >= a.count - 1} onClick={() => onSet(l.seq + 1)}>▶</button>
        </span>
        {l.pages && <span className="whitespace-nowrap">{l.pages}쪽</span>}
        <button type="button" onClick={onToggleSkip} title="행사·수업 취소: 이 칸은 차시를 쓰지 않아요" className="ml-auto whitespace-nowrap rounded px-1 text-[10px] text-muted-foreground hover:bg-sky-mid/60">수업 없음</button>
      </div>
      {l.note && (
        <div className="flex flex-wrap gap-1">
          {l.note.split(/[,·\s]+/).filter(Boolean).map((t) => (
            <span key={t} className="rounded-full bg-sky-mid/60 px-1.5 py-px text-[9px] text-secondary-foreground">{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}
