// 교과별 연간지도계획(원본)과 시간표 진도 배정 (browser-safe, pure helpers).
// 원본 차시 목록(plans)과 시간표 칸별 조정(overrides)은 분리해서 저장한다.
// 배정은 저장하지 않고 매번 계산한다: 학기 시간표를 날짜·교시 순으로 훑으며 과목별 다음 차시를 차례로 붙인다.
import { KOREAN_2026_2_GRADE4 } from "./curriculum/korean-2026-2-grade4";

export type Lesson = {
  seq: number; // 학기 전체 순번 (1부터 연속)
  week: number; // PDF 주차 (0 = 없음)
  period: string; // PDF 기간
  unit: string;
  topic: string;
  lesson: number; // 단원 내 차시
  total: number; // 단원 전체 차시
  pages: string;
  note: string;
};

/** 칸 하나의 조정: 그 과목 수업일 때만 적용된다. seq = 이 칸부터 이 차시로 이어감, skip = 차시를 쓰지 않음(행사·취소). */
export type SlotOverride = { subject: string; seq?: number; skip?: boolean };
export type ProgressStore = {
  plans?: Record<string, Lesson[]>;
  overrides?: Record<string, SlotOverride>;
};

export const PROGRESS_KEY = "teacher-progress-v1";
export const SEMESTER_START = "2026-08-19";
export const SEMESTER_END = "2027-02-28";
export const PROGRESS_SUBJECTS = ["국어", "수학", "사회", "과학", "도덕", "음악", "미술", "체육", "영어", "학교자율시간"] as const;
export const BUILTIN_PLANS: Record<string, Lesson[]> = { 국어: KOREAN_2026_2_GRADE4 };

export const slotKey = (date: string, period: number) => `${date}|${period}`;

export function normalizeProgress(v: unknown): ProgressStore {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const o = v as Record<string, unknown>;
  const out: ProgressStore = {};
  if (o["plans"] && typeof o["plans"] === "object") out.plans = o["plans"] as Record<string, Lesson[]>;
  if (o["overrides"] && typeof o["overrides"] === "object") out.overrides = o["overrides"] as Record<string, SlotOverride>;
  return out;
}

/** 내장 국어 진도표 + 사용자가 등록한 진도표 (같은 과목이면 사용자 등록본 우선) */
export function plansOf(store: ProgressStore): Record<string, Lesson[]> {
  const out: Record<string, Lesson[]> = { ...BUILTIN_PLANS };
  for (const [k, v] of Object.entries(store.plans ?? {})) if (Array.isArray(v) && v.length) out[k] = v;
  return out;
}

/** 시간표 과목 글자 → 등록된 진도표 과목 (정확히 같거나 과목명으로 시작: "국어(읽기)" → 국어) */
export function matchSubject(text: string, plans: Record<string, Lesson[]>): string | null {
  const t = text.trim().replace(/\s+/g, "");
  if (!t) return null;
  if (plans[t]) return t;
  const keys = Object.keys(plans).sort((a, b) => b.length - a.length);
  const hit = keys.find((k) => t.startsWith(k));
  if (hit) return hit;
  // 한 글자 약칭: "국", "국1", "수(익)" → 국어, 수학 …
  for (const [abbr, full] of Object.entries(SUBJECT_ALIASES)) if (plans[full] && t.startsWith(abbr)) return full;
  return null;
}

/** 초등 교과 약칭 → 정식 과목명 (정식 이름이 우선, 약칭은 그다음에 확인) */
export const SUBJECT_ALIASES: Record<string, string> = { 학자: "학교자율시간", 자율: "학교자율시간", 국: "국어", 수: "수학", 사: "사회", 과: "과학", 도: "도덕", 음: "음악", 미: "미술", 체: "체육", 영: "영어" };

export type Slot = { key: string; subject: string }; // subject = 시간표에 적힌 글자 그대로
export type Assignment =
  | { kind: "lesson"; subject: string; lesson: Lesson; index: number; count: number }
  | { kind: "skip"; subject: string }
  | { kind: "done"; subject: string; count: number } // 학기 차시를 모두 씀
  | { kind: "unregistered"; subject: string };

/** 날짜·교시 순으로 정렬된 칸들에 과목별 차시를 연속 배정한다. */
export function assignProgress(slots: Slot[], plans: Record<string, Lesson[]>, overrides: Record<string, SlotOverride> = {}): Record<string, Assignment> {
  const next: Record<string, number> = {};
  const out: Record<string, Assignment> = {};
  for (const s of slots) {
    if (!s.subject.trim()) continue;
    const subj = matchSubject(s.subject, plans);
    if (!subj) { out[s.key] = { kind: "unregistered", subject: s.subject.trim() }; continue; }
    const list = plans[subj]!;
    const ov = overrides[s.key];
    const own = ov && ov.subject === subj ? ov : undefined;
    if (own?.skip) { out[s.key] = { kind: "skip", subject: subj }; continue; }
    let idx = next[subj] ?? 0;
    if (own?.seq !== undefined) idx = Math.min(Math.max(own.seq - 1, 0), list.length - 1);
    if (idx >= list.length) { out[s.key] = { kind: "done", subject: subj, count: list.length }; continue; }
    out[s.key] = { kind: "lesson", subject: subj, lesson: list[idx]!, index: idx, count: list.length };
    next[subj] = idx + 1;
  }
  return out;
}

/**
 * 이 칸의 차시를 seq로 바꾼다. 이후 같은 과목의 차시 고정값은 지워서 뒤 수업이 이어서 따라오게 하고,
 * 이전 칸·다른 과목·수업 없음 표시는 그대로 둔다.
 */
export function setSlotLesson(overrides: Record<string, SlotOverride>, slots: Slot[], key: string, subject: string, seq: number): Record<string, SlotOverride> {
  const order = new Map(slots.map((s, i) => [s.key, i]));
  const at = order.get(key) ?? -1;
  const out: Record<string, SlotOverride> = {};
  for (const [k, v] of Object.entries(overrides)) {
    const i = order.get(k);
    if (v.subject === subject && v.seq !== undefined && !v.skip && i !== undefined && i > at) continue;
    out[k] = v;
  }
  out[key] = { subject, seq };
  return out;
}

/** 수업 없음(행사·취소) 켜기/끄기: 차시를 쓰지 않고 뒤 수업이 그 차시를 이어받는다. */
export function toggleSkip(overrides: Record<string, SlotOverride>, key: string, subject: string): Record<string, SlotOverride> {
  const out = { ...overrides };
  if (out[key]?.subject === subject && out[key]?.skip) delete out[key];
  else out[key] = { subject, skip: true };
  return out;
}

/** 단원 순서대로 묶은 차시 수 */
export function unitSummary(list: Lesson[]): { unit: string; count: number }[] {
  const out: { unit: string; count: number }[] = [];
  for (const l of list) {
    const last = out[out.length - 1];
    if (last && last.unit === l.unit) last.count++;
    else out.push({ unit: l.unit, count: 1 });
  }
  return out;
}

/** 편집 후 순번·단원 차시를 다시 매긴다 (단원이 바뀌면 단원 차시는 1부터, 순번은 연속). */
export function renumber(list: Lesson[]): Lesson[] {
  const counts = unitSummary(list);
  let ui = -1, n = 0, prev: string | null = null;
  return list.map((l, i) => {
    if (l.unit !== prev) { ui++; n = 0; prev = l.unit; }
    n++;
    return { ...l, seq: i + 1, lesson: n, total: counts[ui]!.count };
  });
}

/** 학기 수업일(월~금) 날짜 키 목록 */
export function semesterDays(start = SEMESTER_START, end = SEMESTER_END): string[] {
  const [y, m, d] = start.split("-").map(Number);
  const cur = new Date(y!, m! - 1, d!);
  const out: string[] = [];
  for (;;) {
    const k = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
    if (k > end) break;
    const dow = cur.getDay();
    if (dow >= 1 && dow <= 5) out.push(k);
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

// ---- PDF 텍스트 → 차시 목록 (첨부 국어 연간지도계획과 같은 표 구조) ----
const ROW = /^(.*?)\s*(\d+)\/(\d+)\s+(\d+(?:\s*~\s*\d+)?)\s*(【[^】]*】?)?\s*$/;
const WEEK = /^(\d+)\s+(\d+\.\d+\s*~\s*\d+\.\d+)$/;
const isUnit = (l: string) => /^<[^>]+>/.test(l) || /^\d+\.\s+\S/.test(l);
const joinText = (a: string, b: string) => (!a ? b : /^\S(\s|$)/.test(b) ? a + b : `${a} ${b}`);

export function parsePlanText(text: string): Lesson[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: Lesson[] = [];
  let unit = "", week = 0, period = "", buf = "", afterUnit = false;
  for (const l of lines) {
    if (/연간지도계획|학년도|^주기간|^▶|^\d+$|^】$/.test(l.replace(/\s/g, ""))) continue;
    const w = l.match(WEEK);
    if (w) { week = Number(w[1]); period = w[2]!.replace(/\s/g, ""); afterUnit = false; continue; }
    const m = l.match(ROW);
    if (m) {
      rows.push({ seq: rows.length + 1, week, period, unit, topic: joinText(buf, m[1]!.trim()), lesson: Number(m[2]), total: Number(m[3]), pages: m[4]!.replace(/\s/g, ""), note: (m[5] ?? "").replace(/[【】]/g, "").trim() });
      buf = ""; afterUnit = false; continue;
    }
    if (isUnit(l)) { unit = l; afterUnit = true; continue; }
    if (afterUnit && !buf && l.length <= 8 && !/\s/.test(l)) { unit = `${unit} ${l}`; continue; }
    afterUnit = false;
    const last = rows[rows.length - 1];
    if (!buf && last && /-\d+-$/.test(l) && !/-\d+-$/.test(last.topic)) { last.topic = joinText(last.topic, l); continue; }
    buf = joinText(buf, l);
  }
  return rows;
}
