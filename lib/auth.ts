import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import User from "@/models/User";

/**
 * Server-side login helpers.
 *
 * The login routes put a signed JWT in an httpOnly cookie called "session".
 * Every protected API route calls getSessionUser(req) (or requireUser) to find
 * out who is calling. Never read the caller's identity from the request body.
 */

export const SESSION_COOKIE = "session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: "student" | "user";
};

function getSecret(): string {
  // NEXTAUTH_SECRET is accepted only as a fallback for older .env.local files.
  const secret = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET;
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
      role: user.role === "student" ? "student" : "user",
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

/** Returns the logged-in user from the session cookie, or null. */
export function getSessionUser(req: Request): SessionUser | null {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, getSecret()) as jwt.JwtPayload;
    if (!payload.sub || !payload.email) return null;
    return {
      id: String(payload.sub),
      email: String(payload.email),
      name: String(payload.name || ""),
      role: payload.role === "student" ? "student" : "user",
    };
  } catch {
    return null;
  }
}

export const unauthorized = () =>
  NextResponse.json({ message: "Please log in." }, { status: 401 });
