import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import User from "@/models/User";
import connectDB from "@/lib/mongodb";
import { clearExpiredBan, isBanActive } from "@/lib/ban";
import { isAppRole, type AppUserRole } from "@/lib/user-role";

/**
 * Server-side login helpers.
 *
 * The login routes put a signed JWT in an httpOnly cookie called "session".
 * Every protected API route calls `await getSessionUser(req)` to find
 * out who is calling. Never read the caller's identity from the request body.
 */

export const SESSION_COOKIE = "session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: AppUserRole;
};

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Missing JWT_SECRET on server");
  return secret;
}

/**
 * Decides if a brand-new account may be created right now.
 * Needs a database connection (call connectDB first).
 * MAX_USERS=37 (for example) closes sign-up once that many accounts exist.
 * If MAX_USERS is not set there is no limit.
 */
export async function checkSignupAllowed(): Promise<{ ok: true } | { ok: false; message: string }> {
  const maxUsers = Number(process.env.MAX_USERS);
  if (Number.isFinite(maxUsers) && maxUsers > 0) {
    const total = await User.countDocuments();
    if (total >= maxUsers) {
      return { ok: false, message: "Sign-up is full. No more accounts can be created." };
    }
  }
  return { ok: true };
}

export function createSessionToken(user: {
  _id: unknown;
  email?: string | null;
  name?: string | null;
  role?: string | null;
}): string {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email || "",
      name: user.name || "",
      role: isAppRole(user.role) ? user.role : "user",
    },
    getSecret(),
    { expiresIn: SESSION_MAX_AGE_SECONDS }
  );
}

export function setSessionCookie(res: NextResponse, token: string) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
}

/**
 * Returns the logged-in user, or null (not logged in, account deleted, or banned).
 *
 * The cookie lasts 7 days and cannot be taken back once it is in someone's browser. So after
 * checking its signature we also look the account up in the database: that way a ban (or a
 * deleted account) takes effect on the person's very next request, not up to 7 days later.
 * The price is one small database query per request.
 */
export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;

  let userId: string;
  let issuedAt: number; // seconds
  try {
    const payload = jwt.verify(token, getSecret()) as jwt.JwtPayload;
    if (!payload.sub) return null;
    userId = String(payload.sub);
    issuedAt = payload.iat ?? 0;
  } catch {
    return null; // forged, damaged or expired cookie
  }

  // Outside the try on purpose: a database problem should be an error, not a silent logout.
  await connectDB();
  const account = await User.findById(userId)
    .select("role banned bannedUntil email name passwordChangedAt")
    .lean<{ role?: string; banned?: boolean; bannedUntil?: Date; email?: string; name?: string; passwordChangedAt?: Date }>();
  if (!account || isBanActive(account)) return null;
  // A password reset ends every login made before it.
  if (account.passwordChangedAt && issuedAt < Math.floor(account.passwordChangedAt.getTime() / 1000)) return null;
  await clearExpiredBan(userId, account);

  return {
    id: userId,
    email: account.email || "",
    name: account.name || "",
    // The role comes from the database too, so it is never out of date.
    role: isAppRole(account.role) ? account.role : "user",
  };
}

export const unauthorized = () =>
  NextResponse.json({ message: "Please log in." }, { status: 401 });

export const forbidden = () =>
  NextResponse.json({ message: "Admins only." }, { status: 403 });

/**
 * Gate for every admin route. Call it first:
 *
 *   const gate = await requireAdmin(req);
 *   if (!gate.ok) return gate.response;
 *   // gate.admin is the real admin account from the database
 *
 * getSessionUser already reads the account fresh from the database, so a demoted,
 * banned or deleted admin loses access at once.
 *   - no valid cookie, account gone or banned  -> 401
 *   - logged in but not an admin               -> 403
 */
export async function requireAdmin(
  req: Request
): Promise<
  | { ok: true; admin: { id: string; email: string; name: string } }
  | { ok: false; response: NextResponse }
> {
  const user = await getSessionUser(req);
  if (!user) return { ok: false, response: unauthorized() };
  if (user.role !== "admin") return { ok: false, response: forbidden() };
  return { ok: true, admin: { id: user.id, email: user.email, name: user.name } };
}

/**
 * Admins only manage the system: they cannot book, invite or edit a profile.
 * Put this right after the login check in every user-feature route.
 */
export function refuseAdmin(user: { role: string }): NextResponse | null {
  if (user.role !== "admin") return null;
  return NextResponse.json({ message: "Admins cannot make bookings or use user features." }, { status: 403 });
}
