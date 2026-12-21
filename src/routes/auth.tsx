import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AppTabs } from "@/components/AppTabs";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/CloudSync";
import { syncNow } from "@/lib/cloud-sync-client";
import { skipsSignIn } from "@/lib/session-keep";
import { releaseLocalOwner, notifyLocalOwnerChange } from "@/lib/cloud-local-owner";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { account?: boolean } =>
    search["account"] === true || search["account"] === "true" ? { account: true } : {},
  head: () => ({
    meta: [
      { title: "로그인 · 데이터 동기화 | 우리반 대시보드" },
      { name: "description", content: "구글, 라블, 이메일 계정으로 로그인해 업무·출결·시간표 데이터를 기기 간에 동기화하세요." },
      { property: "og:title", content: "로그인 | 우리반 대시보드" },
      { property: "og:description", content: "로그인하면 대시보드 데이터가 클라우드에 저장되고 다른 기기에서도 같은 데이터를 볼 수 있어요." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, loading } = useAccount();
  const { account } = Route.useSearch();
  const signedInEmail = user?.email ?? null;
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  // 유효한 로그인 세션이 있으면 로그인 화면을 건너뛰고 대시보드로 간다.
  const skip = skipsSignIn(Boolean(user), loading, account === true);
  useEffect(() => {
    if (skip && !busy) void navigate({ to: "/", replace: true });
  }, [skip, busy, navigate]);

  const afterAuth = async () => {
    try {
      await syncNow(); // 로그인 즉시 로컬 ↔ 클라우드 한 번 맞추고 이동
    } catch {}
    await navigate({ to: "/" });
  };

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setMsg({ kind: "error", text: "이메일이나 비밀번호를 확인해 주세요." });
        return;
      }
      if (data.session) await afterAuth();
    } catch {
      setMsg({ kind: "error", text: "로그인에 실패했어요. 잠시 후 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  };

  const signUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) {
        setMsg({
          kind: "error",
          text: /already/i.test(error.message)
            ? "이미 가입된 이메일이에요. 로그인해 주세요."
            : "가입에 실패했어요. 잠시 후 다시 시도해 주세요.",
        });
        return;
      }
      if (data.session) {
        await afterAuth();
        return;
      }
      setMsg({ kind: "info", text: "확인 링크를 이메일로 보냈어요. 메일에서 확인한 뒤 로그인해 주세요." });
    } catch {
      setMsg({ kind: "error", text: "가입에 실패했어요. 잠시 후 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  };

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setMsg(error
        ? { kind: "error", text: "재설정 메일을 요청하지 못했어요. 잠시 후 다시 시도해 주세요." }
        : { kind: "info", text: "가입된 이메일이라면 재설정 링크가 발송됩니다. 받은편지함과 스팸함을 확인하고, 링크를 열어 새 비밀번호를 설정해 주세요." });
    } catch {
      setMsg({ kind: "error", text: "재설정 메일을 요청하지 못했어요. 인터넷 연결을 확인해 주세요." });
    } finally { setBusy(false); }
  };

  const oauth = async (provider: "google" | "lovable") => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const { lovable } = await import("@/integrations/lovable");
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
      if (result.error) {
        setMsg({ kind: "error", text: "로그인에 실패했어요. 다시 시도해 주세요." });
        return;
      }
      if (result.redirected) return; // 브라우저가 로그인 화면으로 이동 중
      await afterAuth();
    } catch {
      setMsg({ kind: "error", text: "로그인에 실패했어요. 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      await queryClient.cancelQueries();
      queryClient.clear();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      if (releaseLocalOwner(localStorage)) notifyLocalOwnerChange();
      setPassword("");
      setEmail("");
      await navigate({ to: "/auth", replace: true });
      setMsg({
        kind: "info",
        text: "로그아웃했어요. 이 계정의 기록은 화면에서 숨겨지고, 다시 로그인하면 그대로 돌아와요.",
      });
    } catch {
      setMsg({ kind: "error", text: "로그아웃하지 못했어요. 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    "w-full rounded-lg border border-sky-mid bg-card px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="min-h-screen bg-background p-6">
      <AppTabs />
      <div className="mx-auto mt-10 w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm">
        {loading || skip ? (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground">로그인 상태를 확인하고 있어요…</p>
        ) : signedInEmail ? (
          <div className="space-y-4 text-center">
            <h1 className="font-display text-2xl text-foreground">☁️ 동기화 켜짐</h1>
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-secondary-foreground">{signedInEmail}</span> 계정으로 로그인 중이에요.
              이 기기의 대시보드 데이터가 클라우드에 자동 저장되고, 다른 기기에서도 같은 데이터를 볼 수 있어요.
            </p>
            <div className="flex justify-center gap-2">
              <Button
                onClick={() => navigate({ to: "/" })}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                대시보드로 가기
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={signOut}
                className="rounded-lg border border-sky-mid bg-sky-soft px-4 py-2 text-sm font-semibold text-secondary-foreground transition hover:bg-sky-mid"
              >
                로그아웃
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center">
              <h1 className="font-display text-2xl text-foreground">{mode === "forgot" ? "비밀번호 재설정" : "☁️ 로그인"}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {mode === "forgot" ? "가입한 이메일을 입력하면 새 비밀번호를 설정할 링크를 보내드려요." : "로그인하면 이 기기의 데이터가 클라우드에 저장되고, 다른 기기·브라우저에서도 같은 데이터를 쓸 수 있어요."}
              </p>
            </div>

            <div className="space-y-2">
              <Button
                variant="secondary"
                onClick={() => oauth("google")}
                disabled={busy}
                className="w-full rounded-lg border border-sky-mid bg-sky-soft px-4 py-2.5 text-sm font-semibold text-secondary-foreground transition hover:bg-sky-mid disabled:opacity-60"
              >
                Google로 계속하기
              </Button>
              <Button
                variant="secondary"
                onClick={() => oauth("lovable")}
                disabled={busy}
                className="w-full rounded-lg border border-sky-mid bg-sky-soft px-4 py-2.5 text-sm font-semibold text-secondary-foreground transition hover:bg-sky-mid disabled:opacity-60"
              >
                Lovable로 계속하기
              </Button>
            </div>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              또는 이메일로
              <span className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={mode === "forgot" ? requestReset : mode === "signin" ? signIn : signUp} className="space-y-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="이메일"
                aria-label="이메일"
                autoComplete="email"
                className={inputCls}
              />
              {mode !== "forgot" && <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호 (6자 이상)"
                aria-label="비밀번호"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                className={inputCls}
              />}
              <Button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                {busy ? "잠시만요…" : mode === "forgot" ? "재설정 링크 보내기" : mode === "signin" ? "로그인" : "회원가입"}
              </Button>
            </form>

            {mode === "signin" && <Button variant="link" className="h-auto p-0 text-sm" disabled={busy} onClick={() => { setMode("forgot"); setPassword(""); setMsg(null); }}>비밀번호를 잊으셨나요?</Button>}

            <p className="text-center text-xs text-muted-foreground">
              {mode === "forgot" ? "" : mode === "signin" ? "계정이 없나요? " : "이미 계정이 있나요? "}
              <Button
                variant="link"
                className="h-auto p-0 font-semibold"
                type="button"
                onClick={() => {
                  setMode(mode === "signin" ? "signup" : "signin");
                  setMsg(null);
                }}
              >
                {mode === "signin" ? "회원가입" : "로그인"}
              </Button>
            </p>
          </div>
        )}

        {msg && (
          <p role={msg.kind === "error" ? "alert" : "status"} className={`mt-4 rounded-lg px-3 py-2 text-sm ${msg.kind === "error" ? "bg-sky-soft text-destructive" : "bg-sky-soft text-secondary-foreground"}`}>
            {msg.text}
          </p>
        )}
      </div>
    </div>
  );
}
