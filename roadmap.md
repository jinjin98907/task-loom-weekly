# Tasks

- [x] Password reset: email request, verified recovery form, validation and browser checks. Four unit tests passed; browser checks used simulated email/auth responses for request, missing-link rejection, recovery/reload, confirmation, completion cleanup and mobile layout. Actual email delivery and account password changes were not exercised.

- [x] Dashboard: stop re-rendering every day cell and recomputing lesson progress on each keystroke.
- [x] Yearly timetable: re-render only the edited week while typing or drag-selecting.
- [x] Version history: write snapshots to the device in batches.
- [x] Cloud sync: push shortly after an edit, poll with small timestamp checks, skip hidden tabs.
- [x] Measure typing response before/after and verify saving, reload and sync still work.
- [x] Memo blocks: arrow keys between lines, Alt/Ctrl+Shift+arrows to reorder, Ctrl+Enter to check, quote and divider blocks.
- [x] Copy and paste: memo line copy/cut/paste with per-line blocks, multi-line to-do paste, period copy/paste, whole-day copy/paste (append, confirm on period conflicts).

Validation: 178 tests passed. Desktop dashboard keystroke work (4x CPU throttle, dev build, year of data) dropped from ~1100 ms to ~240 ms; mobile day view ~110 ms to ~50 ms. Browser checks passed for dashboard editing/reload/move/undo/history, yearly typing/paste/drag-select/colour/reload, and two-device sync with a test account (upload ~1.5 s after typing stops).

Copy/paste validation: 198 tests passed before the last child-boundary test. Browser checks passed for memo line copy/cut/paste, multi-line blocks, selection replacement, folded-toggle children, dashboard period/day paste and conflict confirmation, reload persistence, mobile copy controls, and calendar multi-line registration. Review findings fixed (test typing, child boundaries, evaluation conflict confirmation).

- [x] Attendance: student-side period calendar and weekday registration without overwriting unrelated entries.
- [x] Attendance: synchronize linked document checks and retain linkage in existing backups/restores.
- [x] Verify rules: 209 tests passed; test-account browser checks covered weekday registration, cross-day check/uncheck, reload and mobile calendar. Actual account and live Google backup were not exercised.

- [x] Auto sign-in: a valid saved session skips the sign-in screen and opens the dashboard; a network failure no longer hides the signed-in account; sign-out or a rejected session asks to sign in again. Checked with a mocked session on desktop and mobile (test-user creation was unavailable); not checked with the real account.
