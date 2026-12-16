import { describe, expect, it } from "vitest";
import { dashboardWeeks } from "./dashboard-view";

const monday = new Date(2026, 11, 28);
const day = new Date(2026, 11, 30);
describe("모바일 대시보드 보기", () => {
  it("하루 보기는 선택 날짜 하나만 표시한다", () => {
    expect(dashboardWeeks(monday, day, true, "day", false)).toEqual([[day]]);
  });
  it("주간 보기는 월~금 한 주이며 연도를 넘겨도 날짜가 이어진다", () => {
    const weeks = dashboardWeeks(monday, day, true, "week", false);
    expect(weeks).toHaveLength(1);
    expect(weeks[0]?.map((d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()])).toEqual([
      [2026, 12, 28], [2026, 12, 29], [2026, 12, 30], [2026, 12, 31], [2027, 1, 1],
    ]);
  });
  it("주말 보기는 토요일과 일요일을 추가한다", () => {
    const dates = dashboardWeeks(monday, day, true, "week", true)[0];
    expect(dates?.map((d) => d.getDay())).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });
  it("PC는 모바일 보기 선택과 무관하게 기존 4주를 표시한다", () => {
    expect(dashboardWeeks(monday, day, false, "day", false).map((w) => w.length)).toEqual([5, 5, 5, 5]);
  });
});