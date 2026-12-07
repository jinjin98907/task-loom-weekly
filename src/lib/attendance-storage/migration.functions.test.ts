import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
 const chain = { middleware: () => chain, inputValidator: (validate: (input: unknown) => unknown) => { chain.validate = validate; return chain; }, validate: (input: unknown): unknown => input, handler: (handler: (arg: unknown) => unknown) => (arg: { data: unknown; context: unknown }) => handler({ ...arg, data: chain.validate(arg.data) }) }; return chain;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
import { readLegacyAttendance, deleteLegacyAttendance } from './migration.functions';
const maybeSingle = vi.fn(), update = vi.fn(), eq = vi.fn(), from = vi.fn();
const context = { userId: 'owner', supabase: { from } };
const read = readLegacyAttendance as unknown as (input: { data: unknown; context: typeof context }) => Promise<unknown>;
const remove = deleteLegacyAttendance as unknown as (input: { data: unknown; context: typeof context }) => Promise<unknown>;
beforeEach(() => { vi.clearAllMocks(); from.mockReturnValue({ select: () => ({ eq }), update }); eq.mockReturnValue({ maybeSingle }); update.mockReturnValue({ eq: vi.fn().mockReturnValue({ filter: vi.fn().mockReturnValue({ select: vi.fn().mockResolvedValue({ data: [{ user_id: 'owner' }], error: null }) }) }) }); });
describe('legacy attendance migration consent', () => {
 it('does not read legacy attendance without explicit confirmation', () => {
  expect(() => read({ context, data: { confirmed: false } })).toThrow(); expect(from).not.toHaveBeenCalled();
 });
 it('requires separate deletion confirmation and local plus Google verification', () => {
  expect(() => remove({ context, data: { confirmed: true, fingerprint: '{}' } })).toThrow(); expect(update).not.toHaveBeenCalled();
 });
 it('refuses deletion when the source has changed since the migration', async () => {
  maybeSingle.mockResolvedValue({ data: { dashboard: { changed: {} } }, error: null });
  await expect(remove({ context, data: { confirmed: true, localAndGoogleVerified: true, fingerprint: '{}' } })).rejects.toThrow(); expect(update).not.toHaveBeenCalled();
 });
 it('removes only attendance after confirmed migration and preserves lesson details', async () => {
  const dashboard = { '2026-12-07': { attendance: { absent: '검증학생' }, details: ['수업 메모'], todos: [1] } };
  maybeSingle.mockResolvedValue({ data: { dashboard }, error: null });
  await remove({ context, data: { confirmed: true, localAndGoogleVerified: true, fingerprint: JSON.stringify(dashboard) } });
  expect(eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(update).toHaveBeenCalledWith({ dashboard: { '2026-12-07': { details: ['수업 메모'], todos: [1] } } });
 });
});
