import { describe, expect, it } from "vitest";
import { moveTodo, offsetTodoDate } from "./todo-move";
import type { Todo } from "./day-data";

const item: Todo = { id: "a", text: "준비물\n안내", done: true, tag: "important" };
const empty = () => ({ todos: [] as Todo[], notices: ["보존"], times: ["시간"], periods: ["국어"] });

describe("체크사항 날짜 이동", () => {
  it("내일은 원래 날짜에서 정확히 1일 뒤다", () => {
    expect(offsetTodoDate("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("다음 주는 원래 날짜에서 정확히 7일 뒤다", () => {
    expect(offsetTodoDate("2026-12-07", 7)).toBe("2026-12-14");
  });
  it("원본에서 제거하고 대상 목록 끝에 내용·완료·태그를 유지한다", () => {
    const other: Todo = { id: "b", text: "기존 업무", done: false };
    const store = { "2026-12-07": { ...empty(), todos: [item] }, "2026-12-08": { ...empty(), todos: [other] } };
    const next = moveTodo(store, "2026-12-07", "2026-12-08", "a", empty);
    expect(next["2026-12-07"]?.todos).toEqual([]);
    expect(next["2026-12-08"]?.todos).toEqual([other, item]);
    expect(store["2026-12-07"].todos).toEqual([item]);
  });
  it("시간과 안내사항 및 과목은 이동하지 않는다", () => {
    const store = { "2026-12-07": { ...empty(), todos: [item] } };
    const next = moveTodo(store, "2026-12-07", "2026-12-14", "a", empty);
    expect(next["2026-12-07"]?.notices).toEqual(["보존"]);
    expect(next["2026-12-07"]?.times).toEqual(["시간"]);
    expect(next["2026-12-07"]?.periods).toEqual(["국어"]);
    expect(next["2026-12-14"]?.todos).toEqual([item]);
  });
  it("같은 날짜나 없는 항목, 잘못된 날짜는 바꾸지 않는다", () => {
    const store = { "2026-12-07": { ...empty(), todos: [item] } };
    expect(moveTodo(store, "2026-12-07", "2026-12-07", "a", empty)).toBe(store);
    expect(moveTodo(store, "2026-12-07", "2026-12-08", "missing", empty)).toBe(store);
    expect(moveTodo(store, "2026-12-07", "2026-02-30", "a", empty)).toBe(store);
  });
});