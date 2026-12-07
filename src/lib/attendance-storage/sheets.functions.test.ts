import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
 const chain = { middleware: () => chain, inputValidator: (validate: (input: unknown) => unknown) => { chain.validate = validate; return chain; }, validate: (input: unknown): unknown => input, handler: (handler: (arg: unknown) => unknown) => (arg: { data: unknown; context: unknown }) => handler({ ...arg, data: chain.validate(arg.data) }) }; return chain;
} }));
vi.mock('@tanstack/react-start/server', () => ({ getRequest: () => new Request('https://example.com', { headers: { authorization: 'Bearer test-token' } }) }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
import { attendanceSheets } from './sheets.functions';
import { STUDENT_HEADERS, RECORD_HEADERS, emptyState, editAttendance, recordValues } from './model';
import { emptyAttendance } from '../attendance';
const getUser = vi.fn(), fetchMock = vi.fn(), rpc = vi.fn();
const context = { userId: 'owner', supabase: { auth: { getUser }, rpc } };
const call = attendanceSheets as unknown as (input: { data: unknown; context: typeof context }) => Promise<{ ok: boolean; status?: number; retryAfter?: number }>;
beforeEach(() => {
 vi.clearAllMocks(); vi.stubGlobal('fetch', fetchMock); vi.stubEnv('GOOGLE_SHEETS_API_KEY', 'test-connection'); vi.stubEnv('LOVABLE_API_KEY', 'test-gateway');
 getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'subet.jin@gmail.com', email_confirmed_at: '2026-12-07' } }, error: null });
 rpc.mockResolvedValue({ data: true, error: null });
});
describe('approved Sheets access and changed-row backup', () => {
 it('expands only the target backup tab when new records exceed its initial capacity', async () => {
  let seq = 0; const state = editAttendance(emptyState(), '2026-12-07', '1', { ...emptyAttendance(), absent: '검증학생' }, '2026-12-07T13:00:00Z', () => `new-${++seq}`);
  const record = state.records[0]; if (!record) throw new Error('missing record');
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ valueRanges: [{ values: [STUDENT_HEADERS] }, { values: [RECORD_HEADERS, ...Array.from({ length: 999 }, (_, i) => [`old-${i}`])] }] })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ sheets: [{ properties: { sheetId: 1, title: '출결_학생명단', gridProperties: { rowCount: 1000 } } }, { properties: { sheetId: 2, title: '출결_기록', gridProperties: { rowCount: 1000 } } }] })))
    .mockResolvedValueOnce(new Response('{}')).mockResolvedValueOnce(new Response('{}'));
  expect((await call({ context, data: { owner: 'owner', operation: 'backup', records: [record] } })).ok).toBe(true);
  expect(JSON.parse(fetchMock.mock.calls[2]?.[1]?.body ?? '{}')).toEqual({ requests: [{ appendDimension: { sheetId: 2, dimension: 'ROWS', length: 1000 } }] });
 });
 it('rejects another signed-in user before touching Sheets', async () => {
  getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'other@example.com', email_confirmed_at: '2026-12-07' } }, error: null });
  const result = await call({ context, data: { owner: 'owner', operation: 'restore' } });
  expect(result.status).toBe(403); expect(fetchMock).not.toHaveBeenCalled();
 });
 it('rejects a caller-supplied different owner', async () => {
  const result = await call({ context, data: { owner: 'other', operation: 'restore' } });
  expect(result.status).toBe(403); expect(fetchMock).not.toHaveBeenCalled();
 });
 it('updates the existing row by record ID instead of appending duplicates', async () => {
  let seq = 0; const state = editAttendance(emptyState(), '2026-12-07', '1', { ...emptyAttendance(), absent: '검증학생', absentReason: '사유' }, '2026-12-07T13:00:00Z', () => `test-${++seq}`);
  const record = state.records[0]; if (!record) throw new Error('missing row');
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ valueRanges: [{ values: [STUDENT_HEADERS] }, { values: [RECORD_HEADERS, recordValues(record)] }] }))).mockResolvedValueOnce(new Response('{}'));
  const result = await call({ context, data: { owner: 'owner', operation: 'backup', records: [{ ...record, reason: '수정' }] } });
  expect(result.ok).toBe(true);
  const body = JSON.parse(fetchMock.mock.calls[1]?.[1]?.body ?? '{}');
  expect(body).toEqual({ valueInputOption: 'RAW', data: [{ range: "'출결_기록'!A2:U2", values: [recordValues({ ...record, reason: '수정' })] }] });
 });
 it('refuses incompatible headers without overwriting any sheet', async () => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ valueRanges: [{ values: [['다른자료']] }] })));
  expect((await call({ context, data: { owner: 'owner', operation: 'backup' } })).status).toBe(409);
  expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it('keeps quota status and Retry-After for delayed retry without logging student data', async () => {
  const log = vi.spyOn(console, 'error');
  fetchMock.mockResolvedValue(new Response('private-provider-body', { status: 429, headers: { 'Retry-After': '120' } }));
  const result = await call({ context, data: { owner: 'owner', operation: 'backup' } });
  expect(result.status).toBe(429); expect(result.retryAfter).toBe(120); expect(log).not.toHaveBeenCalled();
 });
});
