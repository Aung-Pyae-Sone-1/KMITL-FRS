export type AppUserRole = "student" | "user" | "admin";

/**
 * Role decided by the email domain. This can only ever return "student" or "user".
 * It never returns "admin": nobody becomes an admin by choosing an email address.
 */
export function getRoleFromEmail(email: string): "student" | "user" {
  return email.trim().toLowerCase().endsWith("@kmitl.ac.th") ? "student" : "user";
}

/**
 * The role an account should have right now.
 * Student/user follows the email domain (refreshed at login), but an account that is
 * already "admin" in the database stays admin. Without this rule the login code would
 * quietly turn every admin back into a normal user.
 */
export function resolveRole(storedRole: string | null | undefined, email: string, emailPending?: boolean | null): AppUserRole {
  if (storedRole === "admin") return "admin";
  if (emailPending) return "user"; // the address has not been proven yet
  return getRoleFromEmail(email);
}

export function isAppRole(value: unknown): value is AppUserRole {
  return value === "student" || value === "user" || value === "admin";
}
