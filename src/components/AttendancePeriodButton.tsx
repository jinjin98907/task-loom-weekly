import { useState } from 'react';
import { format, parseISO, addDays } from 'date-fns';
import { ko } from 'date-fns/locale';
import { CalendarDays } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAttendanceStorage } from './AttendanceProvider';
import { recordPeriod } from '@/lib/attendance-storage/period';

export function AttendancePeriodButton({ recordId, name, label }: { recordId: string; name: string; label: string }) {
  const storage = useAttendanceStorage();
  const record = storage.state.records.find(r => r.id === recordId && !r.deleted);
  const period = record ? recordPeriod(record) : null;
  const [open, setOpen] = useState(false);
  const [end, setEnd] = useState<Date>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!record) return null;
  const current = parseISO(record.date);
  return <Popover open={open} onOpenChange={value => { setOpen(value); setError(''); if (value) setEnd(parseISO(period?.end ?? record.date)); }}>
    <PopoverTrigger asChild>
      <Button type="button" variant="ghost" size="sm" className="size-6 shrink-0 px-1 text-primary" title={period ? `${period.start}~${period.end}` : "기간 선택"} aria-label={`${label} ${name} 기간 선택`}>
        <CalendarDays className="size-3" /><span className="sr-only">{period ? `${period.start}~${period.end}` : '기간'}</span>
      </Button>
    </PopoverTrigger>
    <PopoverContent className="z-[60] w-auto max-w-[calc(100vw-24px)] space-y-2 p-2" align="end">
      <p className="text-xs font-semibold">{name} · {label} 종료일 선택</p>
      <p className="text-xs text-muted-foreground">시작일 {period?.start ?? record.date} · 주말 제외</p>
      <div className="flex gap-1">
        {[2, 3].map(days => <Button key={days} type="button" variant="outline" size="sm" onClick={() => setEnd(addDays(current, days))}>+{days}일</Button>)}
      </div>
      <Calendar mode="single" locale={ko} defaultMonth={parseISO(period?.end ?? record.date)} selected={end} onSelect={setEnd} disabled={{ before: current }} className="pointer-events-auto" />
      <p className="max-w-64 text-[11px] text-muted-foreground">서류 체크는 기간 전체에 반영돼요. 기간을 줄이면 제외된 날짜의 연결 출결만 삭제돼요.</p>
      {error && <p role="alert" className="max-w-64 text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>취소</Button>
        <Button type="button" size="sm" disabled={!end || busy} onClick={async () => {
          if (!end) return;
          if (period && format(end, 'yyyy-MM-dd') < period.end && !window.confirm('기간에서 제외된 날짜의 연결 출결을 삭제할까요? 다른 출결은 유지돼요.')) return;
          setBusy(true);
          const ok = await storage.savePeriod(recordId, format(end, 'yyyy-MM-dd'));
          setBusy(false);
          if (ok) setOpen(false); else setError('기간을 저장하지 못했어요. 종료일과 저장 상태를 확인해 주세요.');
        }}>{busy ? '저장 중…' : '기간 등록'}</Button>
      </div>
    </PopoverContent>
  </Popover>;
}
