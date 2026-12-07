import { openDB, type DBSchema } from 'idb';
import { emptyState, type AttendanceState } from './model';
interface AttendanceDatabase extends DBSchema { accounts: { key: string; value: AttendanceState } }
export async function attendanceDatabase() {
  return openDB<AttendanceDatabase>('teacher-attendance-v1', 1, { upgrade(db) { db.createObjectStore('accounts'); } });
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
