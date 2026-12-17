export const runtime = "nodejs";

import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import { getRoleFromEmail } from "@/lib/user-role";
import { printVerificationLink, VERIFY_MESSAGE } from "@/lib/email-verification";
import { checkSignupAllowed, createSessionToken, setSessionCookie } from "@/lib/auth";
import { LIMITS, getClientIp, hit, tooManyRequests } from "@/lib/rate-limit";
import { passwordProblem } from "@/lib/password-rules";

export async function POST(req: Request) {
  try {
    // Rate limit per IP: every attempt counts (even invalid ones) so junk floods are throttled too.
    const ipHit = await hit(
      `register:ip:${getClientIp(req)}`,
      LIMITS.registerPerIp.limit,
      LIMITS.registerPerIp.windowSec
    );
    if (!ipHit.allowed) return tooManyRequests(ipHit.retryAfterSec);

    const { name, email: rawEmail, password, confirmPassword } = (await req.json().catch(() => null)) ?? {};
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

    // ADDED: Validate all required fields including confirmation
    if (typeof name !== "string" || !name || !email || !password || !confirmPassword) {
      return NextResponse.json(
        { message: "Missing required fields" },
        { status: 400 }
      );
    }

    // The browser form checks the length too, but only this server check can be trusted.
    const problem = typeof password === "string" ? passwordProblem(password) : "Invalid password.";
    if (problem) {
      return NextResponse.json({ message: problem }, { status: 400 });
    }

    // ADDED: Server-side password match check
    if (password !== confirmPassword) {
      return NextResponse.json(
        { message: "Passwords do not match" },
        { status: 400 }
      );
    }

    await connectDB();

    const signup = await checkSignupAllowed();
    if (!signup.ok) {
      return NextResponse.json({ message: signup.message }, { status: 403 });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return NextResponse.json(
        { message: "User already exists" },
        { status: 400 } // Added status code
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const emailPending = getRoleFromEmail(email) === "student";
    const user = await User.create({
      name,
      email,
      role: "user",
      emailPending,
      password: hashedPassword,
    });

    if (emailPending) await printVerificationLink(req, user);

    const res = NextResponse.json(
      {
        message: "Account created successfully",
        notice: emailPending ? VERIFY_MESSAGE : undefined,
        user: {
          _id: String(user._id),
          name: user.name,
          email: user.email,
          image: user.image || "",
          role: user.role,
        },
      },
      { status: 201 }
    );
    setSessionCookie(res, createSessionToken(user));
    return res;
  } catch (err) {
    console.error("REGISTER ERROR:", err);
    return NextResponse.json(
      { message: "Server error" },
      { status: 500 }
    );
  }
}
