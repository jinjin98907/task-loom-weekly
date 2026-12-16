import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { EVALUATION_PLAN_KEY } from "@/lib/evaluation";
import { stripAttendance } from "@/lib/attendance-storage/model";

/** 클라우드(user_data 테이블)에서 로그인 사용자의 동기화 데이터를 읽어온다. */
export type PullResult = {
  dashboard: Json | null;
  dashboardAt: string | null;
  yearly: Json | null;
  yearlyAt: string | null;
  rules: Json | null;
  rulesAt: string | null;
  myClass: number | null;
  myClassAt: string | null;
  memo: Json | null;
  memoAt: string | null;
  evaluation: Json | null;
  evaluationAt: string | null;
  progress: Json | null;
  progressAt: string | null;
};

const EMPTY_PULL: PullResult = {
  dashboard: null,
  dashboardAt: null,
  yearly: null,
  yearlyAt: null,
  rules: null,
  rulesAt: null,
  myClass: null,
  myClassAt: null,
  memo: null,
  memoAt: null,
  evaluation: null,
  evaluationAt: null,
  progress: null,
  progressAt: null,
};

export const pullSyncData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PullResult> => {
    const { data, error } = await context.supabase
      .from("user_data")
      .select("yearly, yearly_at, rules, rules_at, my_class, my_class_at, memo, memo_at, progress, progress_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(`Sync read failed: ${error.message}`);
    const { data: safeDashboard, error: dashboardError } = await context.supabase.rpc("read_dashboard_without_attendance");
    if (dashboardError) throw new Error("Dashboard sync read failed");
    const safe = safeDashboard as { dashboard?: Json; dashboardAt?: string } | null;
    const { data: evaluationData, error: evaluationError } = await context.supabase
      .from("evaluation_plans")
      .select("entries, updated_at")
      .eq("user_id", context.userId)
      .eq("plan_key", EVALUATION_PLAN_KEY)
      .maybeSingle();
    if (evaluationError) throw new Error(`Evaluation sync read failed: ${evaluationError.message}`);
    const evaluation = (evaluationData?.entries as Json | null) ?? null;
    const evaluationAt = evaluationData?.updated_at ?? null;
    if (!data) return { ...EMPTY_PULL, evaluation, evaluationAt };
    return {
      dashboard: safe?.dashboard ?? null,
      dashboardAt: safe?.dashboardAt ?? null,
      yearly: (data["yearly"] as Json) ?? null,
      yearlyAt: (data["yearly_at"] as string | null) ?? null,
      rules: (data["rules"] as Json) ?? null,
      rulesAt: (data["rules_at"] as string | null) ?? null,
      myClass: (data["my_class"] as number | null) ?? null,
      myClassAt: (data["my_class_at"] as string | null) ?? null,
      memo: (data["memo"] as Json) ?? null,
      memoAt: (data["memo_at"] as string | null) ?? null,
      progress: (data["progress"] as Json) ?? null,
      progressAt: (data["progress_at"] as string | null) ?? null,
      evaluation,
      evaluationAt,
    };
  });

export type SyncStamps = {
  owner: string;
  dashboardAt: string | null;
  yearlyAt: string | null;
  rulesAt: string | null;
  myClassAt: string | null;
  memoAt: string | null;
  evaluationAt: string | null;
  progressAt: string | null;
};

/** 자료 본문 없이 저장소별 마지막 수정 시각만 읽는다 (주기 확인용 — 가볍고 빠르다). */
export const pullSyncStamps = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SyncStamps> => {
    const { data, error } = await context.supabase
      .from("user_data")
      .select("dashboard_at, yearly_at, rules_at, my_class_at, memo_at, progress_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Sync status read failed");
    const { data: evaluationData, error: evaluationError } = await context.supabase
      .from("evaluation_plans")
      .select("updated_at")
      .eq("user_id", context.userId)
      .eq("plan_key", EVALUATION_PLAN_KEY)
      .maybeSingle();
    if (evaluationError) throw new Error("Evaluation sync status read failed");
    return {
      // The verified bearer subject: the browser compares it with its session before touching local data.
      owner: context.userId,
      dashboardAt: data?.dashboard_at ?? null,
      yearlyAt: data?.yearly_at ?? null,
      rulesAt: data?.rules_at ?? null,
      myClassAt: data?.my_class_at ?? null,
      memoAt: data?.memo_at ?? null,
      progressAt: data?.progress_at ?? null,
      evaluationAt: evaluationData?.updated_at ?? null,
    };
  });

/** 바뀐 저장소만 클라우드에 올린다 (마지막-쓰기-우선). */
export const pushSyncData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new Error("Invalid sync payload");
    }
    const d = input as Record<string, unknown>;
    if (typeof d["expectedUserId"] !== "string" || !d["expectedUserId"]) throw new Error("Missing sync owner");
    const out: { expectedUserId: string; dashboard?: unknown; yearly?: unknown; rules?: unknown; myClass?: number; memo?: unknown; evaluation?: unknown; progress?: unknown } = {
      expectedUserId: d["expectedUserId"],
    };
    if (d["dashboard"] !== undefined) {
      if (d["dashboard"] === null || typeof d["dashboard"] !== "object" || Array.isArray(d["dashboard"])) throw new Error("Invalid dashboard");
      out.dashboard = stripAttendance(d["dashboard"]);
    }
    if (d["yearly"] !== undefined) {
      if (d["yearly"] === null || typeof d["yearly"] !== "object" || Array.isArray(d["yearly"])) throw new Error("Invalid yearly");
      out.yearly = d["yearly"];
    }
    if (d["rules"] !== undefined) {
      if (!Array.isArray(d["rules"])) throw new Error("Invalid rules");
      out.rules = d["rules"];
    }
    if (d["memo"] !== undefined) {
      if (!Array.isArray(d["memo"])) throw new Error("Invalid memo");
      out.memo = d["memo"];
    }
    if (d["evaluation"] !== undefined) {
      if (!Array.isArray(d["evaluation"])) throw new Error("Invalid evaluation");
      out.evaluation = d["evaluation"];
    }
    if (d["progress"] !== undefined) {
      if (d["progress"] === null || typeof d["progress"] !== "object" || Array.isArray(d["progress"])) throw new Error("Invalid progress");
      out.progress = d["progress"];
    }
    if (d["myClass"] !== undefined) {
      const n = Number(d["myClass"]);
      if (!Number.isInteger(n) || n < 0 || n > 2) throw new Error("Invalid myClass");
      out.myClass = n;
    }
    return out;
  })
  .handler(async ({ data, context }) => {
    if (data.expectedUserId !== context.userId) throw new Error("Sync account changed; retry for the current user");
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { user_id: context.userId, updated_at: now };
    if (data.dashboard !== undefined) {
      const { error: dashboardError } = await context.supabase.rpc("write_dashboard_without_attendance", { payload: data.dashboard as Json });
      if (dashboardError) throw new Error("Dashboard sync write failed");
    }
    if (data.yearly !== undefined) {
      patch["yearly"] = data.yearly;
      patch["yearly_at"] = now;
    }
    if (data.rules !== undefined) {
      patch["rules"] = data.rules;
      patch["rules_at"] = now;
    }
    if (data.myClass !== undefined) {
      patch["my_class"] = data.myClass;
      patch["my_class_at"] = now;
    }
    if (data.memo !== undefined) {
      patch["memo"] = data.memo;
      patch["memo_at"] = now;
    }
    if (data.progress !== undefined) {
      patch["progress"] = data.progress;
      patch["progress_at"] = now;
    }
    const { error } = await context.supabase
      .from("user_data")
      .upsert(patch as unknown as Database["public"]["Tables"]["user_data"]["Insert"]);
    if (error) throw new Error(`Sync write failed: ${error.message}`);
    if (data.evaluation !== undefined) {
      const { error: evaluationError } = await context.supabase
        .from("evaluation_plans")
        .upsert({ user_id: context.userId, plan_key: EVALUATION_PLAN_KEY, entries: data.evaluation as Json[], updated_at: now });
      if (evaluationError) throw new Error(`Evaluation sync write failed: ${evaluationError.message}`);
    }
    return { ok: true };
  });
