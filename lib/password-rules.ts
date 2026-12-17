/**
 * One place for the password rule, so the sign-up form, the sign-up API, the reset page and the
 * reset API can never disagree. This file has no server-only imports, so browser code may use it.
 */
export const MIN_PASSWORD_LENGTH = 6;

// bcrypt reads only the first 72 bytes, so anything longer would be silently ignored.
export const MAX_PASSWORD_BYTES = 72;

/** What is wrong with a new password, or "" if it is fine. */
export function passwordProblem(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return `Password is too long (at most ${MAX_PASSWORD_BYTES} letters or digits).`;
  }
  return "";
}
