import { describe, expect, it } from "vitest";
import { addSnapshot, recordChange, redoStep, undoStep, MAX_SNAPSHOTS, HISTORY_KEYS, readState, sameState, type DataState } from "./history";
import { editAttendance, emptyState } from './attendance-storage/model';
import { emptyAttendance } from './attendance';

const st = (v: string): DataState => Object.fromEntries(HISTORY_KEYS.map((k, i) => [k, i === 0 ? v : null]));

describe("undo/redo", () => {
  it('does not clear redo for backup timestamps or migration metadata changes', () => {
    let seq = 0;
    const before = editAttendance(emptyState(), '2026-12-07', '1', { ...emptyAttendance(), absent: '시험학생', absentReason: '감기' }, '2026-12-07T13:00:00Z', () => `history-${++seq}`);
    const after = structuredClone(before); after.migrated = true; after.lastBackup = '2026-12-07T14:00:00Z';
    for (const r of after.records) r.updatedAt = '2026-12-07T14:00:00Z';
    const storage = { getItem: () => null };
    expect(sameState(readState(storage, before), readState(storage, after))).toBe(true);
    if (after.records[0]) after.records[0].reason = '치료';
    expect(sameState(readState(storage, before), readState(storage, after))).toBe(false);
  });
  it("undo returns previous state and redo brings it back", () => {
    let s = recordChange({ undo: [], redo: [], lastPushAt: 0 }, st("a"), 10_000);
    const u = undoStep(s, st("b"))!;
    expect(u.target).toEqual(st("a"));
    const r = redoStep(u.stacks, st("a"))!;
    expect(r.target).toEqual(st("b"));
    s = r.stacks;
    expect(s.undo.length).toBe(1);
  });
  it("rapid changes within 1.5s merge into one step", () => {
    let s = recordChange({ undo: [], redo: [], lastPushAt: 0 }, st("a"), 10_000);
    s = recordChange(s, st("b"), 10_500);
    expect(s.undo).toEqual([st("a")]);
    s = recordChange(s, st("c"), 13_000);
    expect(s.undo.length).toBe(2);
  });
});

describe("snapshots", () => {
  it("keeps at most 20 versions, newest first", () => {
    let l: ReturnType<typeof addSnapshot> = [];
    for (let i = 0; i < 25; i++) l = addSnapshot(l, st(String(i)), i * 120_000);
    expect(l.length).toBe(MAX_SNAPSHOTS);
    expect(l[0]?.state).toEqual(st("24"));
  });
  it("changes within a minute update the latest version instead of adding", () => {
    let l = addSnapshot([], st("a"), 0);
    l = addSnapshot(l, st("b"), 30_000);
    expect(l.length).toBe(1);
    expect(l[0]?.state).toEqual(st("b"));
  });
});
