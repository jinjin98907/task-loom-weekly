import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { startSyncLoop } from "@/lib/cloud-sync-client";
import { prepareLocalOwner, releaseLocalOwner, notifyLocalOwnerChange, OWNER_KEY } from "@/lib/cloud-local-owner";
import { keepsSavedSession } from "@/lib/session-keep";
import { RECOVERY_KEY, recoveryFingerprint, validRecoveryProof } from "@/lib/password-reset";

const AccountContext = createContext<{ user: User | null; loading: boolean; recovery: boolean; finishRecovery: () => void }>({ user: null, loading: true, recovery: false, finishRecovery: () => {} });
export const useAccount = () => useContext(AccountContext);

/** One root subscriber owns session state, account isolation and the offline mirror loop. */
export function CloudSync({ children }: { children: ReactNode }) {
  const [recovery, setRecovery] = useState(false);
  const [account, setAccount] = useState<{ user: User | null; loading: boolean }>({ user: null, loading: true });
  const queryClient = useQueryClient();
  const router = useRouter();
  const finishRecovery = () => {
    sessionStorage.removeItem(RECOVERY_KEY);
    setRecovery(false);
  };
  useEffect(() => {
    let active = true;
    let revision = 0;
    let stopLoop = () => {};
    let unsubscribe = () => {};
    import("@/integrations/supabase/client").then(({ supabase }) => {
      const refresh = async () => {
        const ticket = ++revision;
        const { data, error } = await supabase.auth.getUser();
        if (!active || ticket !== revision) return;
        const failure = { offline: !navigator.onLine, retryable: error?.name === "AuthRetryableFetchError" };
        if (error && (failure.offline || failure.retryable)) {
          const { data: saved } = await supabase.auth.getSession();
          if (!active || ticket !== revision) return;
          // An unreachable server keeps only the same previously verified account's local mirror.
          const offlineUser = saved.session?.user;
          if (offlineUser && keepsSavedSession(failure, offlineUser.id, localStorage.getItem(OWNER_KEY))) { setAccount({ user: offlineUser, loading: false }); return; }
        }
        const user = error ? null : data.user;
        let validRecovery = false;
        if (user) {
          const { data: saved } = await supabase.auth.getSession();
          try {
            const proof: unknown = JSON.parse(sessionStorage.getItem(RECOVERY_KEY) ?? "null");
            if (saved.session) validRecovery = validRecoveryProof(proof, user.id, await recoveryFingerprint(saved.session.access_token), Date.now());
          } catch { /* Missing or inaccessible proof never grants recovery UI. */ }
        }
        if (!active || ticket !== revision) return;
        setRecovery(validRecovery);
        if (!validRecovery) sessionStorage.removeItem(RECOVERY_KEY);
        if (user) {
          if (prepareLocalOwner(localStorage, user.id)) notifyLocalOwnerChange();
        } else if (releaseLocalOwner(localStorage)) notifyLocalOwnerChange();
        setAccount({ user, loading: false });
      };
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED" && event !== "PASSWORD_RECOVERY") return;
        // Avoid awaiting another auth method from inside its auth-state callback.
        setTimeout(() => {
          if (!active) return;
          const handle = async () => {
            if (event === "PASSWORD_RECOVERY" && session) {
              const fingerprint = await recoveryFingerprint(session.access_token);
              if (!active) return;
              sessionStorage.setItem(RECOVERY_KEY, JSON.stringify({ owner: session.user.id, fingerprint, expires: Math.min(Date.now() + 30 * 60 * 1000, (session.expires_at ?? 0) * 1000) }));
            }
            await refresh();
            await router.invalidate();
          };
          void handle();
          if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
        }, 0);
      });
      // A check that failed while offline is repeated once the connection returns.
      const recheck = () => { void refresh(); };
      window.addEventListener("online", recheck);
      unsubscribe = () => { data.subscription.unsubscribe(); window.removeEventListener("online", recheck); };
      void refresh();
      stopLoop = startSyncLoop();
    }).catch(() => { if (active) setAccount({ user: null, loading: false }); });
    return () => { active = false; unsubscribe(); stopLoop(); };
  }, [queryClient, router]);
  return <AccountContext.Provider value={{ ...account, recovery, finishRecovery }}>{children}</AccountContext.Provider>;
}
