import { openDB, type DBSchema } from 'idb';
import { emptyState, type AttendanceState } from './model';
import type { Snapshot } from '../history';
interface AttendanceDatabase extends DBSchema { accounts: { key: string; value: AttendanceState }; histories: { key: string; value: Snapshot[] } }
export async function attendanceDatabase() {
  return openDB<AttendanceDatabase>('teacher-attendance-v1', 2, { upgrade(db) { if (!db.objectStoreNames.contains('accounts')) db.createObjectStore('accounts'); if (!db.objectStoreNames.contains('histories')) db.createObjectStore('histories'); }, blocking(_current, _next, event) { const database = event.target as IDBDatabase | null; database?.close(); } });
}
export async function readAttendanceState(owner: string): Promise<AttendanceState> {
  const db = await attendanceDatabase();
  return await db.get('accounts', owner) ?? emptyState();
}
export async function mutateAttendanceState(owner: string, edit: (state: AttendanceState) => AttendanceState): Promise<AttendanceState> {
  const db = await attendanceDatabase();
  const tx = db.transaction('accounts', 'readwrite');
  const state = edit(await tx.store.get(owner) ?? emptyState());
  await tx.store.put(state, owner); await tx.done;
  return state;
}
export async function readAttendanceHistory(owner: string): Promise<Snapshot[] | undefined> {
  return (await attendanceDatabase()).get('histories', owner);
}
export async function writeAttendanceHistory(owner: string, snapshots: Snapshot[]) {
  await (await attendanceDatabase()).put('histories', snapshots, owner);
}
