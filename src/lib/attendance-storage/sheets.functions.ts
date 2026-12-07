import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { SPREADSHEET_ID, STUDENT_HEADERS, RECORD_HEADERS, studentValues, recordValues, stateFromRows, type Student, type RecordEntry } from './model';

const studentSchema = z.object({ id: z.string().min(1), year: z.string(), grade: z.string(), classroom: z.string(), number: z.string(), name: z.string(), updatedAt: z.string() });
const recordSchema = z.object({ id: z.string().min(1), year: z.string(), semester: z.string(), grade: z.string(), classroom: z.string(), date: z.string(), studentId: z.string(), number: z.string(), name: z.string(), kind: z.string(), category: z.string(), reason: z.string(), memo: z.string(), createdAt: z.string(), updatedAt: z.string(), deleted: z.boolean(), documents: z.object({ absenceForm: z.boolean().optional(), additional: z.boolean().optional(), application: z.boolean().optional(), report: z.boolean().optional() }) });
export const attendancePayloadSchema = z.object({ owner: z.string(), operation: z.enum(['backup', 'restore', 'status']), students: z.array(studentSchema).max(500).default([]), records: z.array(recordSchema).max(500).default([]) });
type SheetValues = { valueRanges?: { values?: string[][] }[] };
type BackupResult = { ok: true; state: ReturnType<typeof stateFromRows> | null; at: string } | { ok: false; status: number; retryAfter: number; error: string };
export const attendanceSheets = createServerFn({ method: 'POST' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => attendancePayloadSchema.parse(input))
 .handler(async ({ data, context }): Promise<BackupResult> => {
  // Only a verified account explicitly named by the file owner can use workspace credentials.
  const token = getRequest().headers.get('authorization')?.replace(/^Bearer /, '');
  const { data: account, error } = await context.supabase.auth.getUser(token);
  if (error || !account.user || account.user.id !== data.owner || account.user.id !== context.userId || account.user.email?.toLowerCase() !== 'subet.jin@gmail.com' || !account.user.email_confirmed_at) {
    return { ok: false, status: 403, retryAfter: 0, error: '이 출결 파일은 지정된 인증 완료 계정만 사용할 수 있어요.' };
  }
  const key = process.env['GOOGLE_SHEETS_API_KEY'];
  const lovableKey = process.env['LOVABLE_API_KEY'];
  if (!key || !lovableKey) return { ok: false, status: 503, retryAfter: 0, error: '구글 스프레드시트 연결 안 됨' };
  const headers = { Authorization: `Bearer ${lovableKey}`, 'X-Connection-Api-Key': key, 'Content-Type': 'application/json' };
  const base = `https://connector-gateway.lovable.dev/google_sheets/v4/spreadsheets/${SPREADSHEET_ID}`;
  async function call(path: string, body?: unknown) {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!response.ok) {
      // Never log provider bodies: they can echo student data or request contents.
      const retryAfter = Number(response.headers.get('Retry-After')) || (response.status >= 500 ? 60 : 0);
      await response.text();
      throw { status: response.status, retryAfter };
    }
    return response.json();
  }
  try {
    const qs = new URLSearchParams();
    for (const range of ["'출결_학생명단'!A:G", "'출결_기록'!A:U"]) qs.append('ranges', range);
    const result = await call(`/values:batchGet?${qs}`) as SheetValues;
    const students = result.valueRanges?.[0]?.values ?? [], records = result.valueRanges?.[1]?.values ?? [];
    if (JSON.stringify(students[0]) !== JSON.stringify(STUDENT_HEADERS) || JSON.stringify(records[0]) !== JSON.stringify(RECORD_HEADERS)) {
      return { ok: false, status: 409, retryAfter: 0, error: '출결 시트의 제목 구조가 달라요. 다른 자료를 보호하기 위해 백업을 중단했어요.' };
    }
    if (data.operation !== 'backup') return { ok: true, state: data.operation === 'restore' ? stateFromRows(students.slice(1), records.slice(1)) : null, at: new Date().toISOString() };
    const changes: { range: string; values: string[][] }[] = [];
    const upsert = (rows: string[][], entries: (Student | RecordEntry)[], name: string, end: string, values: (entry: never) => string[]) => {
      const ids = new Map<string, number>();
      rows.forEach((r, index) => { if (r[0]) { if (ids.has(r[0])) throw { status: 409, retryAfter: 0 }; ids.set(r[0], index + 1); } });
      let last = rows.length + 1;
      for (const entry of entries) {
        const existingRow = ids.get(entry.id);
        const oldRow = existingRow ? rows[existingRow - 1] : undefined;
        const remoteTime = name === '출결_기록' ? oldRow?.[14] : oldRow?.[6];
        if (remoteTime && remoteTime > entry.updatedAt && JSON.stringify(oldRow) !== JSON.stringify(values(entry as never))) throw { status: 409, retryAfter: 0 };
        const row = ids.get(entry.id) ?? last++;
        ids.set(entry.id, row);
        changes.push({ range: `'${name}'!A${row}:${end}${row}`, values: [values(entry as never)] });
      }
    };
    upsert(students, data.students as Student[], '출결_학생명단', 'G', studentValues);
    upsert(records, data.records as RecordEntry[], '출결_기록', 'U', recordValues);
    if (changes.length) await call('/values:batchUpdate', { valueInputOption: 'RAW', data: changes });
    return { ok: true, state: null, at: new Date().toISOString() };
  } catch (failure) {
    const value = failure as { status?: number; retryAfter?: number };
    const status = value.status ?? 503;
    return { ok: false, status, retryAfter: value.retryAfter ?? 60, error: `구글 백업 실패 (${status}). 기기에 저장된 자료는 유지돼요.` };
  }
 });
