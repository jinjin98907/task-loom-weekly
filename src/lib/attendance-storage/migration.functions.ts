import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { stripAttendance } from './model';
import type { Json } from '@/integrations/supabase/types';

// These endpoints are called only after the owner explicitly requests legacy migration.
export const readLegacyAttendance = createServerFn({ method: 'POST' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => z.object({ confirmed: z.literal(true) }).parse(input))
 .handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('user_data').select('dashboard').eq('user_id', context.userId).maybeSingle();
  if (error) throw new Error('기존 출결을 불러오지 못했어요.');
  const dashboard = data?.dashboard;
  const days: Record<string, { attendance: Json }> = {};
  if (dashboard && typeof dashboard === 'object' && !Array.isArray(dashboard)) {
    for (const [date, day] of Object.entries(dashboard)) if (day && typeof day === 'object' && !Array.isArray(day) && day['attendance']) days[date] = { attendance: day['attendance'] };
  }
  return { days, fingerprint: JSON.stringify(dashboard ?? {}) };
 });
export const deleteLegacyAttendance = createServerFn({ method: 'POST' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => z.object({ confirmed: z.literal(true), localAndGoogleVerified: z.literal(true), fingerprint: z.string() }).parse(input))
 .handler(async ({ data, context }) => {
  const { data: row, error } = await context.supabase.from('user_data').select('dashboard').eq('user_id', context.userId).maybeSingle();
  if (error || JSON.stringify(row?.dashboard ?? {}) !== data.fingerprint) throw new Error('이전 자료가 변경되었어요. 다시 이전 및 백업을 확인해 주세요.');
  const { data: changed, error: updateError } = await context.supabase.from('user_data').update({ dashboard: stripAttendance(row?.dashboard) as NonNullable<Json> }).eq('user_id', context.userId).filter('dashboard', 'eq', JSON.stringify(row?.dashboard ?? {})).select('user_id');
  if (updateError || !changed?.length) throw new Error('원본이 변경되었거나 기존 출결을 삭제할 수 없어요. 다시 이전 및 백업을 확인해 주세요.');
  return { ok: true };
 });
