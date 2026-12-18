// 주간 대시보드 복사·붙여넣기의 순수 규칙. 출결은 별도 저장소라 여기서 다루지 않는다.
import type { Todo } from "@/lib/day-data";

export type PeriodClip = { subject: string; detail: string; evalId: string };
export type DayClip = { todos: Todo[]; times: Todo[]; notices: Todo[]; periods: PeriodClip[] };
type DayLike = { todos: Todo[]; times?: Todo[]; notices: Todo[]; details?: string[]; evals?: string[] };

const PERIODS = [0, 1, 2, 3, 4, 5];
const BLANK = ["", "", "", "", "", ""];

/** 교시를 복사할 때 클립보드에 함께 넣는 글. */
export const periodClipText = (c: PeriodClip) => [c.subject, c.detail].filter(Boolean).join("\n");
export const isEmptyPeriod = (c: PeriodClip | undefined) => !c || (!c.subject.trim() && !c.detail.trim());

/** 여러 줄을 붙여넣으면 줄마다 항목 하나로 나눈다. 한 줄이면 null(일반 붙여넣기). */
export function todosFromPaste(text: string): { text: string; done: boolean }[] | null {
  const items = text.split(/\r\n?|\n/).flatMap((line) => {
    const m = /^\s*(?:[-*•]\s+)?(?:\[([ xX]?)\]\s*)?(.*)$/.exec(line);
    const body = (m?.[2] ?? "").trim();
    return body ? [{ text: body, done: /x/i.test(m?.[1] ?? "") }] : [];
  });
  return items.length > 1 ? items : null;
}

export function copyDay(day: DayLike, subjects: string[]): DayClip {
  return {
    todos: day.todos, times: day.times ?? [], notices: day.notices,
    periods: PERIODS.map((p) => ({ subject: subjects[p] ?? "", detail: day.details?.[p] ?? "", evalId: day.evals?.[p] ?? "" })),
  };
}

export const isEmptyDay = (clip: DayClip) =>
  !clip.todos.length && !clip.times.length && !clip.notices.length && clip.periods.every(isEmptyPeriod);

/** 붙여넣으면 지워지는 교시 수: 대상 교시에 다른 내용이나 다른 평가 선택이 이미 있는 경우만 센다. */
export function periodConflicts(clip: (PeriodClip | undefined)[], subjects: string[], details: string[], evals: string[] = []): number {
  return PERIODS.filter((p) => {
    const c = clip[p];
    if (!c || isEmptyPeriod(c)) return false;
    const [s, d] = [subjects[p] ?? "", details[p] ?? ""];
    const ev = evals[p] ?? "";
    return ((s.trim() !== "" || d.trim() !== "") && (s !== c.subject || d !== c.detail)) || (ev !== "" && ev !== c.evalId);
  }).length;
}

/** 내용이 있는 복사 교시만 대상의 수업 메모·평가 선택을 바꾼다. 빈 교시는 대상을 그대로 둔다. */
export function pastePeriods<T extends DayLike>(day: T, clip: (PeriodClip | undefined)[]): T {
  const details = [...(day.details ?? BLANK)];
  const evals = [...(day.evals ?? BLANK)];
  for (const p of PERIODS) {
    const c = clip[p];
    if (!c || isEmptyPeriod(c)) continue;
    details[p] = c.detail;
    evals[p] = c.evalId;
  }
  return { ...day, details, evals };
}

/** 하루 붙여넣기: 체크사항·시간·안내사항은 기존 목록 뒤에 새 항목으로 덧붙이고, 교시는 pastePeriods 규칙을 따른다. */
export function pasteDay<T extends DayLike>(day: T, clip: DayClip, newId: () => string): T {
  const add = (items: Todo[]) => items.map((t) => ({ ...t, id: newId() }));
  return pastePeriods({
    ...day,
    todos: [...day.todos, ...add(clip.todos)],
    times: [...(day.times ?? []), ...add(clip.times)],
    notices: [...day.notices, ...add(clip.notices)],
  }, clip.periods);
}
