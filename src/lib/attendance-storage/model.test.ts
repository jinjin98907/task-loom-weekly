import { describe, expect, it } from 'vitest';
import { attendanceDays, editAttendance, emptyState, mergeAttendance, recordValues, stateFromRows, stripAttendance, studentValues, enqueue, acknowledgeBackup, combineLegacyAttendance, requeueArchiveRestore } from './model';
import { ATTENDANCE_KINDS, attendanceEntries, emptyAttendance, setAttendanceEntries } from '../attendance';
let seq = 0; const id = () => `id-${++seq}`;
const now = '2026-12-07T13:00:00.000Z', later = '2026-12-07T14:00:00.000Z';
const make = () => editAttendance(emptyState(), '2026-12-07', '1', { ...emptyAttendance(), absent: '시험학생1\n시험학생2', absentReason: '감기\n독감', absentDocuments: [{ absenceForm: true }, { additional: true }] }, now, id);
describe('local attendance rules', () => {
 it('deduplicates restored record IDs using the latest modification time in replace mode', () => {
  const remote = make(); const record = remote.records[0]; if (!record) throw new Error('missing record');
  remote.records.push({ ...record, reason: '최신사유', updatedAt: later });
  const result = mergeAttendance(emptyState(), remote, 'replace');
  expect(result.state.records).toHaveLength(2);
  expect(result.state.records.find(r => r.id === record.id)?.reason).toBe('최신사유');
  expect(result.conflicts).toBe(1);
 });
 it('keeps an unbacked roster queued when restoring an otherwise identical JSON archive', () => {
  const current = make();
  const archive = { ...structuredClone(current), pending: [] };
  const restored = requeueArchiveRestore(mergeAttendance(current, archive, 'replace').state, current, archive, later);
  expect(restored.pending.filter(p => p.table === 'students')).toHaveLength(2);
  expect(restored.pending.filter(p => p.table === 'records')).toHaveLength(2);
 });
 it('does not acknowledge a newer edit made during backup even within the same millisecond', () => {
  const state = emptyState(); enqueue(state, 'records', 'r1', now); const batch = structuredClone(state.pending);
  enqueue(state, 'records', 'r1', now);
  expect(acknowledgeBackup(state, batch, later).pending).toHaveLength(1);
 });
 it('retains distinct legacy versions while deduplicating exact local/cloud copies', () => {
  const cloud = { '2026-12-07': { attendance: { ...emptyAttendance(), absent: '시험학생', absentReason: '감기' } } };
  const local = { '2026-12-07': { attendance: { ...emptyAttendance(), absent: '시험학생', absentReason: '치료' } } };
  expect(combineLegacyAttendance(cloud, cloud).days['2026-12-07']?.attendance.absent).toBe('시험학생');
  expect(combineLegacyAttendance(cloud, local).conflicts).toBe(1);
  expect(combineLegacyAttendance(cloud, local).days['2026-12-07']?.attendance.absentReason).toBe('감기\n치료');
 });
 it('keeps one record per ID after repeated edits and deduplicates pending changes', () => {
  const state = make(); const value = attendanceDays(state)['2026-12-07']?.attendance;
  if (!value) throw new Error('missing attendance');
  const changed = editAttendance(state, '2026-12-07', '1', { ...value, absentReason: '치료\n독감' }, later, id);
  expect(changed.records).toHaveLength(2);
  expect(changed.records.find(r => r.name === '시험학생1')?.id).toBe(state.records[0]?.id);
  expect(new Set(changed.pending.map(p => `${p.table}:${p.id}`)).size).toBe(changed.pending.length);
 });
 it('deleting one student marks only that record deleted and preserves the other documents', () => {
  const state = make(), value = attendanceDays(state)['2026-12-07']?.attendance;
  if (!value) throw new Error('missing attendance');
  const nextValue = setAttendanceEntries(value, ATTENDANCE_KINDS[0], attendanceEntries(value, ATTENDANCE_KINDS[0]).slice(1));
  const next = editAttendance(state, '2026-12-07', '1', nextValue, later, id);
  expect(next.records.find(r => r.name === '시험학생1')?.deleted).toBe(true);
  expect(next.records.find(r => r.name === '시험학생2')?.documents).toEqual({ additional: true });
  expect(next.records.find(r => r.name === '시험학생2')?.deleted).toBe(false);
 });
 it('keeps the stable student ID when a name is corrected and queues roster update', () => {
  const state = make(), value = attendanceDays(state)['2026-12-07']?.attendance;
  if (!value) throw new Error('missing attendance');
  const next = editAttendance(state, '2026-12-07', '1', { ...value, absent: '이름수정\n시험학생2' }, later, id);
  const corrected = next.students.find(s => s.name === '이름수정');
  expect(corrected?.id).toBe(state.students[0]?.id);
  expect(next.students).toHaveLength(2);
  expect(next.pending).toContainEqual(expect.objectContaining({ table: 'students', id: corrected?.id, updatedAt: later }));
 });
 it('round trips names reasons all document flags and tombstones through Sheets rows', () => {
  const state = make();
  const decoded = stateFromRows(state.students.map(studentValues), state.records.map(recordValues));
  expect(decoded.students).toEqual(state.students); expect(decoded.records).toEqual(state.records);
 });
 it('merges by ID and latest modification without reviving a local deletion', () => {
  const local = make(), remote = structuredClone(local);
  if (!local.records[0] || !remote.records[0]) throw new Error('missing row');
  local.records[0].deleted = true; remote.records[0].updatedAt = later;
  const merged = mergeAttendance(local, remote, 'merge');
  expect(merged.conflicts).toBe(1); expect(merged.state.records).toHaveLength(2); expect(merged.state.records[0]?.deleted).toBe(true);
  expect(mergeAttendance(local, remote, 'replace').conflicts).toBe(1);
 });
 it('never includes attendance in general cloud payload while preserving lesson data', () => {
  expect(stripAttendance({ '2026-12-07': { attendance: { absent: '개인정보' }, todos: [1], details: ['수업 메모'] } })).toEqual({ '2026-12-07': { todos: [1], details: ['수업 메모'] } });
 });
 it('separates class displays without discarding backed-up records', () => {
  const state = make();
  expect(attendanceDays(state, '2')).toEqual({}); expect(attendanceDays(state, '1')['2026-12-07']?.attendance.absent).toBe('시험학생1\n시험학생2');
 });
});
