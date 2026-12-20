import { attendanceRangeError } from '../attendance-range';
import type { AttendanceState, RecordEntry } from './model';

export type AttendancePeriod = { id: string; start: string; end: string };
const marker = '\n[task-loom-period]';
export function recordPeriod(record: Pick<RecordEntry, 'memo'>): AttendancePeriod | null {
  const index = record.memo.lastIndexOf(marker);
  if (index < 0) return null;
  try {
    const value = JSON.parse(record.memo.slice(index + marker.length)) as Partial<AttendancePeriod>;
    if (typeof value.id === 'string' && value.id && typeof value.start === 'string' && typeof value.end === 'string' && !attendanceRangeError(value.start, value.end)) return value as AttendancePeriod;
  } catch { /* Ordinary memo text is not period metadata. */ }
  return null;
}
export function periodMemo(memo: string, period: AttendancePeriod): string {
  const old = recordPeriod({ memo });
  return `${old ? memo.slice(0, memo.lastIndexOf(marker)) : memo}${marker}${JSON.stringify(period)}`;
}
export function periodDates(start: string, end: string): string[] {
  const error = attendanceRangeError(start, end);
  if (error) throw new Error(error);
  const current = new Date(`${start}T12:00:00Z`), last = new Date(`${end}T12:00:00Z`);
  const dates: string[] = [];
  for (; current <= last; current.setUTCDate(current.getUTCDate() + 1)) {
    if (current.getUTCDay() !== 0 && current.getUTCDay() !== 6) dates.push(current.toISOString().slice(0, 10));
  }
  return dates;
}
export function samePeriod(a: RecordEntry, b: RecordEntry): boolean {
  const period = recordPeriod(a);
  return !!period && period.id === recordPeriod(b)?.id && a.classroom === b.classroom && a.studentId === b.studentId && a.kind === b.kind;
}
/** One IDB transaction; unrelated records, even with the same name, are never replaced. */
export function registerPeriod(state: AttendanceState, recordId: string, end: string, now: string, makeId: () => string): AttendanceState {
  const next = structuredClone(state);
  const source = next.records.find(r => r.id === recordId && !r.deleted);
  if (!source || !source.name.trim()) throw new Error('학생 이름을 먼저 입력해 주세요.');
  const previous = recordPeriod(source);
  const start = previous?.start ?? source.date;
  const dates = periodDates(start, end);
  if (!dates.includes(source.date)) throw new Error('종료일은 현재 출결 날짜 이후로 선택해 주세요.');
  const period: AttendancePeriod = { id: previous?.id ?? makeId(), start, end };
  const linked = previous ? next.records.filter(r => samePeriod(source, r)) : [source];
  for (const date of dates) {
    let record = linked.find(r => r.date === date);
    if (!record) {
      record = { ...source, id: makeId(), date, year: String(Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 3 ? 1 : 0)), semester: date.slice(5, 10) >= '08-25' || date.slice(5, 10) < '03-01' ? '2' : '1', createdAt: now };
      next.records.push(record);
    }
    record.deleted = false;
    record.documents = { ...source.documents };
    record.memo = periodMemo(record.memo, period);
    record.updatedAt = now;
    queue(next, record, now);
  }
  for (const record of linked) if (!record.deleted && !dates.includes(record.date)) {
    record.deleted = true; record.updatedAt = now; queue(next, record, now);
  }
  return next;
}
function queue(state: AttendanceState, record: RecordEntry, now: string) {
  const old = state.pending.find(p => p.table === 'records' && p.id === record.id);
  state.pending = [...state.pending.filter(p => !(p.table === 'records' && p.id === record.id)), { table: 'records', id: record.id, updatedAt: now, version: (old?.version ?? 0) + 1 }];
}
