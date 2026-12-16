// 자동 동기화 시점 규칙 (browser-safe, pure).
// 고친 직후에는 입력이 잠깐 멈추면 바로 올리고, 평소에는 가벼운 확인만 주기적으로 한다.

export const SYNC_QUIET_MS = 700; // 마지막 입력 후 이만큼 조용하면 올린다
export const SYNC_MAX_WAIT_MS = 3000; // 계속 입력 중이어도 이 시간 안에는 한 번 올린다
export const SYNC_POLL_MS = 5000; // 다른 기기의 변경 확인 주기

export type SyncClock = {
  now: number;
  lastSyncAt: number;
  firstDirtyAt: number | null;
  lastDirtyAt: number | null;
  hidden: boolean;
  online: boolean;
};

export function shouldSync(c: SyncClock): boolean {
  if (!c.online) return false;
  if (c.firstDirtyAt !== null && c.lastDirtyAt !== null) {
    return c.now - c.lastDirtyAt >= SYNC_QUIET_MS || c.now - c.firstDirtyAt >= SYNC_MAX_WAIT_MS;
  }
  if (c.hidden) return false; // 보이지 않는 탭은 확인을 쉬어 배터리·데이터를 아낀다
  return c.now - c.lastSyncAt >= SYNC_POLL_MS;
}
