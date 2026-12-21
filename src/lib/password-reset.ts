export function passwordResetError(password: string, confirmation: string): string | null {
  if (password.length < 6) return "비밀번호는 6자 이상 입력해 주세요.";
  if (password !== confirmation) return "두 비밀번호가 일치하지 않아요.";
  return null;
}

export const RECOVERY_KEY = "teacher-password-recovery-v1";
export function validRecoveryProof(proof: unknown, owner: string, fingerprint: string, now: number): boolean {
  if (!proof || typeof proof !== "object") return false;
  const p = proof as Record<string, unknown>;
  return p["owner"] === owner && p["fingerprint"] === fingerprint
    && typeof p["expires"] === "number" && p["expires"] > now;
}

export async function recoveryFingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}