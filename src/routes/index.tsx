import { createFileRoute } from "@tanstack/react-router";
import { BACKUP_KEYS, buildFullBackup, parseFullBackup } from "@/lib/full-backup";
import { AppTabs } from "@/components/AppTabs";
import { AutoTextarea } from "@/components/AutoTextarea";
import { TodoList } from "@/components/TodoList";
import { moveTodo } from "@/lib/todo-move";
import { subjectFit } from "@/lib/subject-fit";
import { dashboardWeeks } from "@/lib/dashboard-view";
import { useIsMobile } from "@/hooks/use-mobile";

import { useEffect, useMemo, useState } from "react";
import { type Attendance, emptyAttendance, normalizeAttendance } from "@/lib/attendance";
import { AttendanceCompact } from "@/components/AttendanceCompact";
import { useAttendanceStorage } from "@/components/AttendanceProvider";
import { AttendanceBackupPanel } from "@/components/AttendanceBackupPanel";
import { attendanceDays, stripAttendance, type AttendanceState } from "@/lib/attendance-storage/model";
import { readAttendanceState } from "@/lib/attendance-storage/db";
import { normalizeNotices, type Todo } from "@/lib/day-data";
import { normalizeRules, styleFor, type ColorRule } from "@/lib/keyword-colors";
import { ProgressCell } from "@/components/ProgressCell";
import { EvaluationCell } from "@/components/EvaluationCell";
import { applyEvaluationMemo, createDefaultEvaluation, EVALUATION_KEY, isEvaluationSubject, loadEvaluation, saveEvaluation, setEvaluationCompleted, type EvaluationEntry } from "@/lib/evaluation";
import { assignProgress, plansOf, PROGRESS_KEY, semesterDays, setSlotLesson, slotKey, toggleSkip, type ProgressStore, type Slot } from "@/lib/progress";
import { loadProgress, saveProgress } from "@/lib/progress-store";
import { cellKey, MY_CLASS_KEY, normalizeClass, setSubject, subjectFor, YEARLY_KEY, type YCells } from "@/lib/class-sync";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { view?: string } =>
    typeof search["view"] === "string" ? { view: search["view"] } : {},
  head: () => ({
    meta: [
      { title: "우리반 주간 대시보드 | 초등 교사 업무·시간표" },
      { name: "description", content: "초등 교사를 위한 주간 업무, 공지사항, 1~6교시 시간표 대시보드" },
      { property: "og:title", content: "우리반 주간 대시보드" },
      { property: "og:description", content: "주간 업무와 시간표를 한눈에 관리하세요." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

type DayData = { todos: Todo[]; times?: Todo[]; notices: Todo[]; notice?: string; attendance: Attendance; periods: string[]; details?: string[]; evals?: string[] };
type Store = Record<string, DayData>;

const KEY = "teacher-dashboard-v1";
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const emptyDay = (): DayData => ({ todos: [], notices: [], attendance: emptyAttendance(), periods: ["", "", "", "", "", ""] });
const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mondayOf = (d: Date) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - diff);
  return x;
};

function Dashboard() {
  const { view } = Route.useSearch();
  const navigate = Route.useNavigate();
  const attendanceStorage = useAttendanceStorage();
  const [store, setStore] = useState<Store>({});
  const [loaded, setLoaded] = useState(false);
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const [showWeekend, setShowWeekend] = useState(false);
  const [rules, setRules] = useState<ColorRule[]>([]);
  const [yCells, setYCells] = useState<YCells>({});
  const [myClass, setMyClass] = useState(0);
  const [progress, setProgress] = useState<ProgressStore>({});
  const [evalEntries, setEvalEntries] = useState<EvaluationEntry[]>(createDefaultEvaluation);
  const isMobile = useIsMobile();
  const dayView = isMobile && view !== "week";
  const [day, setDay] = useState(() => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); });

  useEffect(() => {
    try { setStore(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch {}
    const readShared = () => {
      try { setRules(normalizeRules(JSON.parse(localStorage.getItem("teacher-yearly-color-rules-v1") || "[]"))); } catch {}
      try { setYCells(JSON.parse(localStorage.getItem(YEARLY_KEY) || "{}")); } catch {}
      setMyClass(normalizeClass(localStorage.getItem(MY_CLASS_KEY)));
      setProgress(loadProgress(localStorage));
      setEvalEntries(loadEvaluation(localStorage));
    };
    readShared();
    setLoaded(true);
    // 다른 창/탭에서 학년 시간표를 고치거나 클라우드 동기화가 데이터를 내려오면 즉시 반영
    const onStorage = (e: StorageEvent) => {
      if (!e.key) return;
      if (e.key === KEY) {
        try { setStore(JSON.parse(e.newValue || "{}")); } catch {}
      }
      if (e.key === YEARLY_KEY || e.key === MY_CLASS_KEY || e.key === "teacher-yearly-color-rules-v1" || e.key === PROGRESS_KEY || e.key === EVALUATION_KEY) readShared();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => { if (loaded) localStorage.setItem(KEY, JSON.stringify(store)); }, [store, loaded]);
  // 과목 칸 = 학년 전체 시간표의 내 학급 칸 (세부 내용은 대시보드에만 저장)
  const editSubject = (k: string, p: number, val: string) => {
    let cur: YCells = {};
    try { cur = JSON.parse(localStorage.getItem(YEARLY_KEY) || "{}"); } catch {}
    const next = setSubject(cur, k, myClass, p, val);
    localStorage.setItem(YEARLY_KEY, JSON.stringify(next));
    setYCells(next);
  };

  // 학기 전체 시간표를 날짜·교시 순으로 훑어 과목별 진도를 이어서 배정 (원본 진도표·메모는 건드리지 않음)
  const plans = useMemo(() => plansOf(progress), [progress]);
  const slots = useMemo<Slot[]>(() => semesterDays().flatMap((k) => [0, 1, 2, 3, 4, 5].map((p) => ({ key: slotKey(k, p), subject: subjectFor(yCells, k, myClass, p, store[k]?.periods?.[p] ?? "") }))), [yCells, myClass, store]);
  const assigned = useMemo(() => assignProgress(slots, plans, progress.overrides), [slots, plans, progress.overrides]);
  const updateProgress = (fn: (o: NonNullable<ProgressStore["overrides"]>) => NonNullable<ProgressStore["overrides"]>) => {
    const cur = loadProgress(localStorage);
    const next = { ...cur, overrides: fn(cur.overrides ?? {}) };
    saveProgress(next);
    setProgress(next);
  };

  const weeks = useMemo(() => dashboardWeeks(monday, day, isMobile, view, showWeekend), [monday, showWeekend, isMobile, view, day]);
  const days = weeks[0] ?? [];
  const lastWeek = weeks[weeks.length - 1] ?? [];
  const attendanceStore = useMemo(() => attendanceDays(attendanceStorage.state, String(myClass + 1)), [attendanceStorage.state, myClass]);
  const shiftDay = (n: number) => setDay((d) => { const x = new Date(d); x.setDate(x.getDate() + n); if (!showWeekend) while (x.getDay() === 0 || x.getDay() === 6) x.setDate(x.getDate() + (n < 0 ? -1 : 1)); return x; });
  const todayKey = keyOf(new Date());

  const get = (k: string): DayData => {
    const d = store[k];
    if (!d) return emptyDay();
    return { ...emptyDay(), ...d, attendance: normalizeAttendance(d.attendance), notices: normalizeNotices(d) };
  };
  const update = (k: string, fn: (d: DayData) => DayData) => setStore((s) => {
    const cur = s[k] ?? emptyDay();
    const base: DayData = { ...emptyDay(), ...cur, notices: normalizeNotices(cur) };
    delete base.notice; // 예전 형식(긴 글 한 칸)은 항목 목록으로 옮겼으니 지운다
    return { ...s, [k]: fn(base) };
  });
  const shift = (w: number) => { const d = new Date(monday); d.setDate(d.getDate() + w * 7); setMonday(d); };

  const end = lastWeek[lastWeek.length - 1] ?? monday;
  const cols = dayView ? `76px minmax(0, 1fr)` : isMobile ? `76px repeat(${days.length}, 280px)` : `120px repeat(${days.length}, minmax(0, 1fr))`;
  const changeView = (next: "day" | "week") => {
    if (next === "week") setMonday(mondayOf(day));
    else setDay(monday);
    void navigate({ search: (prev) => ({ ...prev, view: next }), replace: true });
  };

  return (
    <div className="min-h-screen bg-background p-2 sm:p-6">
      <AppTabs />
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl text-foreground">🏫 우리반 주간 대시보드</h1>
          <p className="text-sm text-muted-foreground">
            {dayView ? `${day.getFullYear()}년 ${day.getMonth() + 1}월 ${day.getDate()}일 (${DAYS[day.getDay()]})` : <>{monday.getFullYear()}년 {monday.getMonth() + 1}월 {monday.getDate()}일 – {end.getMonth() + 1}월 {end.getDate()}일</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NavBtn onClick={async () => {
            const attendance = attendanceStorage.owner ? await readAttendanceState(attendanceStorage.owner) : undefined;
            const backup = buildFullBackup(localStorage);
            if (!attendanceStorage.owner) backup.dashboard = stripAttendance(backup.dashboard);
            const blob = new Blob([JSON.stringify({ ...backup, ...(attendance ? { attendance } : {}) }, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url; a.download = `우리반-통합-백업-${keyOf(new Date())}.json`;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          }}>💾 데이터 전체 백업</NavBtn>
          <label className="cursor-pointer rounded-lg border border-sky-mid bg-sky-soft px-4 py-2 text-sm font-semibold text-secondary-foreground transition hover:bg-sky-mid">
            📂 데이터 복원
            <input type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = "";
              if (!f) return;
              try {
                const data = JSON.parse(await f.text()) as { attendance?: AttendanceState };
                const parsed = parseFullBackup(data);
                if (!parsed) throw new Error();
                if (!confirm("현재 데이터를 백업 파일 내용으로 바꿀까요?")) return;
                if (data.attendance) {
                  if (!attendanceStorage.owner) { alert("출결 자료를 복원하려면 먼저 로그인해 주세요."); return; }
                  await attendanceStorage.restore(data.attendance, "replace", true);
                }
                if (parsed.dashboard && attendanceStorage.owner) {
                  const legacy = JSON.parse(parsed.dashboard) as Record<string, { attendance?: unknown }>;
                  await attendanceStorage.importLegacy(legacy, String(myClass + 1));
                  parsed.dashboard = JSON.stringify(stripAttendance(legacy));
                }
                for (const [k, v] of Object.entries(parsed)) {
                  const key = BACKUP_KEYS[k as keyof typeof BACKUP_KEYS];
                  const old = localStorage.getItem(key);
                  localStorage.setItem(key, v as string);
                  window.dispatchEvent(new StorageEvent("storage", { key, oldValue: old, newValue: v as string }));
                }
              } catch { alert("올바른 백업 파일이 아니에요."); }
            }} />
          </label>
          <AttendanceBackupPanel />
          <span className="mx-1 h-6 w-px bg-border" />
          <label className="flex items-center gap-1 text-sm text-muted-foreground">
            내 학급
            <select aria-label="내 학급" value={myClass} onChange={(e) => { const n = normalizeClass(e.target.value); setMyClass(n); localStorage.setItem(MY_CLASS_KEY, String(n)); }} className="rounded-lg border border-sky-mid bg-card px-2 py-1.5 text-sm font-semibold text-secondary-foreground">
              <option value={0}>1반</option><option value={1}>2반</option><option value={2}>3반</option>
            </select>
          </label>
          <label className="mr-2 flex items-center gap-1 text-sm text-muted-foreground">
            <input type="checkbox" className="accent-sky-strong" checked={showWeekend} onChange={(e) => setShowWeekend(e.target.checked)} />
            주말 보기
          </label>
          {isMobile && <div role="group" aria-label="대시보드 보기" className="flex rounded-lg border border-sky-mid bg-sky-soft p-1">
            {(["day", "week"] as const).map((mode) => <button key={mode} aria-pressed={mode === (dayView ? "day" : "week")} onClick={() => changeView(mode)} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${mode === (dayView ? "day" : "week") ? "bg-primary text-primary-foreground" : "text-secondary-foreground"}`}>{mode === "day" ? "하루 보기" : "주간 보기"}</button>)}
          </div>}
          {dayView ? (<>
            <NavBtn onClick={() => shiftDay(-1)}>◀ 이전 날</NavBtn>
            <button onClick={() => { const t = new Date(); setDay(new Date(t.getFullYear(), t.getMonth(), t.getDate())); }} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90">오늘</button>
            <NavBtn onClick={() => shiftDay(1)}>다음 날 ▶</NavBtn>
          </>) : (<>
          <NavBtn onClick={() => shift(-1)}>◀ 이전 주</NavBtn>
          <button onClick={() => setMonday(mondayOf(new Date()))} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90">오늘</button>
          <NavBtn onClick={() => shift(1)}>다음 주 ▶</NavBtn>
          </>)}
        </div>
      </header>


      <div className="space-y-6">
      {weeks.map((days, wi) => (
      <section key={wi}>
        <h2 className="mb-2 font-display text-lg text-secondary-foreground">
          {wi === 0 ? "📌 " : ""}{(days[0] ?? monday).getMonth() + 1}월 {(days[0] ?? monday).getDate()}일 {dayView ? `(${DAYS[(days[0] ?? monday).getDay()]})` : "주간"}
        </h2>
      {isMobile && !dayView && <p className="mb-2 text-xs text-muted-foreground">↔ 표를 좌우로 밀어 이번 주 업무를 확인하세요.</p>}
      <div role="region" aria-label={dayView ? "하루 업무표" : `주간 업무표 ${wi + 1}`} tabIndex={isMobile && !dayView ? 0 : undefined} className="max-w-full overflow-x-auto">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm" style={isMobile && !dayView ? { width: 76 + days.length * 280 } : undefined}>
        <div className="grid border-b bg-sky-soft" style={{ gridTemplateColumns: cols }}>
          <div className="p-2" />
          {days.map((d) => {
            const isToday = keyOf(d) === todayKey;
            return (
              <div key={keyOf(d)} className={`border-l p-2 text-center font-display text-base ${isToday ? "bg-sky-strong text-primary-foreground" : "text-foreground"}`}>
                {d.getMonth() + 1}월 {d.getDate()}일 ({DAYS[d.getDay()]})
              </div>
            );
          })}
        </div>

        <Row label="✅ 체크사항" cols={cols}>
          {days.map((d) => { const k = keyOf(d); return (
            <Cell key={k} today={k === todayKey}><TodoList items={get(k).todos} onChange={(fn) => update(k, (x) => ({ ...x, todos: fn(x.todos) }))} move={{ sourceDate: k, onMove: (id, target) => setStore((s) => moveTodo(s, k, target, id, emptyDay)) }} placeholder="+ 업무 추가 (Alt+Enter 줄바꿈)" /></Cell>
          ); })}
        </Row>

        <Row label="⏰ 기억해야 하는 시간" cols={cols}>
          {days.map((d) => { const k = keyOf(d); return (
            <Cell key={k} today={k === todayKey}><TodoList items={get(k).times ?? []} onChange={(fn) => update(k, (x) => ({ ...x, times: fn(x.times ?? []) }))} placeholder="+ 시간 추가 (Alt+Enter 줄바꿈)" /></Cell>
          ); })}
        </Row>

        <Row label="📢 안내사항" cols={cols}>
          {days.map((d) => { const k = keyOf(d); return (
            <Cell key={k} today={k === todayKey}>
              <TodoList items={get(k).notices} onChange={(fn) => update(k, (x) => ({ ...x, notices: fn(x.notices) }))} placeholder="+ 안내 추가 (Alt+Enter 줄바꿈)" />
            </Cell>
          ); })}
        </Row>

        <Row label="👤 출결" cols={cols}>
          {days.map((d) => { const k = keyOf(d); const a = attendanceStore[k]?.attendance ?? emptyAttendance(); return (
            <Cell key={k} today={k === todayKey}>
              <fieldset disabled={!attendanceStorage.owner || !attendanceStorage.loaded} className="min-w-0 disabled:opacity-50"><AttendanceCompact value={a} onChange={(na) => { void attendanceStorage.save(k, String(myClass + 1), na); }} /></fieldset>
            </Cell>
          ); })}
        </Row>

        {[0, 1, 2, 3, 4, 5].map((p) => (
          <Row key={p} label={`${p + 1}교시`} cols={cols}>
            {days.map((d) => { const k = keyOf(d); const v = subjectFor(yCells, k, myClass, p, get(k).periods[p] ?? ""); const yc = yCells[cellKey(k, myClass, p)]; const det = get(k).details?.[p] ?? ""; const st = { ...styleFor(v, rules), ...(yc?.c ? { color: yc.c } : {}), ...(yc?.b ? { background: yc.b } : {}) }; const fit = subjectFit(v); return (
              <Cell key={k} today={k === todayKey}>
                <div className={`grid overflow-hidden rounded-lg border border-sky-mid/70 ${isMobile ? "grid-cols-1" : "grid-cols-2"}`}>
                  <div className={`flex min-w-0 flex-col ${isMobile ? "border-b" : "border-r"} border-sky-mid/50`}>
                  <AutoTextarea
                    value={v}
                    onChange={(e) => editSubject(k, p, e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }}
                    placeholder="과목"
                    rows={fit.rows}
                    style={{ color: st.color, background: st.background }}
                    className={`w-full min-w-0 resize-none overflow-hidden break-words border-b border-sky-mid/70 px-1 py-1 text-center font-semibold leading-tight outline-none focus:ring-2 focus:ring-inset focus:ring-ring ${fit.fontClass} ${st.background ? "" : "bg-sky-soft"} ${v ? "" : "text-muted-foreground"}`}
                  />
                  <div className="min-w-0 flex-1 bg-sky-soft/40 px-1.5 py-1">
                    {isEvaluationSubject(v) ? (() => { const cur = get(k).evals?.[p] ?? ""; return (
                      <EvaluationCell entries={evalEntries} selectedId={cur}
                        onSelect={(id) => update(k, (x) => { const ev = [...(x.evals ?? ["", "", "", "", "", ""])]; const prev = evalEntries.find((e) => e.id === ev[p]); ev[p] = id; const ds = [...(x.details ?? ["", "", "", "", "", ""])]; ds[p] = applyEvaluationMemo(ds[p] ?? "", prev, evalEntries.find((e) => e.id === id)); return { ...x, evals: ev, details: ds }; })}
                        onToggleDone={(id, done) => { const next = setEvaluationCompleted(loadEvaluation(localStorage), id, done); saveEvaluation(next); setEvalEntries(next); }} />
                    ); })() : (() => { const sk = slotKey(k, p); const asg = assigned[sk]; const subj = asg && asg.kind !== "unregistered" ? asg.subject : ""; return (
                      <ProgressCell assignment={asg} lessons={subj ? plans[subj] : undefined}
                        onSet={(seq) => updateProgress((o) => setSlotLesson(o, slots, sk, subj, seq))}
                        onToggleSkip={() => updateProgress((o) => toggleSkip(o, sk, subj))} />
                    ); })()}
                  </div>
                  </div>
                  <AutoTextarea
                    value={det}
                    rows={Math.max(1, det.split("\n").length)}
                    onChange={(e) => { const val = e.target.value; update(k, (x) => { const ds = [...(x.details ?? ["", "", "", "", "", ""])]; ds[p] = val; return { ...x, details: ds }; }); }}
                    placeholder="수업 내용·준비물·메모"
                    className="min-w-0 resize-none overflow-hidden bg-card px-1.5 py-1 text-xs leading-snug text-foreground outline-none placeholder:text-muted-foreground/60 focus:ring-2 focus:ring-inset focus:ring-ring"
                  />
                </div>
              </Cell>
            ); })}
          </Row>
        ))}
      </div>
      </div>
      </section>
      ))}
      </div>
    </div>
  );
}

function NavBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button onClick={onClick} className="rounded-lg border border-sky-mid bg-sky-soft px-4 py-2 text-sm font-semibold text-secondary-foreground transition hover:bg-sky-mid">{children}</button>;
}

function Row({ label, cols, children }: { label: string; cols: string; children: React.ReactNode }) {
  return (
    <div className="grid border-b last:border-b-0" style={{ gridTemplateColumns: cols }}>
      <div className="flex items-center justify-center bg-sky-soft p-1 sm:p-3 text-center font-display text-sm sm:text-base text-secondary-foreground">{label}</div>
      {children}
    </div>
  );
}

function Cell({ today, children }: { today: boolean; children: React.ReactNode }) {
  return <div className={`border-l p-2 ${today ? "bg-today" : ""}`}>{children}</div>;
}
