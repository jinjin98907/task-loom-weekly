import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { readAttendanceState, mutateAttendanceState, attendanceDatabase, readAttendanceHistory, writeAttendanceHistory } from './db';
import { editAttendance } from './model';
import { emptyAttendance } from '../attendance';
describe('IndexedDB persistence', () => {
 it('keeps attendance-containing history in owner-isolated IndexedDB across reopen', async () => {
  const snapshots = [{ at: 1000, state: { attendance: '기록' } }];
  await writeAttendanceHistory('history-owner', snapshots);
  (await attendanceDatabase()).close();
  expect(await readAttendanceHistory('history-owner')).toEqual(snapshots);
  expect(await readAttendanceHistory('other-history-owner')).toBeUndefined();
 });
 it('persists attendance plus outbox across database close and reopen', async () => {
  let seq = 0;
  await mutateAttendanceState('owner-a', state => editAttendance(state, '2026-12-07', '1', { ...emptyAttendance(), absent: '오프라인학생', absentReason: '감기' }, '2026-12-07T13:00:00Z', () => `db-${++seq}`));
  const db = await attendanceDatabase(); db.close();
  const reopened = await readAttendanceState('owner-a');
  expect(reopened.records[0]?.name).toBe('오프라인학생'); expect(reopened.pending).toHaveLength(2);
 });
 it('never shares one account records with another account', async () => {
  expect((await readAttendanceState('owner-b')).records).toEqual([]);
  expect((await readAttendanceState('owner-a')).records).toHaveLength(1);
 });
 it('serializes concurrent mutations without losing queued changes', async () => {
  await Promise.all([1, 2, 3].map(n => mutateAttendanceState('concurrent', s => ({ ...s, pending: [...s.pending, { id: String(n), table: 'records', updatedAt: '2026-12-07T13:00:00Z' }] }))));
  expect((await readAttendanceState('concurrent')).pending).toHaveLength(3);
 });
});
