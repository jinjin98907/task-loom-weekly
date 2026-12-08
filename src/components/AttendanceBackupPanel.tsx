import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useAttendanceStorage } from './AttendanceProvider';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from './ui/dialog';
import { CloudUpload, Download, ExternalLink, RefreshCw } from 'lucide-react';
import { SPREADSHEET_ID, combineLegacyAttendance, mergeAttendance, type AttendanceState } from '@/lib/attendance-storage/model';
import { readAttendanceState } from '@/lib/attendance-storage/db';
import { readLegacyAttendance, deleteLegacyAttendance } from '@/lib/attendance-storage/migration.functions';
import { ATTENDANCE_KINDS, attendanceEntries } from '@/lib/attendance';
import { MY_CLASS_KEY, normalizeClass } from '@/lib/class-sync';

export function AttendanceBackupPanel() {
 const storage = useAttendanceStorage();
 const [remote, setRemote] = useState<AttendanceState | null>(null);
 const [mode, setMode] = useState<'merge' | 'replace'>('merge');
 const [busy, setBusy] = useState(false);
 const [note, setNote] = useState('');
 const [fingerprint, setFingerprint] = useState<string | null>(null);
 const [verified, setVerified] = useState(false);
 const getLegacy = useServerFn(readLegacyAttendance), removeLegacy = useServerFn(deleteLegacyAttendance);
 const signedIn = !!storage.owner;
 const conflicts = remote ? mergeAttendance(storage.state, remote, mode).conflicts : 0;
 const preview = async () => { setBusy(true); try { setRemote(await storage.preview()); setMode('merge'); } finally { setBusy(false); } };
 const migrate = async () => {
   if (!storage.owner || !confirm('기존 기기 및 클라우드 출결을 읽어 기기 저장소로 이전할까요? 기존 클라우드 자료는 아직 삭제하지 않아요. 현재 선택한 학급으로 이전합니다.')) return;
   setBusy(true); setVerified(false); setNote('');
   try {
     let local: Record<string, { attendance?: unknown }> = {};
     try { local = JSON.parse(localStorage.getItem('teacher-dashboard-v1') || '{}'); } catch { /* retain source */ }
     const legacy = await getLegacy({ data: { confirmed: true } });
     const combined = combineLegacyAttendance(legacy.days, local);
     if (combined.conflicts && !confirm(`기기와 클라우드에서 같은 학생의 내용이 다른 기록 ${combined.conflicts}건을 찾았어요. 어느 쪽도 누락하지 않도록 두 내용을 모두 보존하여 이전할까요?`)) return;
     const days = combined.days;
     const classroom = String(normalizeClass(localStorage.getItem(MY_CLASS_KEY)) + 1);
     await storage.importLegacy(days, classroom);
     setFingerprint(legacy.fingerprint);
     const saved = await readAttendanceState(storage.owner);
     const expected = Object.entries(days).flatMap(([date, d]) => ATTENDANCE_KINDS.flatMap(k => attendanceEntries(d.attendance, k).filter(e => e.name || e.reason).map(e => ({ date, kind: k.n, name: e.name, reason: e.reason, documents: e.documents ?? {} }))));
     const localVerified = expected.every(e => saved.records.some(r => !r.deleted && r.classroom === classroom && r.date === e.date && r.kind === e.kind && r.name === e.name && r.reason === e.reason && JSON.stringify(r.documents) === JSON.stringify(e.documents)));
     const success = await storage.backup();
     const backed = success ? await storage.preview() : null;
     const googleVerified = backed && saved.records.every(r => backed.records.some(b => JSON.stringify(b) === JSON.stringify(r))) && saved.students.every(s => backed.students.some(b => JSON.stringify(b) === JSON.stringify(s)));
     if (!localVerified || !googleVerified) { setNote(`이전 ${expected.length}건 → 기기 ${saved.records.filter(r => !r.deleted).length}건. 일치 확인 또는 구글 백업을 완료하지 못해 원본을 보존했어요.`); return; }
     setVerified(true);
     // Remove only the migrated local legacy fields, retaining all other dashboard content.
     const current = JSON.parse(localStorage.getItem('teacher-dashboard-v1') || '{}') as Record<string, { attendance?: unknown }>;
     for (const date of Object.keys(days)) if (current[date]) delete current[date].attendance;
     const value = JSON.stringify(current); localStorage.setItem('teacher-dashboard-v1', value); window.dispatchEvent(new StorageEvent('storage', { key: 'teacher-dashboard-v1', newValue: value }));
     setNote(`이전 ${expected.length}건 · 학생 ${saved.students.length}명 · 기기 ${saved.records.filter(r => !r.deleted).length}건 — 구글 백업과 일치 확인 완료`);
   } catch { setNote('이전을 완료하지 못했어요. 기존 자료는 삭제하지 않았어요.'); } finally { setBusy(false); }
 };
 return <><Popover><PopoverTrigger asChild><button type="button" className="rounded-lg border border-sky-mid bg-card px-3 py-1.5 text-sm font-semibold text-secondary-foreground shadow-sm transition hover:bg-sky-soft">📋 출결 백업 · <span className="text-primary">{storage.status}</span>{storage.state.pending.length > 0 && <span className="ml-1 text-xs text-muted-foreground">({storage.state.pending.length})</span>}</button></PopoverTrigger>
 <PopoverContent align="end" className="w-[min(92vw,26rem)] text-sm">
 <section aria-label="출결 백업" className="space-y-2">
   <div className="space-y-2">
     <div><strong className="text-primary" role="status">{storage.status}</strong><span className="ml-2 text-muted-foreground">미백업 {storage.state.pending.length}건</span><p className="mt-1 text-xs text-muted-foreground">마지막 정상 백업: {storage.state.lastBackup ? new Date(storage.state.lastBackup).toLocaleString('ko-KR') : '없음'}</p></div>
     <div className="grid grid-cols-2 gap-2">
       <Button size="sm" variant="outline" disabled={!signedIn || busy || storage.status === '백업 중'} onClick={() => { void storage.backup(); }}><CloudUpload />지금 백업하기</Button>
       <Button size="sm" variant="outline" disabled={!signedIn || busy} onClick={() => { void preview(); }}><Download />구글 스프레드시트에서 복원</Button>
       <Button size="sm" variant="outline" asChild><a href={`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit`} target="_blank" rel="noopener noreferrer"><ExternalLink />스프레드시트 열기</a></Button>
       <Button size="sm" variant="outline" disabled={!signedIn || busy} onClick={() => { void migrate(); }}><RefreshCw />기존 출결 이전</Button>
     </div>
   </div>
   {!signedIn && <p className="text-xs text-muted-foreground">출결을 보거나 입력하려면 로그인해 주세요. 구글 백업·복원은 지정된 인증 완료 계정만 사용할 수 있어요.</p>}
   {signedIn && storage.loaded && !storage.state.records.length && !storage.state.migrated && <div className="flex flex-wrap items-center gap-2"><p>현재 기기에 저장된 출결 데이터가 없습니다. 구글 스프레드시트에서 기존 출결 기록을 복원하시겠습니까?</p><Button variant="outline" size="sm" disabled={busy} onClick={() => { void preview(); }}>복원 자료 확인</Button></div>}
   {(storage.error || note) && <p role="alert" className="text-xs text-primary">{storage.error || note}</p>}
   {verified && fingerprint && <Button size="sm" variant="outline" disabled={busy || storage.state.pending.length > 0} onClick={async () => {
     if (!confirm('기기 저장과 구글 백업 일치를 확인했어요. 기존 클라우드의 출결 정보만 삭제할까요? 다른 자료는 유지됩니다.')) return;
     setBusy(true); try { await removeLegacy({ data: { confirmed: true, localAndGoogleVerified: true, fingerprint } }); setNote('기존 클라우드 출결을 삭제했어요. 다른 자료는 그대로 유지됩니다.'); setFingerprint(null); } catch { setNote('원본이 바뀌었거나 삭제할 수 없어요. 기존 출결 이전을 다시 확인해 주세요.'); } finally { setBusy(false); }
   }}>확인된 기존 클라우드 출결만 삭제</Button>}
 </section></PopoverContent></Popover>
   <Dialog open={!!remote} onOpenChange={open => { if (!open) setRemote(null); }}><DialogContent><DialogHeader><DialogTitle>출결 백업 복원 확인</DialogTitle></DialogHeader>
     {remote && <><p className="text-sm">학생 {remote.students.length}명 · 출결 {remote.records.filter(r => !r.deleted).length}건 · 삭제 기록 {remote.records.filter(r => r.deleted).length}건</p><p className="text-xs text-muted-foreground">백업 자료 최종 수정: {remote.lastBackup ? new Date(remote.lastBackup).toLocaleString('ko-KR') : '없음'}</p>
       <fieldset className="space-y-2 text-sm"><legend className="mb-2 font-semibold">복원 방식</legend><label className="flex items-center gap-2"><input type="radio" name="restore-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />기존 데이터와 병합</label><label className="flex items-center gap-2"><input type="radio" name="restore-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />백업 데이터로 교체</label></fieldset>
       {conflicts > 0 && <p role="alert" className="text-sm text-primary">서로 다른 수정 내용 또는 삭제 충돌 {conflicts}건이 있어요. 병합은 최신 수정 시각을 사용하고 기기에서 삭제한 기록은 되살리지 않습니다.</p>}
       {mode === 'replace' && <p className="text-sm text-primary">기기의 기존 내용과 미백업 수정이 교체됩니다. 삭제된 기록이 복원될 수 있어요.</p>}
       <DialogFooter><Button variant="outline" onClick={() => setRemote(null)}>취소</Button><Button disabled={busy} onClick={async () => {
         if ((conflicts > 0 || mode === 'replace') && !confirm(`충돌 ${conflicts}건을 확인했어요. 선택한 방식으로 복원할까요?`)) return;
         setBusy(true); try { await storage.restore(remote, mode); setRemote(null); setVerified(false); } finally { setBusy(false); }
       }}>확인 후 복원</Button></DialogFooter></>}
   </DialogContent></Dialog>
 </>;
}
