import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useAccount } from './CloudSync';
import { attendanceSheets } from '@/lib/attendance-storage/sheets.functions';
import { readAttendanceState, mutateAttendanceState } from '@/lib/attendance-storage/db';
import { attendanceDays, editAttendance, emptyState, mergeAttendance, enqueue, acknowledgeBackup, requeueArchiveRestore, type AttendanceState } from '@/lib/attendance-storage/model';
import { normalizeAttendance, type Attendance } from '@/lib/attendance';

import { registerPeriod } from '@/lib/attendance-storage/period';

export type BackupStatus = '백업 완료' | '백업 중' | '백업 대기' | '백업 실패' | '구글 스프레드시트 연결 안 됨';
type Value = { state: AttendanceState; loaded: boolean; owner: string | null; status: BackupStatus; error: string; save: (date: string, classroom: string, value: Attendance) => Promise<void>; savePeriod: (recordId: string, end: string) => Promise<boolean>; backup: () => Promise<boolean>; preview: () => Promise<AttendanceState | null>; restore: (remote: AttendanceState, mode: 'merge' | 'replace', markDirty?: boolean) => Promise<void>; importLegacy: (days: Record<string, { attendance?: unknown }>, classroom: string) => Promise<void> };
const Context = createContext<Value | null>(null);
export function useAttendanceStorage() { const value = useContext(Context); if (!value) throw new Error('출결 저장소를 열지 못했어요.'); return value; }
export function AttendanceProvider({ children }: { children: ReactNode }) {
 const { user, loading } = useAccount();
 const owner = user?.id ?? null;
 const liveOwner = useRef(owner); liveOwner.current = owner;
 const [stored, setStored] = useState<{ owner: string | null; state: AttendanceState; loaded: boolean }>({ owner: null, state: emptyState(), loaded: false });
 const [status, setStatus] = useState<BackupStatus>('구글 스프레드시트 연결 안 됨');
 const [error, setError] = useState('');
 const [revision, setRevision] = useState(0);
 const blocked = useRef(false);
 const retryAt = useRef(0);
 const backoff = useRef(60);
 const running = useRef<{ owner: string; promise: Promise<boolean> } | null>(null);
 const editRevision = useRef(0);
 const sheets = useServerFn(attendanceSheets);
 const state = stored.owner === owner ? stored.state : emptyState();
 const loaded = stored.owner === owner && stored.loaded && !loading;
 const notify = (id: string, next: AttendanceState) => {
   if (liveOwner.current !== id) return;
   setStored({ owner: id, state: next, loaded: true }); setRevision(v => v + 1);
   window.dispatchEvent(new CustomEvent('attendance-updated', { detail: id }));
   if ('BroadcastChannel' in window) { const channel = new BroadcastChannel('teacher-attendance'); channel.postMessage(id); channel.close(); }
 };
 useEffect(() => {
   blocked.current = false; retryAt.current = 0; setError(''); setStatus('구글 스프레드시트 연결 안 됨');
   if (!owner) { setStored({ owner: null, state: emptyState(), loaded: !loading }); return; }
   let active = true;
   const read = () => { void readAttendanceState(owner).then(next => { if (active && liveOwner.current === owner) { setStored({ owner, state: next, loaded: true }); setStatus(next.pending.length ? '백업 대기' : next.lastBackup ? '백업 완료' : '구글 스프레드시트 연결 안 됨'); } }).catch(() => { if (active) setError('기기 출결 저장소를 열지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.'); }); };
   read();
   const channel = 'BroadcastChannel' in window ? new BroadcastChannel('teacher-attendance') : null;
   if (channel) channel.onmessage = e => { if (e.data === owner) read(); };
   const onFocus = () => read(); window.addEventListener('focus', onFocus);
   return () => { active = false; channel?.close(); window.removeEventListener('focus', onFocus); };
 }, [owner, loading]);
 const backup = (): Promise<boolean> => {
   if (!owner) return Promise.resolve(false);
   if (running.current?.owner === owner) return running.current.promise;
   const id = owner;
   const run = async () => {
     if (!navigator.onLine) { setStatus('백업 대기'); return false; }
     setStatus('백업 중'); setError('');
     try {
       const current = await readAttendanceState(id);
       const batch = current.pending.slice(0, 400);
       const students = current.students.filter(s => batch.some(p => p.table === 'students' && p.id === s.id));
       const records = current.records.filter(r => batch.some(p => p.table === 'records' && p.id === r.id));
       if (liveOwner.current !== id) return false;
       const result = await sheets({ data: { owner: id, operation: batch.length ? 'backup' : 'status', students, records } });
       if (liveOwner.current !== id) return false;
       if (!result.ok) {
         setError(result.error); setStatus(result.status === 403 || result.retryAfter === 0 && result.status === 503 ? '구글 스프레드시트 연결 안 됨' : '백업 실패');
         blocked.current = result.status < 500 && result.status !== 429 || result.retryAfter === 0;
         retryAt.current = Date.now() + (result.status === 429 ? Math.max(result.retryAfter, 60) : Math.max(result.retryAfter, backoff.current)) * 1000;
         backoff.current = Math.min(backoff.current * 2, 3600);
         return false;
       }
       const next = await mutateAttendanceState(id, latest => acknowledgeBackup(latest, batch, result.at));
       notify(id, next); setStatus(next.pending.length ? '백업 대기' : '백업 완료'); blocked.current = false; retryAt.current = 0; backoff.current = 60;
       return next.pending.length === 0;
     } catch { if (liveOwner.current === id) { setError('구글 백업을 완료하지 못했어요. 기기 저장 자료는 유지돼요.'); setStatus('백업 실패'); retryAt.current = Date.now() + backoff.current * 1000; backoff.current = Math.min(backoff.current * 2, 3600); } return false; }
   };
   const locked = async () => navigator.locks ? navigator.locks.request(`attendance-backup:${id}`, run) : run();
   const promise = locked().finally(() => { if (running.current?.promise === promise) running.current = null; }); running.current = { owner: id, promise }; return promise;
 };
 const backupRef = useRef(backup); backupRef.current = backup;
 useEffect(() => {
   if (!owner || !loaded || !state.pending.length || blocked.current) return;
   const timer = window.setTimeout(() => { void backupRef.current(); }, Math.max(5000, retryAt.current - Date.now()));
   return () => clearTimeout(timer);
 }, [owner, loaded, state.pending.length, revision, status]);
 useEffect(() => {
   const online = () => { blocked.current = false; retryAt.current = 0; void backupRef.current(); };
   window.addEventListener('online', online); return () => window.removeEventListener('online', online);
 }, []);
 const save: Value['save'] = async (date, classroom, value) => {
   if (!owner || !loaded) return;
   const id = owner;
   const ticket = ++editRevision.current;
   const now = new Date().toISOString();
   const optimistic = editAttendance(state, date, classroom, value, now, () => crypto.randomUUID());
   setStored({ owner: id, state: optimistic, loaded: true });
   const withIds = attendanceDays(optimistic, classroom)[date]?.attendance ?? value;
   try {
     const next = await mutateAttendanceState(id, current => editAttendance(current, date, classroom, withIds, now, () => crypto.randomUUID()));
     if (ticket === editRevision.current) { notify(id, next); blocked.current = false; setStatus('백업 대기'); setError(''); }
   } catch { if (liveOwner.current === id) setError('출결을 기기에 저장하지 못했어요. 입력 내용을 확인하고 다시 시도해 주세요.'); }
 };
 const savePeriod: Value['savePeriod'] = async (recordId, end) => {
   if (!owner || !loaded) return false;
   const id = owner;
   ++editRevision.current;
   try {
     const next = await mutateAttendanceState(id, current => registerPeriod(current, recordId, end, new Date().toISOString(), () => crypto.randomUUID()));
     notify(id, next);
     if (liveOwner.current !== id) return false;
     blocked.current = false; setStatus('백업 대기'); setError(''); return true;
   } catch (cause) {
     if (liveOwner.current === id) setError(cause instanceof Error ? cause.message : '기간 출결을 저장하지 못했어요. 다시 시도해 주세요.');
     return false;
   }
 };
 const preview: Value['preview'] = async () => {
   if (!owner) return null;
   const id = owner;
   try {
     const result = await sheets({ data: { owner: id, operation: 'restore', students: [], records: [] } });
     if (liveOwner.current !== id) return null;
     if (!result.ok) { setError(result.error); return null; }
     return result.state;
   } catch { setError('구글 스프레드시트에서 복원 자료를 읽지 못했어요.'); return null; }
 };
 const restore: Value['restore'] = async (remote, mode, markDirty = false) => {
   if (!owner) return;
   const id = owner;
   try {
     const next = await mutateAttendanceState(id, current => {
       let merged = mergeAttendance(current, remote, mode).state;
       if (mode === 'merge') {
         for (const record of merged.records.filter(r => r.deleted)) {
           const backup = remote.records.find(r => r.id === record.id && !r.deleted);
           if (backup && backup.updatedAt > record.updatedAt) {
             record.updatedAt = new Date(Math.max(Date.now(), new Date(backup.updatedAt).getTime() + 1)).toISOString();
             enqueue(merged, 'records', record.id, record.updatedAt);
           }
         }
       }
       if (markDirty) {
         merged = requeueArchiveRestore(merged, current, remote, new Date().toISOString());
       }
       if (mode === 'replace') {
         // Replacing local data must not silently discard queued edits or resurrect deleted cloud rows.
         const now = new Date().toISOString();
         for (const old of current.records) if (!merged.records.some(r => r.id === old.id)) { merged.records.push({ ...old, deleted: true, updatedAt: now }); enqueue(merged, 'records', old.id, now); }
       }
       return merged;
     });
     notify(id, next); setError(''); setStatus(next.pending.length ? '백업 대기' : '백업 완료'); blocked.current = false;
   } catch { setError('복원 내용을 기기에 저장하지 못했어요. 기존 자료는 유지돼요.'); }
 };
 const importLegacy: Value['importLegacy'] = async (days, classroom) => {
   if (!owner) return;
   const id = owner;
   const next = await mutateAttendanceState(id, current => {
     let next = current;
     for (const [date, day] of Object.entries(days)) {
       const value = normalizeAttendance(day.attendance as Partial<Attendance>);
       // Existing local date wins; avoids overwriting newer entries or recreating tombstones.
       if (next.records.some(r => r.date === date && r.classroom === classroom)) continue;
       next = editAttendance(next, date, classroom, value, new Date().toISOString(), () => crypto.randomUUID());
     }
     return { ...next, migrated: true };
   });
   notify(id, next); setStatus(next.pending.length ? '백업 대기' : '백업 완료');
 };
 return <Context.Provider value={{ state, loaded, owner, status, error, save, savePeriod, backup, preview, restore, importLegacy }}>{children}</Context.Provider>;
}
