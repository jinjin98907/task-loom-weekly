import { ATTENDANCE_KINDS, attendanceEntries, setAttendanceEntries, emptyAttendance, normalizeAttendance, type Attendance, type StudentDocuments } from '../attendance';

import { samePeriod } from './period';

export const SPREADSHEET_ID = '1sPDQgO7irHOiJHxgf07wdG1qzaW5afXWMtJ-_ZA6BPM';
export const STUDENT_HEADERS = ['학생 고유 ID', '학년도', '학년', '반', '학생 번호', '학생 이름', '최종 수정 일시'];
export const RECORD_HEADERS = ['출결 기록 고유 ID', '학년도', '학기', '학년', '반', '날짜', '학생 고유 ID', '학생 번호', '학생 이름', '출결 유형', '출결 구분', '출결 사유', '비고', '최초 등록 일시', '최종 수정 일시', '삭제 여부', '서류 제출 정보', '결석계', '추가서류', '신청서', '보고서'];
export type Student = { id: string; year: string; grade: string; classroom: string; number: string; name: string; updatedAt: string };
export type RecordEntry = { id: string; year: string; semester: string; grade: string; classroom: string; date: string; studentId: string; number: string; name: string; kind: string; category: string; reason: string; memo: string; createdAt: string; updatedAt: string; deleted: boolean; documents: StudentDocuments };
export type Pending = { table: 'students' | 'records'; id: string; updatedAt: string; version?: number };
export type AttendanceState = { students: Student[]; records: RecordEntry[]; pending: Pending[]; lastBackup: string | null; migrated: boolean };
export const emptyState = (): AttendanceState => ({ students: [], records: [], pending: [], lastBackup: null, migrated: false });
export function stripAttendance(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([key, day]) => {
    if (!day || typeof day !== 'object' || Array.isArray(day)) return [key, day];
    const { attendance: _attendance, ...rest } = day as Record<string, unknown>;
    return [key, rest];
  }));
}
export function enqueue(state: AttendanceState, table: Pending['table'], id: string, updatedAt: string) {
  const previous = state.pending.find(p => p.table === table && p.id === id);
  state.pending = [...state.pending.filter(p => !(p.table === table && p.id === id)), { table, id, updatedAt, version: (previous?.version ?? 0) + 1 }];
}
export function acknowledgeBackup(state: AttendanceState, batch: Pending[], at: string): AttendanceState {
  return { ...state, pending: state.pending.filter(p => !batch.some(b => b.table === p.table && b.id === p.id && b.updatedAt === p.updatedAt && b.version === p.version)), lastBackup: at };
}
export function attendanceDays(state: AttendanceState, classroom?: string): Record<string, { attendance: Attendance }> {
  const out: Record<string, { attendance: Attendance }> = {};
  for (const record of state.records) {
    if (record.deleted || (classroom && record.classroom !== classroom)) continue;
    const kind = ATTENDANCE_KINDS.find(k => k.n === record.kind);
    if (!kind) continue;
    const day = out[record.date] ?? { attendance: emptyAttendance() };
    const entries = attendanceEntries(day.attendance, kind).filter(e => e.name || e.reason);
    entries.push({ id: record.id, name: record.name, reason: record.reason, documents: record.documents });
    day.attendance = setAttendanceEntries(day.attendance, kind, entries);
    out[record.date] = day;
  }
  return out;
}
export function editAttendance(state: AttendanceState, date: string, classroom: string, value: Attendance, now: string, makeId: () => string): AttendanceState {
  const next = structuredClone(state);
  const seen = new Set<string>();
  const year = String(Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 3 ? 1 : 0));
  for (const kind of ATTENDANCE_KINDS) {
    const old = next.records.filter(r => r.date === date && r.classroom === classroom && r.kind === kind.n && !r.deleted);
    for (const [index, entry] of attendanceEntries(value, kind).filter(e => e.name || e.reason).entries()) {
      const existing = entry.id ? old.find(r => r.id === entry.id) : old.find(r => r.name === entry.name && !seen.has(r.id)) ?? old[index];
      let student = next.students.find(s => s.id === existing?.studentId) ?? next.students.find(s => s.year === year && s.classroom === classroom && s.name === entry.name);
      if (student && student.name !== entry.name) {
        student.name = entry.name; student.updatedAt = now; enqueue(next, 'students', student.id, now);
      }
      if (!student) {
        student = { id: makeId(), year, grade: '', classroom, number: '', name: entry.name, updatedAt: now };
        next.students.push(student); enqueue(next, 'students', student.id, now);
      }
      const record: RecordEntry = { id: existing?.id ?? entry.id ?? makeId(), year, semester: date.slice(5, 10) >= '08-25' || date.slice(5, 10) < '03-01' ? '2' : '1', grade: existing?.grade ?? '', classroom, date, studentId: student.id, number: existing?.number ?? '', name: entry.name, kind: kind.n, category: existing?.category ?? '', reason: entry.reason, memo: existing?.memo ?? '', createdAt: existing?.createdAt ?? now, updatedAt: existing?.updatedAt ?? now, deleted: false, documents: entry.documents ?? {} };
      // Propagate only changed checkboxes, not stale unrelated document values.
      if (existing) {
        const keys = (['absenceForm', 'additional', 'application', 'report'] as const).filter(key => (existing.documents[key] === true) !== (record.documents[key] === true));
        for (const linked of next.records) if (!linked.deleted && linked.id !== record.id && samePeriod(existing, linked) && keys.length) {
          for (const key of keys) linked.documents[key] = record.documents[key] === true;
          linked.updatedAt = now; enqueue(next, 'records', linked.id, now);
        }
      }
      seen.add(record.id);
      if (!existing || JSON.stringify({ ...existing, updatedAt: '' }) !== JSON.stringify({ ...record, updatedAt: '' })) {
        record.updatedAt = now;
        const position = next.records.findIndex(r => r.id === record.id);
        if (position < 0) next.records.push(record); else next.records[position] = record;
        enqueue(next, 'records', record.id, now);
      }
    }
  }
  for (const record of next.records) {
    if (record.date === date && record.classroom === classroom && !record.deleted && !seen.has(record.id)) {
      record.deleted = true; record.updatedAt = now; enqueue(next, 'records', record.id, now);
    }
  }
  return next;
}
export function mergeAttendance(local: AttendanceState, remote: AttendanceState, mode: 'merge' | 'replace'): { state: AttendanceState; conflicts: number } {
  local = structuredClone(local);
  remote = structuredClone(remote);
  let conflicts = 0;
  const latestById = <T extends { id: string; updatedAt: string }>(rows: T[]): T[] => {
    const map = new Map<string, T>();
    for (const row of rows) {
      const old = map.get(row.id);
      if (old && JSON.stringify(old) !== JSON.stringify(row)) conflicts++;
      if (!old || row.updatedAt > old.updatedAt) map.set(row.id, row);
    }
    return [...map.values()];
  };
  remote.records = latestById(remote.records); remote.students = latestById(remote.students);
  local.records = latestById(local.records); local.students = latestById(local.students);
  const merge = <T extends { id: string; updatedAt: string }>(a: T[], b: T[]): T[] => {
    const map = new Map(a.map(r => [r.id, r]));
    for (const r of b) {
      const old = map.get(r.id);
      if (old && JSON.stringify(old) !== JSON.stringify(r)) conflicts++;
      if (!old || r.updatedAt > old.updatedAt) map.set(r.id, r);
    }
    return [...map.values()];
  };
  if (mode === 'replace') return { state: { ...structuredClone(remote), pending: [], migrated: true }, conflicts: conflicts + local.records.filter(r => r.deleted && remote.records.some(b => b.id === r.id && !b.deleted)).length };
  const students = merge(local.students, remote.students), records = merge(local.records, remote.records);
  // A local deletion never silently comes back, even if the remote edit is newer.
  for (const old of local.records.filter(r => r.deleted)) {
    const revived = records.find(r => r.id === old.id && !r.deleted);
    if (revived) Object.assign(revived, old);
  }
  const state = { ...local, students, records, migrated: true };
  for (const r of records) if (!remote.records.some(b => JSON.stringify(b) === JSON.stringify(r))) enqueue(state, 'records', r.id, r.updatedAt);
  for (const s of students) if (!remote.students.some(b => JSON.stringify(b) === JSON.stringify(s))) enqueue(state, 'students', s.id, s.updatedAt);
  return { state, conflicts };
}
export const studentValues = (s: Student): string[] => [s.id, s.year, s.grade, s.classroom, s.number, s.name, s.updatedAt];
export const recordValues = (r: RecordEntry): string[] => [r.id, r.year, r.semester, r.grade, r.classroom, r.date, r.studentId, r.number, r.name, ATTENDANCE_KINDS.find(k => k.n === r.kind)?.label ?? r.kind, r.category, r.reason, r.memo, r.createdAt, r.updatedAt, String(r.deleted), JSON.stringify(r.documents), ...['absenceForm', 'additional', 'application', 'report'].map(k => r.documents[k as keyof StudentDocuments] === true ? '제출' : '')];
export function stateFromRows(students: string[][], records: string[][]): AttendanceState {
  const state = emptyState();
  state.students = students.filter(r => r[0]).map(r => ({ id: r[0] ?? '', year: r[1] ?? '', grade: r[2] ?? '', classroom: r[3] ?? '', number: r[4] ?? '', name: r[5] ?? '', updatedAt: r[6] ?? '' }));
  state.records = records.filter(r => r[0]).map(r => {
    let documents: StudentDocuments = {}; try { documents = JSON.parse(r[16] || '{}') as StudentDocuments; } catch { /* retain other columns */ }
    for (const [index, key] of (['absenceForm', 'additional', 'application', 'report'] as const).entries()) {
      if (r[17 + index] === '제출') documents[key] = true;
      else if (documents[key] === true) documents[key] = false;
    }
    return { id: r[0] ?? '', year: r[1] ?? '', semester: r[2] ?? '', grade: r[3] ?? '', classroom: r[4] ?? '', date: r[5] ?? '', studentId: r[6] ?? '', number: r[7] ?? '', name: r[8] ?? '', kind: ATTENDANCE_KINDS.find(k => k.label === r[9] || r[9] === '교외 체험학습' && k.n === 'trip')?.n ?? r[9] ?? '', category: r[10] ?? '', reason: r[11] ?? '', memo: r[12] ?? '', createdAt: r[13] ?? '', updatedAt: r[14] ?? '', deleted: r[15]?.toLowerCase() === 'true', documents };
  });
  state.migrated = true;
  state.lastBackup = [...state.records, ...state.students].map(r => r.updatedAt).sort().at(-1) ?? null;
  return state;
}

/** Preserve both sources; exact legacy entries are deduplicated, differing versions require confirmation. */
export function combineLegacyAttendance(cloud: Record<string, { attendance?: unknown }>, local: Record<string, { attendance?: unknown }>) {
  const days: Record<string, { attendance: Attendance }> = {};
  let conflicts = 0;
  for (const date of new Set([...Object.keys(cloud), ...Object.keys(local)])) {
    let value = emptyAttendance();
    for (const kind of ATTENDANCE_KINDS) {
      const read = (source: typeof cloud) => attendanceEntries(normalizeAttendance(source[date]?.attendance as Partial<Attendance>), kind).filter(e => e.name || e.reason);
      const entries = read(cloud);
      for (const entry of read(local)) {
        const same = entries.some(e => e.name === entry.name && e.reason === entry.reason && JSON.stringify(e.documents ?? {}) === JSON.stringify(entry.documents ?? {}));
        if (same) continue;
        if (entries.some(e => e.name === entry.name)) conflicts++;
        entries.push(entry);
      }
      value = setAttendanceEntries(value, kind, entries);
    }
    if (ATTENDANCE_KINDS.some(k => value[k.n] || value[k.r])) days[date] = { attendance: value };
  }
  return { days, conflicts };
}

export function requeueArchiveRestore(merged: AttendanceState, current: AttendanceState, archive: AttendanceState, now: string): AttendanceState {
  const state = structuredClone(merged);
  const wasPending = (table: Pending['table'], id: string) => [...current.pending, ...archive.pending].some(p => p.table === table && p.id === id);
  for (const record of state.records) {
    const old = current.records.find(r => r.id === record.id);
    if (old && !wasPending('records', record.id) && JSON.stringify({ ...old, updatedAt: '' }) === JSON.stringify({ ...record, updatedAt: '' })) record.updatedAt = old.updatedAt;
    else { record.updatedAt = now; enqueue(state, 'records', record.id, now); }
  }
  for (const student of state.students) {
    const old = current.students.find(s => s.id === student.id);
    if (old && !wasPending('students', student.id) && JSON.stringify({ ...old, updatedAt: '' }) === JSON.stringify({ ...student, updatedAt: '' })) student.updatedAt = old.updatedAt;
    else { student.updatedAt = now; enqueue(state, 'students', student.id, now); }
  }
  return state;
}
