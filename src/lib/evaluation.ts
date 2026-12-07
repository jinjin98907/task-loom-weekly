// 2026학년도 4학년 2학기 평가 계획 (브라우저 안전, 순수 로직)
export const EVALUATION_KEY = "teacher-evaluation-2026-2-grade4-v1";
export const EVALUATION_PLAN_KEY = "2026-2-grade4";

export const EVALUATION_SUBJECTS = [
  "국어", "사회", "도덕", "수학", "과학", "음악", "미술", "체육", "영어", "학교자율시간",
] as const;
export type EvaluationSubject = (typeof EVALUATION_SUBJECTS)[number];

export type EvaluationEntry = {
  id: string;
  subject: EvaluationSubject;
  unit: string;
  area: string;
  element: string;
  method: string;
  completed: boolean;
};

type FixedEntry = Omit<EvaluationEntry, "method" | "completed">;
const FIXED_ENTRIES: FixedEntry[] = [
  { id: "2026-2-g4-korean-1", subject: "국어", unit: "1. 비교하며 읽어요", area: "문학", element: "작품 속 세계와 현실 세계 비교하기" },
  { id: "2026-2-g4-korean-3", subject: "국어", unit: "3. 의견을 모아서", area: "쓰기", element: "대상에 대해 자신의 의견과 의견에 대한 이유에 대해 쓰기" },
  { id: "2026-2-g4-korean-4", subject: "국어", unit: "4. 책 속의 길을 따라", area: "읽기", element: "질문을 활용해 글을 읽고 읽기 과정 되돌아보기" },
  { id: "2026-2-g4-social-1", subject: "사회", unit: "1. 민주주의와 자치", area: "일반 사회", element: "학급 회의에 참여하여 민주적인 과정과 절차 지키기" },
  { id: "2026-2-g4-social-2", subject: "사회", unit: "2. 지역문제를 해결하고 지역을 알리는 노력", area: "지리", element: "우리 지역의 자랑거리를 조사하여 보고서 작성하기" },
  { id: "2026-2-g4-moral-5", subject: "도덕", unit: "5. 바람직한 디지털 사회", area: "사회·공동체와의 관계", element: "디지털 사회의 문제를 탐구하고 이해하기" },
  { id: "2026-2-g4-moral-7", subject: "도덕", unit: "7. 자연은 소중해요", area: "자연과의 관계", element: "자연과의 공생을 위한 구체적인 실천 계획을 세우기" },
  { id: "2026-2-g4-math-2", subject: "수학", unit: "2. 삼각형", area: "도형과 측정", element: "이등변삼각형과 정삼각형의 의미를 알고 분류하기" },
  { id: "2026-2-g4-math-5", subject: "수학", unit: "5. 꺾은선그래프", area: "자료와 가능성", element: "자료를 수집하고 정리하여 꺾은선그래프로 나타내고 해석하기" },
  { id: "2026-2-g4-science-2", subject: "과학", unit: "2. 생물과 환경", area: "생명", element: "생태계의 구성 요소를 생물 요소와 비생물 요소로 분류하기" },
  { id: "2026-2-g4-science-4", subject: "과학", unit: "4. 기후 변화와 우리 생활", area: "과학과 사회", element: "기후변화 현상에 가뭄, 폭설, 폭염, 한파, 홍수 등이 있음을 설명하기" },
  { id: "2026-2-g4-music-3", subject: "음악", unit: "3. 즐겨요, 음악의 재미", area: "연주", element: "바른 자세와 주법으로 리코더 연주하기" },
  { id: "2026-2-g4-music-4", subject: "음악", unit: "4. 나누어요, 음악의 기쁨", area: "감상", element: "음악적 특징을 파악하고 곡의 분위기를 그림으로 표현하기" },
  { id: "2026-2-g4-art-8", subject: "미술", unit: "8. 순간을 잡아요", area: "표현", element: "사진을 찍고 나의 생각 적어 보기" },
  { id: "2026-2-g4-art-13", subject: "미술", unit: "13. 우리가 함께한다면", area: "감상", element: "우리 반 작품 전시회 열기" },
  { id: "2026-2-g4-pe-1", subject: "체육", unit: "1. 운동 -2 운동 생활 습관", area: "운동", element: "줄넘기의 기본자세와 방법 알기" },
  { id: "2026-2-g4-pe-2", subject: "체육", unit: "2. 스포츠 -1 기술형 스포츠의 움직임 기술", area: "스포츠", element: "앞구르기의 자세 알아보기" },
  { id: "2026-2-g4-english-7", subject: "영어", unit: "7. What day is it today?", area: "표현", element: "요일을 묻고 답하기" },
  { id: "2026-2-g4-english-8", subject: "영어", unit: "8. Let's play badminton.", area: "이해", element: "운동을 제안하는 문장을 듣고 의미 이해하기" },
  { id: "2026-2-g4-school-world", subject: "학교자율시간", unit: "세계와 친해지기", area: "세계", element: "지구촌 문제를 탐구하고 나의 역할과 해결 방안 발표하기" },
  { id: "2026-2-g4-school-digital", subject: "학교자율시간", unit: "디지털 세상과 친해지기", area: "디지털", element: "온라인에서 신뢰할 수 있는 정보를 찾아 활용하기" },
];

export function createDefaultEvaluation(): EvaluationEntry[] {
  return FIXED_ENTRIES.map((entry) => ({ ...entry, method: "", completed: false }));
}

/** 저장된 입력값만 고정 항목에 결합한다. 항목 순서와 고유 ID는 항상 유지한다. */
export function normalizeEvaluation(raw: unknown): EvaluationEntry[] {
  const saved = new Map<string, { method?: unknown; completed?: unknown }>();
  if (Array.isArray(raw)) {
    for (const value of raw) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const item = value as { id?: unknown; method?: unknown; completed?: unknown };
      if (typeof item.id === "string" && !saved.has(item.id)) saved.set(item.id, item);
    }
  }
  return createDefaultEvaluation().map((entry) => {
    const old = saved.get(entry.id);
    return {
      ...entry,
      method: typeof old?.method === "string" ? old.method : "",
      completed: old?.completed === true,
    };
  });
}

export function loadEvaluation(storage: Pick<Storage, "getItem">): EvaluationEntry[] {
  try {
    const raw = storage.getItem(EVALUATION_KEY);
    return raw ? normalizeEvaluation(JSON.parse(raw)) : createDefaultEvaluation();
  } catch {
    return createDefaultEvaluation();
  }
}

export type EvaluationProgress = {
  total: number;
  completed: number;
  remaining: number;
  percent: number;
  bySubject: { subject: EvaluationSubject; completed: number; total: number }[];
};

export function evaluationProgress(entries: EvaluationEntry[]): EvaluationProgress {
  const completed = entries.filter((entry) => entry.completed).length;
  const total = entries.length;
  return {
    total,
    completed,
    remaining: total - completed,
    percent: total ? Math.round((completed / total) * 100) : 0,
    bySubject: EVALUATION_SUBJECTS.map((subject) => {
      const rows = entries.filter((entry) => entry.subject === subject);
      return { subject, completed: rows.filter((entry) => entry.completed).length, total: rows.length };
    }),
  };
}

/** 필터 후에도 기존 과목·항목 순서를 바꾸지 않고 미완료와 완료로 나눈다. */
export function partitionEvaluation(entries: EvaluationEntry[], subject: "전체" | EvaluationSubject) {
  const filtered = subject === "전체" ? entries : entries.filter((entry) => entry.subject === subject);
  return {
    pending: filtered.filter((entry) => !entry.completed),
    completed: filtered.filter((entry) => entry.completed),
  };
}

/** 주간 대시보드 과목 칸에 '평가'가 들어가면 진도 대신 평가 항목을 고른다 ("평가", "국어평가", "수학 평가"). */
export function isEvaluationSubject(text: string): boolean {
  return text.replace(/\s+/g, "").includes("평가");
}

/** 메모란에 자동으로 넣는 평가 안내 글 */
export function evaluationMemo(entry: EvaluationEntry): string {
  const head = `📝 [${entry.subject}] ${entry.element}`;
  return entry.method.trim() ? `${head}\n평가 방법: ${entry.method.trim()}` : head;
}

/** 이전에 자동으로 넣은 평가 글을 빼고 새 평가 글을 맨 앞에 넣는다. 교사가 직접 쓴 메모는 남긴다. */
export function applyEvaluationMemo(detail: string, prev: EvaluationEntry | undefined, next: EvaluationEntry | undefined): string {
  let rest = detail;
  if (prev) {
    const old = evaluationMemo(prev);
    if (rest.startsWith(old)) rest = rest.slice(old.length).replace(/^\n/, "");
  }
  if (!next) return rest;
  return rest ? `${evaluationMemo(next)}\n${rest}` : evaluationMemo(next);
}

export function setEvaluationCompleted(entries: EvaluationEntry[], id: string, completed: boolean): EvaluationEntry[] {
  return entries.map((entry) => (entry.id === id ? { ...entry, completed } : entry));
}

export function saveEvaluation(entries: EvaluationEntry[]) {
  const value = JSON.stringify(entries);
  localStorage.setItem(EVALUATION_KEY, value);
  try {
    window.dispatchEvent(new StorageEvent("storage", { key: EVALUATION_KEY, newValue: value }));
  } catch {
    /* 다음 자동 동기화 주기에 반영된다. */
  }
}
