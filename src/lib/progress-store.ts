// 진도표 저장소 읽기/쓰기 (LocalStorage가 기본, 클라우드는 CloudSync가 미러).
import { normalizeProgress, PROGRESS_KEY, type ProgressStore } from "./progress";

export function loadProgress(s: Pick<Storage, "getItem">): ProgressStore {
  try { return normalizeProgress(JSON.parse(s.getItem(PROGRESS_KEY) || "{}")); } catch { return {}; }
}

export function saveProgress(store: ProgressStore) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(store));
}
