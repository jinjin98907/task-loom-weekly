import { memo, useCallback, useMemo } from "react";
import { AutoTextarea } from "@/components/AutoTextarea";
import { TodoList } from "@/components/TodoList";
import { AttendanceCompact } from "@/components/AttendanceCompact";
import { ProgressCell } from "@/components/ProgressCell";
import { EvaluationCell } from "@/components/EvaluationCell";
import { subjectFit } from "@/lib/subject-fit";
import type { Attendance } from "@/lib/attendance";
import type { Todo } from "@/lib/day-data";
import { applyEvaluationMemo, isEvaluationSubject, type EvaluationEntry } from "@/lib/evaluation";
import type { Assignment, Lesson } from "@/lib/progress";

export type DayData = { todos: Todo[]; times?: Todo[]; notices: Todo[]; notice?: string; attendance: Attendance; periods: string[]; details?: string[]; evals?: string[] };

/** 대시보드가 한 번만 만들어 넘기는 고정 동작 묶음 — 칸이 불필요하게 다시 그려지지 않게 한다. */
export type DashboardActions = {
  updateDay: (date: string, fn: (d: DayData) => DayData) => void;
  moveTodo: (date: string, id: string, target: string) => void;
  saveAttendance: (date: string, value: Attendance) => void;
  editSubject: (date: string, period: number, value: string) => void;
  setLesson: (date: string, period: number, subject: string, seq: number) => void;
  toggleSkip: (date: string, period: number, subject: string) => void;
  toggleEvaluation: (id: string, done: boolean) => void;
};

const BLANK = ["", "", "", "", "", ""];

type TodoField = "todos" | "times" | "notices";

export const TodoCell = memo(function TodoCell({ dateKey, field, items, actions, placeholder }: {
  dateKey: string; field: TodoField; items: Todo[]; actions: DashboardActions; placeholder: string;
}) {
  const onChange = useCallback(
    (fn: (items: Todo[]) => Todo[]) => actions.updateDay(dateKey, (x) => ({ ...x, [field]: fn(x[field] ?? []) })),
    [actions, dateKey, field],
  );
  const move = useMemo(
    () => ({ sourceDate: dateKey, onMove: (id: string, target: string) => actions.moveTodo(dateKey, id, target) }),
    [actions, dateKey],
  );
  // 날짜 이동은 체크사항에만 제공한다.
  return <TodoList items={items} onChange={onChange} placeholder={placeholder} {...(field === "todos" ? { move } : {})} />;
});

export const AttendanceCell = memo(function AttendanceCell({ dateKey, value, disabled, actions }: {
  dateKey: string; value: Attendance; disabled: boolean; actions: DashboardActions;
}) {
  const onChange = useCallback((a: Attendance) => actions.saveAttendance(dateKey, a), [actions, dateKey]);
  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-50">
      <AttendanceCompact value={value} onChange={onChange} />
    </fieldset>
  );
});

type PeriodProps = {
  dateKey: string; period: number; subject: string; color: string | undefined; background: string | undefined;
  detail: string; mobile: boolean; evalId: string; evalEntries: EvaluationEntry[];
  assignment: Assignment | undefined; lessons: Lesson[] | undefined; actions: DashboardActions;
};

const shallowSame = (a: object | undefined, b: object | undefined) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === (b as typeof a)[k]);
};

export const PeriodCell = memo(function PeriodCell({ dateKey: k, period: p, subject: v, color, background, detail: det, mobile, evalId, evalEntries, assignment: asg, lessons, actions }: PeriodProps) {
  const fit = subjectFit(v);
  const subj = asg && asg.kind !== "unregistered" ? asg.subject : "";
  return (
    <div className={`grid overflow-hidden rounded-lg border border-sky-mid/70 ${mobile ? "grid-cols-1" : "grid-cols-2"}`}>
      <div className={`flex min-w-0 flex-col ${mobile ? "border-b" : "border-r"} border-sky-mid/50`}>
        <AutoTextarea
          value={v}
          onChange={(e) => actions.editSubject(k, p, e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }}
          placeholder="과목"
          rows={fit.rows}
          style={{ color, background }}
          className={`w-full min-w-0 resize-none overflow-hidden break-words border-b border-sky-mid/70 px-1 py-1 text-center font-semibold leading-tight outline-none focus:ring-2 focus:ring-inset focus:ring-ring ${fit.fontClass} ${background ? "" : "bg-sky-soft"} ${v ? "" : "text-muted-foreground"}`}
        />
        <div className="min-w-0 flex-1 bg-sky-soft/40 px-1.5 py-1">
          {isEvaluationSubject(v) ? (
            <EvaluationCell entries={evalEntries} selectedId={evalId}
              onSelect={(id) => actions.updateDay(k, (x) => { const ev = [...(x.evals ?? BLANK)]; const prev = evalEntries.find((e) => e.id === ev[p]); ev[p] = id; const ds = [...(x.details ?? BLANK)]; ds[p] = applyEvaluationMemo(ds[p] ?? "", prev, evalEntries.find((e) => e.id === id)); return { ...x, evals: ev, details: ds }; })}
              onToggleDone={actions.toggleEvaluation} />
          ) : (
            <ProgressCell assignment={asg} lessons={lessons}
              onSet={(seq) => actions.setLesson(k, p, subj, seq)}
              onToggleSkip={() => actions.toggleSkip(k, p, subj)} />
          )}
        </div>
      </div>
      <AutoTextarea
        value={det}
        rows={Math.max(1, det.split("\n").length)}
        onChange={(e) => { const val = e.target.value; actions.updateDay(k, (x) => { const ds = [...(x.details ?? BLANK)]; ds[p] = val; return { ...x, details: ds }; }); }}
        placeholder="수업 내용·준비물·메모"
        className="min-w-0 resize-none overflow-hidden bg-card px-1.5 py-1 text-xs leading-snug text-foreground outline-none placeholder:text-muted-foreground/60 focus:ring-2 focus:ring-inset focus:ring-ring"
      />
    </div>
  );
}, (a, b) =>
  a.dateKey === b.dateKey && a.period === b.period && a.subject === b.subject && a.color === b.color && a.background === b.background &&
  a.detail === b.detail && a.mobile === b.mobile && a.evalId === b.evalId && a.evalEntries === b.evalEntries &&
  a.lessons === b.lessons && a.actions === b.actions && shallowSame(a.assignment, b.assignment));
