import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAccount } from "@/components/CloudSync";
import { Button } from "@/components/ui/button";
import { passwordResetError } from "@/lib/password-reset";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [
    { title: "비밀번호 재설정 | 우리반 대시보드" },
    { name: "description", content: "이메일로 받은 안전한 재설정 링크로 새 비밀번호를 설정하세요." },
    { property: "og:title", content: "비밀번호 재설정 | 우리반 대시보드" },
    { property: "og:description", content: "우리반 대시보드 계정의 새 비밀번호를 설정하세요." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { user, loading, recovery, finishRecovery } = useAccount();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !user || !recovery) return;
    const validation = passwordResetError(password, confirmation);
    setError(validation);
    if (validation) return;
    setBusy(true);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError("비밀번호를 변경하지 못했어요. 이전과 다른 비밀번호를 사용하고, 계속 실패하면 새 재설정 링크를 요청해 주세요.");
      } else {
        finishRecovery();
        setPassword(""); setConfirmation(""); setDone(true);
      }
    } catch { setError("비밀번호를 변경하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요."); }
    finally { setBusy(false); }
  };
  const inputCls = "w-full rounded-lg border border-sky-mid bg-card px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";
  return <main className="min-h-screen bg-background p-6">
    <section className="mx-auto mt-10 w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
      <h1 className="font-display text-2xl">새 비밀번호 설정</h1>
      {loading ? <p role="status">재설정 링크를 확인하고 있어요…</p> : done ? <p role="status">비밀번호를 변경했어요. 다른 기기에서도 새 비밀번호로 로그인해 주세요.</p> : !user || !recovery ? <p role="alert">재설정 링크가 없거나 만료되었어요. 로그인 화면에서 새 링크를 요청해 주세요.</p> : <>
        <p className="text-sm text-muted-foreground">새 비밀번호를 두 번 입력해 주세요. 기존 업무 자료는 그대로 유지됩니다.</p>
        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1 text-sm">새 비밀번호<input className={inputCls} type="password" autoComplete="new-password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} /></label>
          <label className="block space-y-1 text-sm">새 비밀번호 확인<input className={inputCls} type="password" autoComplete="new-password" required minLength={6} value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
          <Button type="submit" disabled={busy} className="w-full">{busy ? "변경 중…" : "비밀번호 변경"}</Button>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </>}
      <Link to={done ? "/" : "/auth"} className="block text-sm font-semibold text-secondary-foreground underline">{done ? "대시보드로 가기" : "로그인 화면으로"}</Link>
    </section>
  </main>;
}