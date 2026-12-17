import { NextResponse } from "next/server";
import bcrypt from "bcrypt";

import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import { banMessage, clearExpiredBan, isBanActive } from "@/lib/ban";
import { resolveRole } from "@/lib/user-role";
import { printVerificationLink, VERIFY_MESSAGE } from "@/lib/email-verification";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { LIMITS, getClientIp, hit, keyPart, refund, reset, tooManyRequests } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    await connectDB();

    // Rate limit, step 1: per client IP (stops one machine trying many accounts).
    // Checked BEFORE anything else so a blocked IP cannot create more counter documents.
    const ipKey = `login:ip:${getClientIp(req)}`;
    const ipHit = await hit(ipKey, LIMITS.loginPerIp.limit, LIMITS.loginPerIp.windowSec);
    if (!ipHit.allowed) return tooManyRequests(ipHit.retryAfterSec);

    const { email, password } = (await req.json().catch(() => null)) ?? {};

    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return NextResponse.json({ message: "Missing fields" }, { status: 400 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    // Step 2: per email (stops many machines hammering ONE account).
    // Every attempt counts up front (atomic, so parallel guesses cannot slip through);
    // a successful login clears it below.
    const emailKey = `login:email:${keyPart(normalizedEmail)}`;
    const emailHit = await hit(emailKey, LIMITS.loginPerEmail.limit, LIMITS.loginPerEmail.windowSec);
    if (!emailHit.allowed) return tooManyRequests(emailHit.retryAfterSec);

    const user = await User.findOne({ email: normalizedEmail });

    // Same answer for "no such user", "Google-only account" and "wrong password"
    // so the form does not reveal which emails exist.
    const match = user?.password ? await bcrypt.compare(password, user.password) : false;
    if (!user || !match) {
      return NextResponse.json({ message: "Invalid email or password" }, { status: 401 });
    }

    // Success: forget the failed attempts for this email, and give the IP its hit back
    // (the IP counter is NOT cleared, so logging into your own account cannot wipe it).
    await Promise.all([reset(emailKey), refund(ipKey)]);

    // Checked only AFTER the password matched, so a stranger cannot find out which emails are banned.
    if (isBanActive(user)) {
      return NextResponse.json({ message: banMessage(user) }, { status: 403 });
    }
    await clearExpiredBan(user._id, user);

    const role = resolveRole(user.role, user.email, user.emailPending);
    if (user.role !== role) {
      user.role = role;
      await user.save();
    }

    if (user.emailPending) await printVerificationLink(req, user); // the old link may have expired

    const res = NextResponse.json({
      message: "Login success",
      notice: user.emailPending ? VERIFY_MESSAGE : undefined,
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
    console.error("LOGIN_ERROR:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
