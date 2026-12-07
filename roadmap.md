# Tasks

- [x] Add checklist-only date movement with +1/+7 day shortcuts and calendar selection, preserving item data.
- [x] Test date movement rules (11 related tests passed) and verify signed-in persisted dashboard/calendar results on desktop and mobile.

- [x] Move attendance to authenticated owner-isolated IndexedDB, preserving legacy input, documents, reports and backup/history flows.
- [x] Back up changed attendance/student records by ID to existing Google Sheets tabs with durable versioned outbox, deletion markers, batched writes, cross-device locking and reconnect retry. Approved spreadsheet: existing “출결 정리”; corrected approved account: subet.jin@gmail.com.
- [x] Add backup status/manual backup and confirmed preview/merge/replace restore, including new-device prompt and conflict confirmation.
- [x] Exclude attendance from ordinary cloud sync without overwriting legacy cloud attendance; offer confirmed one-time migration, count verification and separately approved deletion only after local plus Sheets backup succeeds. Original user data was intentionally not migrated or deleted without the UI confirmations.
- [x] Verify real approved-account input/reload/offline/reconnect/Sheets backup/fresh-browser restore/delete/undo/redo/JSON restore flows, owner-denial and cloud exclusion. Test-only Sheets rows cleaned up. All 140 existing/new tests passed, followed by 41 relevant tests after final capacity/deduplication changes.

- [x] Add per-student attendance document submission checkboxes and report status, preserving existing records and backup/sync.
- [x] Test attendance document rules and verify input, reload, and period report on desktop/mobile.

- [x] Add an attendance page beside the work calendar, with inclusive start/end date selection using existing dashboard records.
- [x] Verify date-range rules and the dashboard-to-attendance flow.
- [x] Make both 체크사항 and 안내사항 on the weekly dashboard share one todo-list component (checkbox, add/edit/delete), migrating legacy free-text notices.
- [x] Connect Lovable Cloud and add sign-in (Google / Lovable / email).
- [x] Add cloud sync for dashboard, yearly timetable, color rules and my-class (LocalStorage stays primary; cloud mirrors it, last-write-wins per store).
- [x] Verify sync end to end: sign in → edit on dashboard → pushed to cloud; fresh device with empty storage → data pulled back automatically.
- [x] Verify email/password authentication and enforce authenticated owner-only read/write access, without adding profiles.
- [x] Verify signed-in storage isolation and cross-user/anonymous access denial.

- [x] Add the 2026 grade-four second-semester evaluation plan with the exact 21 supplied entries, editable methods, completion grouping, subject filters, and progress.
- [x] Connect evaluation edits to LocalStorage, owner-only cloud sync, full backup/restore, and history without affecting existing data.
- [x] Test evaluation rules and verify typing, reload, completion, filters, responsive layouts, and cross-browser cloud sync.
