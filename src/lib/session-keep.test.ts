import { describe, expect, it } from "vitest";
import { keepsSavedSession, skipsSignIn } from "./session-keep";

describe("keepsSavedSession", () => {
  it("keeps the session of the same account when the server cannot be reached", () => {
    expect(keepsSavedSession({ offline: true, retryable: false }, "u1", "u1")).toBe(true);
    expect(keepsSavedSession({ offline: false, retryable: true }, "u1", "u1")).toBe(true);
  });
  it("signs out when the server rejects the session", () => {
    expect(keepsSavedSession({ offline: false, retryable: false }, "u1", "u1")).toBe(false);
  });
  it("never keeps another account or a missing session", () => {
    expect(keepsSavedSession({ offline: true, retryable: true }, "u2", "u1")).toBe(false);
    expect(keepsSavedSession({ offline: true, retryable: true }, undefined, null)).toBe(false);
  });
});

describe("skipsSignIn", () => {
  it("goes straight to the dashboard with a valid session", () => {
    expect(skipsSignIn(true, false, false)).toBe(true);
  });
  it("shows sign-in when signed out, still checking, or viewing the account", () => {
    expect(skipsSignIn(false, false, false)).toBe(false);
    expect(skipsSignIn(true, true, false)).toBe(false);
    expect(skipsSignIn(true, false, true)).toBe(false);
  });
});
