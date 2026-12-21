/**
 * Whether the saved sign-in session stays in use when the account check could not reach the server.
 * Only a network failure keeps it, and only for the account whose data this browser already holds;
 * a rejected or expired session always signs the user out.
 */
export function keepsSavedSession(
  failure: { offline: boolean; retryable: boolean },
  savedUserId: string | null | undefined,
  localOwnerId: string | null,
): boolean {
  if (!failure.offline && !failure.retryable) return false;
  return Boolean(savedUserId) && savedUserId === localOwnerId;
}

/** The sign-in screen is skipped for a signed-in visitor unless they opened their account details. */
export function skipsSignIn(signedIn: boolean, loading: boolean, accountView: boolean): boolean {
  return !loading && signedIn && !accountView;
}
