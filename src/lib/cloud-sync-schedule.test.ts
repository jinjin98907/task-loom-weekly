import { describe, expect, it } from "vitest";
import { shouldSync, SYNC_MAX_WAIT_MS, SYNC_POLL_MS, SYNC_QUIET_MS, type SyncClock } from "./cloud-sync-schedule";
import { needsFullPull, type SyncMarker } from "./cloud-merge";

const base: SyncClock = { now: 100_000, lastSyncAt: 100_000, firstDirtyAt: null, lastDirtyAt: null, hidden: false, online: true };

describe("자동 동기화 시점", () => {
  it("입력이 멈추고 잠깐 지나면 바로 올린다", () => {
    expect(shouldSync({ ...base, firstDirtyAt: base.now - SYNC_QUIET_MS, lastDirtyAt: base.now - SYNC_QUIET_MS })).toBe(true);
  });
  it("입력 중에는 기다리되 최대 대기 시간을 넘기지 않는다", () => {
    expect(shouldSync({ ...base, firstDirtyAt: base.now - 1000, lastDirtyAt: base.now - 100 })).toBe(false);
    expect(shouldSync({ ...base, firstDirtyAt: base.now - SYNC_MAX_WAIT_MS, lastDirtyAt: base.now - 100 })).toBe(true);
  });
  it("고친 내용은 탭이 가려져도 올리지만, 주기 확인은 쉰다", () => {
    expect(shouldSync({ ...base, hidden: true, firstDirtyAt: base.now - 2000, lastDirtyAt: base.now - 2000 })).toBe(true);
    expect(shouldSync({ ...base, hidden: true, lastSyncAt: base.now - SYNC_POLL_MS * 10 })).toBe(false);
  });
  it("변경이 없으면 확인 주기가 지나야 동기화한다", () => {
    expect(shouldSync({ ...base, lastSyncAt: base.now - SYNC_POLL_MS + 1 })).toBe(false);
    expect(shouldSync({ ...base, lastSyncAt: base.now - SYNC_POLL_MS })).toBe(true);
  });
  it("오프라인에서는 시도하지 않는다", () => {
    expect(shouldSync({ ...base, online: false, firstDirtyAt: 0, lastDirtyAt: 0 })).toBe(false);
  });
});

describe("클라우드 전체 내려받기 필요 여부", () => {
  const canon = { dashboard: "{}", yearly: "{}", rules: "[]", myClass: "0", memo: "[]", evaluation: "[]", progress: "{}" };
  const marker: SyncMarker = { memo: { at: "2026-12-01T00:00:00.000Z", pushed: "[]" } };
  it("클라우드 시각이 그대로면 내려받지 않는다", () => {
    expect(needsFullPull({ memo: "2026-12-01T00:00:00.000Z" }, marker, canon)).toBe(false);
  });
  it("로컬이 그대로이고 클라우드가 더 새로우면 내려받는다", () => {
    expect(needsFullPull({ memo: "2026-12-02T00:00:00.000Z" }, marker, canon)).toBe(true);
  });
  it("로컬을 고친 저장소는 올리기만 하므로 내려받지 않는다", () => {
    expect(needsFullPull({ memo: "2026-12-02T00:00:00.000Z" }, marker, { ...canon, memo: '[{"id":"a"}]' })).toBe(false);
  });
  it("첫 동기화인데 클라우드에 자료가 있으면 내려받는다", () => {
    expect(needsFullPull({ yearly: "2026-12-02T00:00:00.000Z" }, marker, canon)).toBe(true);
    expect(needsFullPull({ yearly: null }, marker, canon)).toBe(false);
  });
});
