import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: (validate: (input: unknown) => unknown) => {
        chain.validate = validate;
        return chain;
      },
      validate: (input: unknown): unknown => input,
      handler: (handler: (args: unknown) => unknown) =>
        (args: { data?: unknown; context: unknown }) => handler({ ...args, data: chain.validate(args.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { pullSyncData, pullSyncStamps, pushSyncData } from "./cloud-sync.functions";

const maybeSingle = vi.fn();
const eq = vi.fn();
const upsert = vi.fn();
const from = vi.fn(() => ({ select: () => ({ eq }), upsert }));
const rpc = vi.fn();
const context = { userId: "owner-a", supabase: { from, rpc } };
// Invoke the actual handlers through a test-only builder, without importing router/server runtime.
const read = pullSyncData as unknown as (input: { context: typeof context }) => Promise<unknown>;
const write = pushSyncData as unknown as (input: { data: unknown; context: typeof context }) => Promise<unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  maybeSingle.mockResolvedValue({ data: null, error: null });
  eq.mockReturnValue({ eq, maybeSingle });
  upsert.mockResolvedValue({ error: null });
  rpc.mockResolvedValue({ data: null, error: null });
});

describe("server sync ownership", () => {
  it("reads only the verified caller's own row", async () => {
    await read({ context });
    expect(eq).toHaveBeenCalledWith("user_id", "owner-a");
  });
  it("writes the verified owner, never a caller-supplied user_id", async () => {
    await write({ context, data: { expectedUserId: "owner-a", user_id: "owner-b", dashboard: { lesson: "math" } } });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "owner-a" }));
    expect(rpc).toHaveBeenCalledWith("write_dashboard_without_attendance", { payload: { lesson: "math" } });
  });
  it("writes evaluation entries only to the verified owner's private plan", async () => {
    const entries = [{ id: "2026-2-g4-korean-1", method: "관찰 평가", completed: true }];
    await write({ context, data: { expectedUserId: "owner-a", evaluation: entries } });
    expect(from).toHaveBeenCalledWith("evaluation_plans");
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "owner-a", plan_key: "2026-2-grade4", entries }));
  });
  it("rejects malformed evaluation data before writing it", () => {
    expect(() => write({ context, data: { expectedUserId: "owner-a", evaluation: {} } })).toThrow("Invalid evaluation");
    expect(from).not.toHaveBeenCalled();
  });
  it("rejects a stale other-account upload before accessing the database", async () => {
    await expect(write({ context, data: { expectedUserId: "owner-b", dashboard: { private: true } } })).rejects.toThrow("Sync account changed");
    expect(from).not.toHaveBeenCalled();
  });
});
describe("가벼운 동기화 시각 확인", () => {
  const stamps = pullSyncStamps as unknown as (input: { context: typeof context }) => Promise<Record<string, unknown>>;
  it("검증된 계정과 수정 시각만 돌려주고 자료 본문은 담지 않는다", async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: { dashboard_at: "2026-12-01T00:00:00Z", yearly_at: "2026-12-02T00:00:00Z", rules_at: null, my_class_at: null, memo_at: null, progress_at: null }, error: null })
      .mockResolvedValueOnce({ data: { updated_at: "2026-12-03T00:00:00Z" }, error: null });
    const result = await stamps({ context });
    expect(result).toEqual({
      owner: "owner-a", dashboardAt: "2026-12-01T00:00:00Z", yearlyAt: "2026-12-02T00:00:00Z", rulesAt: null,
      myClassAt: null, memoAt: null, progressAt: null, evaluationAt: "2026-12-03T00:00:00Z",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("저장된 자료가 없으면 모든 시각이 비어 있다", async () => {
    const result = await stamps({ context });
    expect(result["owner"]).toBe("owner-a");
    expect(Object.entries(result).filter(([k]) => k !== "owner").every(([, v]) => v === null)).toBe(true);
  });
});
