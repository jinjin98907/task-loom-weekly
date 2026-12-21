<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Rules

- Password recovery provenance is owned by the root CloudSync auth subscriber and bounded to the verified session fingerprint and a short tab-local lifetime; clear it after completion or sign-out. Why: recovery survives reload without granting password-reset UI to ordinary sign-in sessions or URL markers.

- Keep dashboard day/week selection in optional URL search state and date generation in dashboard-view.ts; mobile week mode shows one horizontally scrollable week while desktop retains four weeks. Why: view changes share existing data without changing storage or desktop behavior.

- Move dashboard checklist items with a pure browser-safe helper in one state update; expose date movement only through the checklist's optional TodoList callback. Why: source removal and destination insertion stay atomic without enabling movement for time reminders or notices.

- Store per-student attendance documents as optional arrays aligned with legacy name/reason lines, and transform them together in browser-safe attendance helpers. Why: old records remain compatible and removing a student cannot shift another student's document status.

- Keep pure date, ordering and timetable rules in small browser-safe modules under `src/lib/` and unit-test them there instead of through a route. Why: route modules pull in TanStack Router and server-only code, which makes the rules hard to check on their own.
- Attendance input and reports share the root AttendanceProvider backed by account-keyed IndexedDB; dashboard attendance is legacy migration input only. Why: offline edits and durable backup queues must remain independent of general cloud sync.
- Version snapshots containing attendance live in the same owner-keyed IndexedDB, and undo/JSON restores requeue changed attendance with new modification times. Why: history must keep working without copying attendance back into general LocalStorage or cloud sync.
- Attendance Sheets calls use authenticated server functions with a confirmed account allowlist and fixed approved spreadsheet; shared headers are validated before ID-based RAW writes. Why: workspace credentials must never grant all app accounts access to student records or overwrite unrelated sheets.
- Serialize cross-device Sheets operations with owner-only expiring Cloud locks containing no attendance data, and acknowledge outbox items by per-edit version. Why: simultaneous row allocation and edits during backup must not overwrite or incorrectly acknowledge records.
- Ordinary dashboard cloud sync uses sanitized database RPCs, retaining legacy attendance server-side only until confirmed migration and separate deletion. Why: neither normal reads nor writes should transfer attendance, without losing existing records during rollout.
- Cloud sync keeps LocalStorage as the primary store: pages keep reading/writing their LocalStorage keys directly, and `src/lib/cloud-sync-client.ts` mirrors general keys to `user_data` and the evaluation plan to its owner-only `evaluation_plans` table (merge rules in `src/lib/cloud-merge.ts`). Why: offline and NAS self-hosting must keep working, and pages stay decoupled from the network.
- A single root CloudSync account provider verifies session users and owns auth subscriptions; account transitions archive and replace the active LocalStorage mirror, and sync writes compare an expected owner against the verified bearer subject. Why: shared-browser account switches must not expose or upload another account's records while preserving offline work.

- Lesson progress: source plans (built-in Korean in `src/lib/curriculum/`, user-registered in `teacher-progress-v1.plans`) are kept apart from per-slot overrides; slot assignments are recomputed by `assignProgress` in `src/lib/progress.ts`, never stored. Why: adjusting one class must flow into later lessons of the same subject without touching earlier slots, memos or source data.

- Keep smart memo blocks as markdown lines in each existing memo's text field; share MemoBlocks across memo views and keep keyboard transformations in memo-markdown.ts. Why: legacy memos, cloud sync, JSON backups and history retain their original storage contract without an editor dependency.

- Large editable grids (dashboard day cells, yearly week tables) render through memoized cell components that receive one stable actions object and per-cell values; never pass inline callbacks or whole-store-derived fresh arrays into them. Why: a single keystroke must re-render only the edited cell or week.
- The sync loop detects LocalStorage edits itself and pushes after a short quiet period; idle polling reads only per-store timestamps (`pullSyncStamps`, which returns the verified owner) and downloads full data only when `needsFullPull` says so. Timing rules live in `cloud-sync-schedule.ts`. Why: saves reach the cloud quickly without downloading every store on each poll.
- Version snapshots are queued in memory and written to IndexedDB in batches, flushed on hide/unload and before listing or restoring. Why: reading and rewriting every snapshot on each edit slowed typing.
- Linked attendance periods use validated metadata in the existing record memo column and atomic owner-keyed IndexedDB edits; document changes propagate only within the same period, student, class and kind. Why: existing Sheets/JSON/history backups retain linkage without adding attendance to Cloud or overwriting unrelated records.
