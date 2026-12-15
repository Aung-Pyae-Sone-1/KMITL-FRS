/**
 * One place for the password rule, so the sign-up form, the sign-up API, the reset page and the
 * reset API can never disagree. This file has no server-only imports, so browser code may use it.
 */
export const MIN_PASSWORD_LENGTH = 6;
