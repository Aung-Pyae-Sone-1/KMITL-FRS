export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";

import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import { banMessage, clearExpiredBan, isBanActive } from "@/lib/ban";
import { getRoleFromEmail, resolveRole } from "@/lib/user-role";
import { checkSignupAllowed, createSessionToken, setSessionCookie } from "@/lib/auth";
import { LIMITS, getClientIp, hit, tooManyRequests } from "@/lib/rate-limit";

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const oauthClient = new OAuth2Client(googleClientId);

export async function POST(req: Request) {
  try {
    if (!googleClientId) {
      return NextResponse.json(
        { message: "Missing GOOGLE_CLIENT_ID on server" },
        { status: 500 }
      );
    }

    // Rate limit per IP, before the (comparatively expensive) Google token verification.
    const ipHit = await hit(
      `google:ip:${getClientIp(req)}`,
      LIMITS.googlePerIp.limit,
      LIMITS.googlePerIp.windowSec
    );
    if (!ipHit.allowed) return tooManyRequests(ipHit.retryAfterSec);

    const { credential } = await req.json();
    if (!credential) {
      return NextResponse.json(
        { message: "Missing Google credential" },
        { status: 400 }
      );
    }

    const ticket = await oauthClient.verifyIdToken({
      idToken: credential,
      audience: googleClientId,
    });

    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified) {
      return NextResponse.json(
        { message: "Google account email is not verified" },
        { status: 401 }
      );
    }

    await connectDB();

    const email = payload.email.trim().toLowerCase();
    let user = await User.findOne({ email });
    // A banned account stays banned: no cookie, and nothing about it is changed.
    if (user && isBanActive(user)) {
      return NextResponse.json({ message: banMessage(user) }, { status: 403 });
    }
    if (user) await clearExpiredBan(user._id, user);
    // Google proves who owns the address. A password set while it was unproven may be someone
    // else's, so it is removed (the owner can set one with "Forgot password").
    if (user?.emailPending) {
      user.emailPending = undefined;
      user.password = undefined;
      user.passwordChangedAt = new Date();
      await user.save();
    }
    const role = user ? resolveRole(user.role, email) : getRoleFromEmail(email);
    if (!user) {
      const signup = await checkSignupAllowed();
      if (!signup.ok) {
        return NextResponse.json({ message: signup.message }, { status: 403 });
      }
      user = await User.create({
        name: payload.name || payload.email,
        email,
        image: payload.picture || "",
        role,
      });
    } else {
      const hasChanges =
        (!user.name && payload.name) ||
        (!user.image && payload.picture) ||
        user.role !== role;

      if (hasChanges) {
        if (!user.name && payload.name) user.name = payload.name;
        if (!user.image && payload.picture) user.image = payload.picture;
        if (user.role !== role) user.role = role;
        await user.save();
      }
    }

    const res = NextResponse.json({
      message: "Google login success",
      user: {
        _id: String(user._id),
        name: user.name || "",
        email: user.email,
        image: user.image || "",
        role,
      },
    });
    setSessionCookie(res, createSessionToken(user));
    return res;
  } catch (error) {
    console.error("GOOGLE AUTH ERROR:", error);
    return NextResponse.json(
      { message: "Google authentication failed" },
      { status: 401 }
    );
  }
}
