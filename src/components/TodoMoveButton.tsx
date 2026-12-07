import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ko } from "date-fns/locale";
import { CalendarArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { offsetTodoDate } from "@/lib/todo-move";

export function TodoMoveButton({ sourceDate, onMove }: { sourceDate: string; onMove: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState<Date | undefined>();
  const move = (target: string) => { onMove(target); setOpen(false); };
  return (
    <Popover open={open} onOpenChange={(value) => { setOpen(value); if (value) setDate(undefined); }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-6 text-muted-foreground" title="날짜 이동" aria-label="날짜 이동">
          <CalendarArrowUp className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto max-w-[calc(100vw-1rem)] p-2" align="end">
        <div className="flex gap-2 p-1">
          <Button type="button" variant="outline" size="sm" onClick={() => move(offsetTodoDate(sourceDate, 1))}>내일 (+1일)</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => move(offsetTodoDate(sourceDate, 7))}>다음 주 (+7일)</Button>
        </div>
        <Calendar mode="single" locale={ko} defaultMonth={parseISO(sourceDate)} selected={date} onSelect={setDate}
          disabled={parseISO(sourceDate)} className="pointer-events-auto" />
        <div className="flex justify-end gap-2 border-t border-border pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>취소</Button>
          <Button type="button" size="sm" disabled={!date} onClick={() => { if (date) move(format(date, "yyyy-MM-dd")); }}>선택한 날짜로 이동</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}