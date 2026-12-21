import { describe, expect, it } from "vitest";
import { passwordResetError, validRecoveryProof } from "./password-reset";

describe("password reset validation", () => {
  it("requires at least six characters", () => {
    expect(passwordResetError("abc12", "abc12")).toBe("비밀번호는 6자 이상 입력해 주세요.");
    expect(passwordResetError("abc123", "abc123")).toBeNull();
  });
  it("requires matching confirmation without changing case or whitespace", () => {
    expect(passwordResetError("Abc123", "abc123")).toBe("두 비밀번호가 일치하지 않아요.");
    expect(passwordResetError("Abc123 ", "Abc123")).not.toBeNull();
  });
  it("binds recovery provenance to the verified owner and session", () => {
    const proof = { owner: "owner", fingerprint: "session", expires: 200 };
    expect(validRecoveryProof(proof, "owner", "session", 100)).toBe(true);
    expect(validRecoveryProof(proof, "other", "session", 100)).toBe(false);
    expect(validRecoveryProof(proof, "owner", "other", 100)).toBe(false);
    expect(validRecoveryProof({ type: "recovery" }, "owner", "session", 100)).toBe(false);
  });
  it("rejects expired recovery provenance", () => {
    expect(validRecoveryProof({ owner: "owner", fingerprint: "session", expires: 100 }, "owner", "session", 100)).toBe(false);
  });
});