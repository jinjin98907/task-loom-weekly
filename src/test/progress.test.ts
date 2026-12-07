import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KOREAN_2026_2_GRADE4 as KO } from "@/lib/curriculum/korean-2026-2-grade4";
import { assignProgress, matchSubject, parsePlanText, plansOf, renumber, setSlotLesson, toggleSkip, unitSummary, type Slot } from "@/lib/progress";

const plans = plansOf({});
const slots = (subjects: string[]): Slot[] => subjects.map((s, i) => ({ key: `k${i}`, subject: s }));
const label = (a: ReturnType<typeof assignProgress>[string] | undefined) => (a?.kind === "lesson" ? a.lesson.seq : a?.kind);

describe("국어 연간지도계획", () => {
  it("97차시가 단원 순서와 차시 수대로 등록된다", () => {
    expect(KO).toHaveLength(97);
    expect(unitSummary(KO)).toEqual([
      { unit: "<독서> 생각을 나누며 책을 읽어요", count: 10 },
      { unit: "1. 비교하며 읽어요", count: 14 },
      { unit: "2. 우리말 우리글", count: 14 },
      { unit: "3. 의견을 모아서", count: 13 },
      { unit: "<매체> 자료를 활용하여 발표해요", count: 10 },
      { unit: "4. 책 속의 길을 따라", count: 15 },
      { unit: "5. 오가는 마음", count: 13 },
      { unit: "6. 상상의 날개", count: 8 },
    ]);
    KO.forEach((l, i) => expect(l.seq).toBe(i + 1));
    expect(KO.find((l) => l.unit === "5. 오가는 마음" && l.lesson === 2)).toMatchObject({ topic: "온라인 대화의 특성 알기", total: 13, pages: "228~229" });
  });

  it("PDF 텍스트에서 같은 97차시를 추출한다", () => {
    const rows = parsePlanText(readFileSync("src/test/fixtures/korean-plan-pdfjs.txt", "utf8"));
    expect(rows).toHaveLength(97);
    expect(unitSummary(rows)).toEqual(unitSummary(KO));
    rows.forEach((r, i) => expect([r.lesson, r.total, r.pages, r.note, r.week]).toEqual([KO[i]!.lesson, KO[i]!.total, KO[i]!.pages, KO[i]!.note, KO[i]!.week]));
  });
});

describe("진도 배정", () => {
  it("같은 과목은 요일·교시와 관계없이 이어지고, 다른 과목은 따로 센다", () => {
    const a = assignProgress(slots(["국어", "수학", "국어(읽기)", "체육", "국어"]), plans);
    expect([label(a["k0"]), label(a["k1"]), label(a["k2"]), label(a["k4"])]).toEqual([1, "unregistered", 2, 3]);
  });

  it("한 칸을 앞으로 당기면 그 뒤 같은 과목만 따라 바뀌고 앞 수업은 그대로다", () => {
    const s = slots(["국어", "국어", "수학", "국어", "국어"]);
    let ov = setSlotLesson({}, s, "k1", "국어", 6); // 1, 6, -, 7, 8
    ov = setSlotLesson(ov, s, "k3", "국어", 20); // 뒤 칸 고정
    ov = setSlotLesson(ov, s, "k1", "국어", 5); // 다시 앞에서 조정 → 뒤 고정은 풀리고 이어짐
    const a = assignProgress(s, plans, ov);
    expect([label(a["k0"]), label(a["k1"]), label(a["k3"]), label(a["k4"])]).toEqual([1, 5, 6, 7]);
  });

  it("단원 마지막 차시 다음은 다음 단원 첫 차시다", () => {
    const s = slots(["국어", "국어"]);
    const a = assignProgress(s, plans, setSlotLesson({}, s, "k0", "국어", 10));
    expect(a["k1"]).toMatchObject({ kind: "lesson", lesson: { unit: "1. 비교하며 읽어요", lesson: 1 } });
  });

  it("수업 없음 칸은 차시를 쓰지 않고, 과목이 바뀐 칸의 조정은 적용되지 않는다", () => {
    const s = slots(["국어", "국어", "국어"]);
    const a = assignProgress(s, plans, toggleSkip({}, "k1", "국어"));
    expect([label(a["k0"]), label(a["k1"]), label(a["k2"])]).toEqual([1, "skip", 2]);
    const changed = slots(["국어", "행사", "국어"]);
    const b = assignProgress(changed, plans, setSlotLesson({}, s, "k1", "국어", 50));
    expect([label(b["k0"]), label(b["k2"])]).toEqual([1, 2]);
  });

  it("마지막 차시를 넘으면 차시를 만들지 않는다", () => {
    const s = slots(["국어", "국어"]);
    const a = assignProgress(s, plans, setSlotLesson({}, s, "k0", "국어", 97));
    expect([label(a["k0"]), label(a["k1"])]).toEqual([97, "done"]);
  });

  it("새로 등록한 과목 진도표도 연결되고 순번이 다시 매겨진다", () => {
    const math = renumber([
      { seq: 0, week: 0, period: "", unit: "1. 큰 수", topic: "a", lesson: 0, total: 0, pages: "", note: "" },
      { seq: 0, week: 0, period: "", unit: "1. 큰 수", topic: "b", lesson: 0, total: 0, pages: "", note: "" },
      { seq: 0, week: 0, period: "", unit: "2. 각도", topic: "c", lesson: 0, total: 0, pages: "", note: "" },
    ]);
    expect(math.map((l) => [l.seq, l.lesson, l.total])).toEqual([[1, 1, 2], [2, 2, 2], [3, 1, 1]]);
    const a = assignProgress(slots(["수학", "수학", "수학"]), plansOf({ plans: { 수학: math } }));
    expect(a["k2"]).toMatchObject({ kind: "lesson", lesson: { topic: "c" } });
  });

  it("약칭으로도 진도표가 연결된다", () => {
    const p = plansOf({ plans: { 수학: [{ seq: 1, week: 0, period: "", unit: "u", topic: "t", lesson: 1, total: 1, pages: "", note: "" }] } });
    expect(["국", "국1", "수(익)", "수학", "음"].map((t) => matchSubject(t, p))).toEqual(["국어", "국어", "수학", "수학", null]);
  });
});
