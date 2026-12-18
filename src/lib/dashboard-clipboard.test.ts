import { describe, expect, it } from "vitest";
import { copyDay, pasteDay, pastePeriods, periodConflicts, todosFromPaste, type PeriodClip } from "./dashboard-clipboard";
import type { Todo } from "./day-data";

const none: PeriodClip = { subject: "", detail: "", evalId: "" };
const korean: PeriodClip = { subject: "국어", detail: "읽기\n준비물: 공책", evalId: "e1" };

describe("투두 여러 줄 붙여넣기", () => {
  it("줄마다 항목 하나로 나누고 빈 줄은 버린다", () => {
    expect(todosFromPaste("회의 자료\r\n\r\n가정통신문 배부\n")).toEqual([
      { text: "회의 자료", done: false }, { text: "가정통신문 배부", done: false },
    ]);
  });
  it("메모장의 목록·체크박스 기호는 떼고 완료 표시는 유지한다", () => {
    expect(todosFromPaste("- 우유 급식\n[x] 출석부\n  [ ] 안내장")).toEqual([
      { text: "우유 급식", done: false }, { text: "출석부", done: true }, { text: "안내장", done: false },
    ]);
  });
  it("한 줄은 일반 붙여넣기로 둔다", () => {
    expect(todosFromPaste("회의 자료")).toBeNull();
    expect(todosFromPaste("회의 자료\n")).toBeNull();
  });
});

describe("교시·하루 붙여넣기", () => {
  const todo: Todo = { id: "a", text: "준비물\n안내", done: true, tag: "important" };
  const source = { todos: [todo], times: [{ id: "b", text: "2시 회의", done: false }], notices: [], details: ["읽기\n준비물: 공책"], evals: ["e1"] };

  it("하루 복사는 체크사항·시간·안내사항과 6개 교시를 담는다", () => {
    const clip = copyDay(source, ["국어"]);
    expect(clip.todos).toEqual([todo]);
    expect(clip.periods).toHaveLength(6);
    expect(clip.periods[0]).toEqual(korean);
    expect(clip.periods[5]).toEqual(none);
  });
  it("목록은 기존 항목 뒤에 새 ID로 덧붙이고 내용·완료·태그를 유지한다", () => {
    const kept: Todo = { id: "z", text: "기존 업무", done: false };
    let n = 0;
    const next = pasteDay({ todos: [kept], times: [] as Todo[], notices: [] as Todo[] }, copyDay(source, ["국어"]), () => `n${n++}`);
    expect(next.todos).toEqual([kept, { ...todo, id: "n0" }]);
    expect(next.times).toEqual([{ id: "n1", text: "2시 회의", done: false }]);
    expect(source.todos).toEqual([todo]);
  });
  it("내용이 있는 교시만 바꾸고 빈 교시는 대상 내용을 남긴다", () => {
    const target = { todos: [], notices: [], details: ["기존 1", "기존 2", "", "", "", ""], evals: ["", "e9", "", "", "", ""] };
    const next = pastePeriods(target, [korean, none]);
    expect(next.details).toEqual(["읽기\n준비물: 공책", "기존 2", "", "", "", ""]);
    expect(next.evals).toEqual(["e1", "e9", "", "", "", ""]);
    expect(target.details[0]).toBe("기존 1");
  });
  it("다른 내용이 이미 있는 교시만 덮어쓰기로 센다", () => {
    expect(periodConflicts([korean, korean, korean, none], ["수학", "국어", "", "체육"], ["", "읽기\n준비물: 공책", "", ""])).toBe(1);
  });
  it("대상 교시의 다른 평가 선택도 덮어쓰기로 세고, 빈 교시는 묻지 않는다", () => {
    expect(periodConflicts([{ subject: "평가", detail: "", evalId: "" }], [""], [""], ["e9"])).toBe(1);
    expect(periodConflicts([korean], ["국어"], ["읽기\n준비물: 공책"], ["e1"])).toBe(0);
    expect(periodConflicts([korean], [""], [""], [""])).toBe(0);
  });
});
