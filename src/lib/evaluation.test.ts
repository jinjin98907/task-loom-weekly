import { describe, expect, it } from "vitest";
import {
  createDefaultEvaluation,
  evaluationProgress,
  loadEvaluation,
  normalizeEvaluation,
  partitionEvaluation,
} from "./evaluation";

const memoryStorage = (values: Record<string, string>) => ({ getItem: (key: string) => values[key] ?? null });

describe("evaluation plan catalog", () => {
  it("registers exactly 21 independent entries with blank methods and incomplete states", () => {
    const entries = createDefaultEvaluation();
    expect(entries).toHaveLength(21);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(21);
    expect(entries.every((entry) => entry.method === "" && !entry.completed)).toBe(true);
  });

  it("keeps the supplied first and last assessment text unchanged", () => {
    const entries = createDefaultEvaluation();
    expect(entries[0]).toMatchObject({ subject: "국어", unit: "1. 비교하며 읽어요", area: "문학", element: "작품 속 세계와 현실 세계 비교하기" });
    expect(entries[20]).toMatchObject({ subject: "학교자율시간", unit: "디지털 세상과 친해지기", area: "디지털", element: "온라인에서 신뢰할 수 있는 정보를 찾아 활용하기" });
  });

  it("restores each saved method and completion state by stable ID without duplicating entries", () => {
    const first = createDefaultEvaluation()[0]!;
    const saved = [{ ...first, method: "관찰 평가\n일화 기록", completed: true }, first];
    const restored = normalizeEvaluation(saved);
    expect(restored).toHaveLength(21);
    expect(restored[0]).toMatchObject({ method: "관찰 평가\n일화 기록", completed: true });
    expect(restored[1]?.completed).toBe(false);
  });

  it("loads saved edits after a reload", () => {
    const entries = createDefaultEvaluation();
    entries[3] = { ...entries[3]!, method: "학급 회의 관찰", completed: true };
    const storage = memoryStorage({ "teacher-evaluation-2026-2-grade4-v1": JSON.stringify(entries) });
    expect(loadEvaluation(storage)[3]).toMatchObject({ method: "학급 회의 관찰", completed: true });
  });
});

describe("evaluation progress and ordering", () => {
  it("calculates the requested 8 of 21 example as 13 remaining and 38 percent", () => {
    const entries = createDefaultEvaluation().map((entry, index) => ({ ...entry, completed: index < 8 }));
    expect(evaluationProgress(entries)).toMatchObject({ total: 21, completed: 8, remaining: 13, percent: 38 });
  });

  it("reports subject progress independently", () => {
    const entries = createDefaultEvaluation().map((entry, index) => ({ ...entry, completed: index === 0 || index === 3 || index === 4 }));
    const progress = evaluationProgress(entries);
    expect(progress.bySubject.find((row) => row.subject === "국어")).toEqual({ subject: "국어", completed: 1, total: 3 });
    expect(progress.bySubject.find((row) => row.subject === "사회")).toEqual({ subject: "사회", completed: 2, total: 2 });
    expect(progress.bySubject.find((row) => row.subject === "도덕")).toEqual({ subject: "도덕", completed: 0, total: 2 });
  });

  it("moves completed entries down and restores them without changing catalog order", () => {
    const entries = createDefaultEvaluation();
    entries[1] = { ...entries[1]!, completed: true };
    const partitioned = partitionEvaluation(entries, "국어");
    expect(partitioned.pending.map((entry) => entry.unit)).toEqual(["1. 비교하며 읽어요", "4. 책 속의 길을 따라"]);
    expect(partitioned.completed.map((entry) => entry.unit)).toEqual(["3. 의견을 모아서"]);
    entries[1] = { ...entries[1]!, completed: false };
    expect(partitionEvaluation(entries, "국어").pending.map((entry) => entry.unit)).toEqual(["1. 비교하며 읽어요", "3. 의견을 모아서", "4. 책 속의 길을 따라"]);
  });

  it("filters only the selected subject while preserving independent completion", () => {
    const entries = createDefaultEvaluation().map((entry) => ({ ...entry, completed: entry.subject === "수학" && entry.unit === "2. 삼각형" }));
    const result = partitionEvaluation(entries, "수학");
    expect(result.pending.map((entry) => entry.unit)).toEqual(["5. 꺾은선그래프"]);
    expect(result.completed.map((entry) => entry.unit)).toEqual(["2. 삼각형"]);
  });
});

describe("주간 대시보드 평가 연동", () => {
  it("과목에 '평가'가 있으면 평가 칸으로 본다", async () => {
    const m = await import("./evaluation");
    expect(m.isEvaluationSubject("평가")).toBe(true);
    expect(m.isEvaluationSubject("국어 평가")).toBe(true);
    expect(m.isEvaluationSubject("국어")).toBe(false);
  });
  it("평가를 바꾸면 이전 자동 글만 바꾸고 직접 쓴 메모는 남긴다", async () => {
    const m = await import("./evaluation");
    const [a, b] = m.createDefaultEvaluation().map((e) => ({ ...e, method: "관찰" }));
    const first = m.applyEvaluationMemo("준비물: 활동지", undefined, a);
    expect(first).toBe(`📝 [${a!.subject}] ${a!.element}\n평가 방법: 관찰\n준비물: 활동지`);
    expect(m.applyEvaluationMemo(first, a, b)).toBe(`${m.evaluationMemo(b!)}\n준비물: 활동지`);
    expect(m.applyEvaluationMemo(first, a, undefined)).toBe("준비물: 활동지");
  });
  it("완료 체크는 해당 항목만 바꾼다", async () => {
    const m = await import("./evaluation");
    const list = m.createDefaultEvaluation();
    const next = m.setEvaluationCompleted(list, list[0]!.id, true);
    expect(next.filter((e) => e.completed).map((e) => e.id)).toEqual([list[0]!.id]);
  });
});
