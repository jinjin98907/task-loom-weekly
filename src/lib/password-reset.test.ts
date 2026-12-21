import { describe, expect, it } from "vitest";
import { passwordResetError } from "./password-reset";

describe("password reset validation", () => {
  it("requires at least six characters", () => {
    expect(passwordResetError("abc12", "abc12")).toBe("비밀번호는 6자 이상 입력해 주세요.");
    expect(passwordResetError("abc123", "abc123")).toBeNull();
  });
  it("requires matching confirmation without changing case or whitespace", () => {
    expect(passwordResetError("Abc123", "abc123")).toBe("두 비밀번호가 일치하지 않아요.");
    expect(passwordResetError("Abc123 ", "Abc123")).not.toBeNull();
  });
});