import { useCallback, useEffect, useRef, useState } from "react";
import {
  addSnapshot, changedAreas, readState, recordChange, redoStep, sameState, snapshotKey, undoStep,
  HISTORY_KEYS, ATTENDANCE_HISTORY_KEY, type DataState, type Snapshot, type UndoStacks,
} from "@/lib/history";
import { OWNER_KEY } from "@/lib/cloud-local-owner";
import { useAttendanceStorage } from './AttendanceProvider';
import { readAttendanceHistory, writeAttendanceHistory } from '@/lib/attendance-storage/db';
import type { AttendanceState } from '@/lib/attendance-storage/model';

const SNAPSHOT_SAVE_MS = 4000;
const ownerOf = () => localStorage.getItem(OWNER_KEY) || "guest";

async function loadSnapshots(owner: string): Promise<Snapshot[]> {
  try {
    const saved = await readAttendanceHistory(owner);
    if (saved) return saved;
    const legacy = JSON.parse(localStorage.getItem(snapshotKey(owner)) || "[]") as unknown;
    return Array.isArray(legacy) ? legacy as Snapshot[] : [];
  } catch { return []; }
}
async function saveSnapshots(owner: string, list: Snapshot[]) {
  try { await writeAttendanceHistory(owner, list); localStorage.removeItem(snapshotKey(owner)); } catch { /* retain any existing legacy history */ }
}

function applyState(target: DataState) {
  for (const key of HISTORY_KEYS) {
    if (key === ATTENDANCE_HISTORY_KEY) continue;
    const old = localStorage.getItem(key);
    const v = target[key] ?? null;
    if (old === v) continue;
    if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v);
    window.dispatchEvent(new StorageEvent("storage", { key, oldValue: old, newValue: v }));
  }
}

const fmt = (t: number) => {
  const d = new Date(t), now = new Date();
  const time = d.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `오늘 ${time}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `어제 ${time}`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${time}`;
};

export function HistoryControls() {
  const attendance = useAttendanceStorage();
  const attendanceRef = useRef(attendance); attendanceRef.current = attendance;
  const ready = useRef(false);
  const applying = useRef(false);
  const currentState = () => readState(localStorage, attendanceRef.current.owner && attendanceRef.current.loaded ? attendanceRef.current.state : undefined);
  const apply = async (target: DataState) => {
    const data = target[ATTENDANCE_HISTORY_KEY];
    if (data && attendanceRef.current.owner) await attendanceRef.current.restore(JSON.parse(data) as AttendanceState, 'replace', true);
    applyState(target);
  };
  const last = useRef<DataState | null>(null);
  const owner = useRef("guest");
  const stacks = useRef<UndoStacks>({ undo: [], redo: [], lastPushAt: 0 });
  const [counts, setCounts] = useState({ undo: 0, redo: 0 });
  const [open, setOpen] = useState(false);
  const [snaps, setSnaps] = useState<Snapshot[]>([]);

  const sync = () => setCounts({ undo: stacks.current.undo.length, redo: stacks.current.redo.length });

  // 버전 기록은 고칠 때마다 통째로 읽고 쓰지 않고, 최신 상태만 들고 있다가 몇 초에 한 번 기기에 저장한다.
  const pending = useRef<{ owner: string; state: DataState } | null>(null);
  const flushTimer = useRef<number | null>(null);
  const flush = useCallback(async () => {
    if (flushTimer.current !== null) { clearTimeout(flushTimer.current); flushTimer.current = null; }
    const job = pending.current;
    pending.current = null;
    if (!job) return;
    await saveSnapshots(job.owner, addSnapshot(await loadSnapshots(job.owner), job.state, Date.now()));
  }, []);
  const queue = (o: string, state: DataState) => {
    pending.current = { owner: o, state };
    if (flushTimer.current === null) flushTimer.current = window.setTimeout(() => { void flush(); }, SNAPSHOT_SAVE_MS);
  };

  useEffect(() => {
    owner.current = ownerOf();
    last.current = currentState();
    let active = true;
    let ticking = false;
    const tick = async () => {
      if (ticking || applying.current || document.hidden) return;
      ticking = true;
      const cur = currentState();
      const o = ownerOf();
      if (o !== owner.current || ready.current !== attendanceRef.current.loaded) {
        // 계정이 바뀌면 다른 계정의 기록이 섞이지 않도록 초기화
        await flush(); // 이전 계정의 대기 중인 기록은 그 계정에 저장
        owner.current = o; last.current = cur;
        ready.current = attendanceRef.current.loaded;
        stacks.current = { undo: [], redo: [], lastPushAt: 0 }; sync();
        const baseline = await loadSnapshots(o);
        if (active && o === ownerOf()) await saveSnapshots(o, addSnapshot(baseline, cur, Date.now()));
        ticking = false; return;
      }
      if (last.current && !sameState(cur, last.current)) {
        stacks.current = recordChange(stacks.current, last.current, Date.now()); sync();
        last.current = cur;
        queue(o, cur);
      }
      ticking = false;
    };
    const id = setInterval(tick, 700);
    // 화면을 떠나거나 가릴 때는 기다리지 않고 바로 저장한다.
    const leave = () => { if (document.hidden) void flush(); };
    const hide = () => { void flush(); };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", hide);
    return () => { active = false; clearInterval(id); document.removeEventListener("visibilitychange", leave); window.removeEventListener("pagehide", hide); void flush(); };
  }, [flush]);

  const go = useCallback(async (dir: "undo" | "redo") => {
    if (applying.current) return;
    const cur = currentState();
    const res = dir === "undo" ? undoStep(stacks.current, cur) : redoStep(stacks.current, cur);
    if (!res) return;
    stacks.current = res.stacks;
    applying.current = true;
    await apply(res.target);
    last.current = res.target;
    applying.current = false;
    sync();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return; // 글자 입력 중엔 브라우저 기본 되돌리기
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); go("undo"); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); go("redo"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const openList = async () => { await flush(); setSnaps(await loadSnapshots(owner.current)); setOpen(true); };
  const restore = async (s: Snapshot) => {
    if (!confirm(`${fmt(s.at)} 상태로 되돌릴까요?\n지금 상태도 버전 기록에 남아서 다시 돌아올 수 있어요.`)) return;
    await flush();
    const cur = currentState();
    await saveSnapshots(owner.current, addSnapshot(await loadSnapshots(owner.current), cur, Date.now(), true));
    stacks.current = recordChange({ ...stacks.current, lastPushAt: 0 }, cur, Date.now());
    applying.current = true;
    await apply(s.state);
    last.current = s.state;
    applying.current = false;
    sync(); setOpen(false);
  };

  const btn = "rounded-full px-2.5 py-1.5 text-sm font-semibold text-secondary-foreground transition hover:bg-sky-soft disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <>
      <div className="fixed bottom-3 left-3 z-40 flex items-center gap-0.5 rounded-full border border-sky-mid bg-card/95 p-1 shadow-md backdrop-blur print:hidden">
        <button type="button" className={btn} disabled={!counts.undo} onClick={() => go("undo")} title="되돌리기 (Ctrl+Z)" aria-label="되돌리기">↶</button>
        <button type="button" className={btn} disabled={!counts.redo} onClick={() => go("redo")} title="다시 실행 (Ctrl+Y)" aria-label="다시 실행">↷</button>
        <span className="h-4 w-px bg-border" />
        <button type="button" className={btn} onClick={openList} title="버전 기록">🕒 버전 기록</button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4" onClick={() => setOpen(false)}>
          <div className="max-h-[80vh] w-full max-w-md overflow-auto rounded-xl border border-sky-mid bg-card p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">🕒 버전 기록</h2>
              <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => setOpen(false)}>닫기</button>
            </div>
            <p className="mb-3 text-xs text-muted-foreground">자료를 고치면 1분 간격으로 최근 20개까지 자동 저장돼요. 이 기기에만 보관돼요.</p>
            {snaps.length === 0 && <p className="text-sm text-muted-foreground">아직 기록이 없어요.</p>}
            <ul className="space-y-2">
              {snaps.map((s, i) => (
                <li key={s.at + ":" + i} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                  <div>
                    <div className="text-sm font-semibold text-foreground">{i === 0 ? `${fmt(s.at)} (최신)` : fmt(s.at)}</div>
                    <div className="text-xs text-muted-foreground">{changedAreas(snaps[i + 1]?.state, s.state).join(", ") || "변경 없음"}</div>
                  </div>
                  {i > 0 && (
                    <button type="button" className="shrink-0 rounded-lg border border-sky-mid bg-sky-soft px-2.5 py-1 text-xs font-semibold text-secondary-foreground hover:bg-sky-mid" onClick={() => restore(s)}>이 시점으로 복원</button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
