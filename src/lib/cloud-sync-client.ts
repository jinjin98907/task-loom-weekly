// 클라우드 ↔ LocalStorage 동기화 엔진 (브라우저 전용).
// LocalStorage가 기본 저장소 — 이 모듈은 클라우드 미러를 맞춰주는 역할만 한다.
// 페이지들은 계속 LocalStorage 키를 직접 읽고 쓴다(오프라인/NAS 자가 호스팅 유지).
import {
  STORES,
  canonical,
  decideStore,
  emptyFor,
  needsFullPull,
  type StoreName,
  type StoreMarker,
  type SyncMarker,
} from "@/lib/cloud-merge";
import { pullSyncData, pullSyncStamps, pushSyncData } from "@/lib/cloud-sync.functions";
import { shouldSync } from "./cloud-sync-schedule";
import { LOCAL_KEYS, MARKER_KEY, OWNER_KEY, prepareLocalOwner, notifyLocalOwnerChange } from "./cloud-local-owner";
import { stripAttendance } from "./attendance-storage/model";
export { LOCAL_KEYS, MARKER_KEY } from "./cloud-local-owner";

type LocalEntry = { raw: string | null; value: unknown; canon: string };
type LocalValues = Record<StoreName, LocalEntry>;

// 저장된 글자가 그대로면 다시 해석·정렬하지 않는다 (주기 확인이 화면을 멈추지 않도록).
const localCache: Partial<Record<StoreName, LocalEntry>> = {};

function readLocal(): LocalValues {
  const out = {} as LocalValues;
  for (const s of STORES) {
    const raw = localStorage.getItem(LOCAL_KEYS[s]);
    const hit = localCache[s];
    if (hit && hit.raw === raw) { out[s] = hit; continue; }
    let v: unknown = null;
    try {
      v = raw ? JSON.parse(raw) : null;
    } catch {
      v = null;
    }
    const value = s === "dashboard" ? stripAttendance(v) : s === "myClass" ? Number(v ?? 0) || 0 : (v ?? emptyFor(s));
    out[s] = localCache[s] = { raw, value, canon: canonical(value) };
  }
  return out;
}

function readMarker(): SyncMarker {
  try {
    const raw = JSON.parse(localStorage.getItem(MARKER_KEY) || "{}");
    if (typeof raw !== "object" || raw === null) return {};
    const out: SyncMarker = {};
    for (const s of STORES) {
      const m = (raw as Record<string, unknown>)[s];
      if (
        m && typeof m === "object" &&
        typeof (m as StoreMarker).at === "string" &&
        typeof (m as StoreMarker).pushed === "string"
      ) {
        out[s] = { at: (m as StoreMarker).at, pushed: (m as StoreMarker).pushed };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** 클라우드 값을 로컬에 반영하고, 같은 탭의 페이지가 바로 다시 읽도록 storage 이벤트를 보낸다. */
function writeLocal(writes: Partial<Record<StoreName, unknown>>) {
  for (const s of STORES) {
    if (writes[s] === undefined) continue;
    let nextValue = writes[s];
    if (s === "dashboard") {
      // Retain legacy local attendance until the owner confirms its IndexedDB migration.
      let old: Record<string, { attendance?: unknown }> = {};
      try { old = JSON.parse(localStorage.getItem(LOCAL_KEYS.dashboard) || "{}"); } catch { /* no legacy data */ }
      const safe = stripAttendance(nextValue);
      for (const [date, day] of Object.entries(old)) {
        if (day?.attendance) safe[date] = { ...(safe[date] as object ?? {}), attendance: day.attendance };
      }
      nextValue = safe;
    }
    const value = s === "myClass" ? String(nextValue) : JSON.stringify(nextValue);
    localStorage.setItem(LOCAL_KEYS[s], value);
    try {
      window.dispatchEvent(new StorageEvent("storage", { key: LOCAL_KEYS[s], newValue: value }));
    } catch {
      /* 구형 브라우저에서 StorageEvent 생성 실패 시 무시 */
    }
  }
}

export type SyncOutcome = { pulled: StoreName[]; pushed: StoreName[] };

/** 지금 즉시 한 번 동기화 (로그인 직후 등). 세션이 없으면 아무 것도 하지 않는다. */
async function performSync(): Promise<SyncOutcome> {
  const none: SyncOutcome = { pulled: [], pushed: [] };
  const { supabase } = await import("@/integrations/supabase/client");
  const sessionUser = async () => (await supabase.auth.getSession()).data.session?.user.id ?? null;
  const userId = await sessionUser();
  if (!userId) return none;
  // 가벼운 확인: 본문 없이 수정 시각만 받는다. 서버가 검증한 계정이 이 브라우저의 세션과 같아야 진행한다.
  const stamps = await pullSyncStamps();
  if (stamps.owner !== userId) return none;
  const currentUser = async () => (await sessionUser()) === userId && localStorage.getItem(OWNER_KEY) === userId;
  if ((await sessionUser()) !== userId) return none;
  if (prepareLocalOwner(localStorage, userId)) notifyLocalOwnerChange();

  const local = readLocal();
  const marker = readMarker();
  const canon = Object.fromEntries(STORES.map((s) => [s, local[s].canon])) as Record<StoreName, string>;
  const stampAt: Record<StoreName, string | null> = {
    dashboard: stamps.dashboardAt, yearly: stamps.yearlyAt, rules: stamps.rulesAt, myClass: stamps.myClassAt,
    memo: stamps.memoAt, evaluation: stamps.evaluationAt, progress: stamps.progressAt,
  };
  let cloudMap = Object.fromEntries(STORES.map((s) => [s, stampAt[s] ? { value: undefined, at: stampAt[s] } : null])) as Record<StoreName, { value: unknown; at: string | null } | null>;
  if (needsFullPull(stampAt, marker, canon)) {
    const cloud = await pullSyncData();
    if (!await currentUser()) return none;
    cloudMap = {
      dashboard: cloud.dashboardAt ? { value: cloud.dashboard, at: cloud.dashboardAt } : null,
      yearly: cloud.yearlyAt ? { value: cloud.yearly, at: cloud.yearlyAt } : null,
      rules: cloud.rulesAt ? { value: cloud.rules, at: cloud.rulesAt } : null,
      myClass: cloud.myClassAt ? { value: cloud.myClass, at: cloud.myClassAt } : null,
      memo: cloud.memoAt ? { value: cloud.memo, at: cloud.memoAt } : null,
      evaluation: cloud.evaluationAt ? { value: cloud.evaluation, at: cloud.evaluationAt } : null,
      progress: cloud.progressAt ? { value: cloud.progress, at: cloud.progressAt } : null,
    };
  }

  const writes: Partial<Record<StoreName, unknown>> = {};
  const pushes: Partial<Record<StoreName, unknown>> = {};
  for (const s of STORES) {
    const d = decideStore(s, local[s].value, cloudMap[s], marker[s], local[s].canon);
    if (d === "local") pushes[s] = local[s].value;
    else if (d === "cloud") {
      const cm = cloudMap[s];
      // 본문을 내려받지 않은 저장소는 덮어쓰지 않는다 (다음 확인에서 내려받는다).
      if (cm && cm.value !== undefined) writes[s] = cm.value;
    }
  }

  const outcome: SyncOutcome = {
    pulled: STORES.filter((s) => writes[s] !== undefined),
    pushed: STORES.filter((s) => pushes[s] !== undefined),
  };
  if (outcome.pulled.length) writeLocal(writes);
  if (outcome.pushed.length) {
    if (!await currentUser()) return none;
    // The server also compares this expected owner with the verified bearer subject.
    await pushSyncData({ data: { ...pushes, expectedUserId: userId } });
  }
  if (!await currentUser()) return none;

  // 마커 갱신: 쓰기 반영 후 값(메모리 기준 — 다른 탭 쓰기와의 경합을 피함)
  const nowIso = new Date().toISOString();
  const next: SyncMarker = { ...marker };
  for (const s of STORES) {
    const cm = cloudMap[s];
    if (pushes[s] !== undefined) {
      const at = cm?.at && cm.at > nowIso ? cm.at : nowIso;
      next[s] = { at, pushed: local[s].canon };
    } else if (writes[s] !== undefined && cm?.at) {
      next[s] = { at: cm.at, pushed: canonical(writes[s]) };
    } else if (marker[s]) {
      const existing = marker[s];
      if (existing) next[s] = existing;
    } else if (cm?.at && cm.value !== undefined) {
      next[s] = { at: cm.at, pushed: local[s].canon };
    }
  }
  localStorage.setItem(MARKER_KEY, JSON.stringify(next));
  return outcome;
}

let inFlight: Promise<SyncOutcome> | null = null;
export function syncNow(): Promise<SyncOutcome> {
  if (inFlight) return inFlight;
  inFlight = performSync().finally(() => { inFlight = null; });
  return inFlight;
}

let loopStarted = false;

/** 앱 전체 자동 동기화 루프 시작 (중복 시작 방지). 정리 함수를 반환한다. */
export function startSyncLoop(): () => void {
  if (loopStarted) return () => {};
  loopStarted = true;
  const keys = Object.values(LOCAL_KEYS);
  const seen = new Map<string, string | null>(keys.map((k) => [k, localStorage.getItem(k)]));
  let lastSyncAt = 0;
  let firstDirtyAt: number | null = null;
  let lastDirtyAt: number | null = null;
  const run = () => {
    if (inFlight) return; // 진행 중이면 표시를 남겨 두고 다음 확인 때 다시 올린다
    lastSyncAt = Date.now();
    firstDirtyAt = lastDirtyAt = null;
    syncNow().catch(() => { /* Do not log payloads or personal data. */ });
  };
  // 페이지들이 LocalStorage에 저장한 것을 바로 알아채서, 입력이 멈추면 곧바로 클라우드에 올린다.
  const tick = () => {
    const now = Date.now();
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (raw === seen.get(k)) continue;
      seen.set(k, raw);
      firstDirtyAt ??= now;
      lastDirtyAt = now;
    }
    if (shouldSync({ now, lastSyncAt, firstDirtyAt, lastDirtyAt, hidden: document.visibilityState === "hidden", online: navigator.onLine })) run();
  };
  const every = setInterval(tick, 350);
  const onVisible = () => {
    if (document.visibilityState === "visible") run();
  };
  document.addEventListener("visibilitychange", onVisible);
  run();

  return () => {
    loopStarted = false;
    clearInterval(every);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
