import { describe, expect, it } from 'vitest';
import { ATTENDANCE_KINDS, attendanceEntries, emptyAttendance, setAttendanceEntries } from '../attendance';
import { attendanceDays, editAttendance, emptyState, recordValues, stateFromRows, studentValues } from './model';
import { periodDates, recordPeriod, registerPeriod } from './period';
let seq = 0;
const id = () => `period-test-${++seq}`;
const now = '2026-12-21T09:00:00.000Z', later = '2026-12-21T10:00:00.000Z';
function seed(kind: 'trip' | 'absent' = 'trip') {
  return editAttendance(emptyState(), '2026-12-21', '1', { ...emptyAttendance(), [kind]: '기간학생', [`${kind}Reason`]: '여행', [`${kind}Documents`]: [{ application: false, report: false }] }, now, id);
}
function fixture(kind: 'trip' | 'absent' = 'trip') {
  const state = seed(kind), source = state.records[0];
  if (!source) throw new Error('missing source');
  return registerPeriod(state, source.id, '2026-12-28', now, id);
}
describe('linked attendance periods', () => {
  it('registers every weekday across a weekend and year boundary', () => {
    expect(periodDates('2026-12-25', '2027-01-04')).toEqual(['2026-12-25', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-04']);
    expect(fixture().records.map(r => r.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28']);
  });
  it('rejects invalid and backwards periods without modifying existing state', () => {
    const state = seed();
    expect(() => registerPeriod(state, state.records[0]!.id, '2026-02-30', now, id)).toThrow();
    expect(() => registerPeriod(state, state.records[0]!.id, '2026-12-20', now, id)).toThrow();
    expect(state.records).toHaveLength(1);
  });
  it('keeps unrelated records and does not duplicate an existing linked period', () => {
    let state = fixture();
    state = editAttendance(state, '2026-12-22', '2', { ...emptyAttendance(), trip: '기간학생', tripReason: '다른반' }, now, id);
    state = registerPeriod(state, state.records[0]!.id, '2026-12-28', later, id);
    expect(state.records).toHaveLength(7);
    expect(state.records.find(r => r.classroom === '2')?.reason).toBe('다른반');
    expect(state.pending.filter(p => p.table === 'records')).toHaveLength(7);
  });
  it.each(['application', 'report', 'absenceForm', 'additional'] as const)('synchronizes %s check and uncheck from any day without changing names or reasons', key => {
    const kind = key === 'absenceForm' || key === 'additional' ? ATTENDANCE_KINDS[0] : ATTENDANCE_KINDS[2];
    let state = fixture(kind.n);
    const date = '2026-12-24';
    const change = (checked: boolean) => {
      const value = attendanceDays(state, '1')[date]!.attendance;
      const entries = attendanceEntries(value, kind);
      const entry = entries[0]!;
      entries[0] = { ...entry, documents: { ...entry.documents, [key]: checked } };
      state = editAttendance(state, date, '1', setAttendanceEntries(value, kind, entries), later, id);
    };
    change(true);
    expect(state.records.every(r => r.documents[key] === true)).toBe(true);
    change(false);
    expect(state.records.every(r => r.documents[key] === false)).toBe(true);
    expect(state.records.every(r => r.name === '기간학생' && r.reason === '여행')).toBe(true);
  });
  it('does not share documents with another period of the same student or deleted records', () => {
    let state = fixture();
    state = editAttendance(state, '2027-01-04', '1', { ...emptyAttendance(), trip: '기간학생' }, now, id);
    state = registerPeriod(state, state.records.at(-1)!.id, '2027-01-05', now, id);
    state.records.find(r => r.date === '2026-12-22')!.deleted = true;
    const value = attendanceDays(state, '1')['2026-12-24']!.attendance;
    state = editAttendance(state, '2026-12-24', '1', { ...value, tripDocuments: [{ application: true }] }, later, id);
    expect(state.records.filter(r => r.date.startsWith('2027')).every(r => !r.documents.application)).toBe(true);
    expect(state.records.find(r => r.deleted)?.documents.application).toBe(false);
  });
  it('shortens only linked records after explicit period registration', () => {
    const state = fixture();
    const result = registerPeriod(state, state.records[0]!.id, '2026-12-23', later, id);
    expect(result.records.filter(r => !r.deleted)).toHaveLength(3);
    expect(result.records.filter(r => r.deleted)).toHaveLength(3);
  });
  it('preserves period linkage and existing memo through Sheets and JSON restore', () => {
    const state = seed(); state.records[0]!.memo = '기존 비고';
    const linked = registerPeriod(state, state.records[0]!.id, '2026-12-23', now, id);
    const restored = stateFromRows(linked.students.map(studentValues), linked.records.map(recordValues));
    expect(restored.records.map(recordPeriod)).toEqual(linked.records.map(recordPeriod));
    expect(restored.records[0]?.memo.startsWith('기존 비고')).toBe(true);
    expect(JSON.parse(JSON.stringify(linked)).records.map(recordPeriod)).toEqual(linked.records.map(recordPeriod));
    const value = attendanceDays(restored, '1')['2026-12-22']!.attendance;
    const checked = editAttendance(restored, '2026-12-22', '1', { ...value, tripDocuments: [{ report: true }] }, later, id);
    expect(checked.records.every(r => r.documents.report)).toBe(true);
  });
});
