import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcrypt";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";

// Minimum password length is shared with sign-up: lib/password-rules.ts
/**
 * Step 2 of "forgot password". Body: { token, password }.
 * The token comes from the link printed by /api/forgot-password.
 * We hash it and look for a user whose stored hash matches and has not expired.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = typeof body?.token === "string" ? body.token : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!token || !password) {
      return NextResponse.json({ message: "Missing token or password." }, { status: 400 });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        { message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` },
        { status: 400 }
      );
    }

    await connectDB();
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const hashedPassword = await bcrypt.hash(password, 10);

    // One atomic step: only a matching, unexpired token can change the password,
    // and the token is removed in the same write so it works only once.
    const user = await User.findOneAndUpdate(
      { resetTokenHash: tokenHash, resetTokenExpiry: { $gt: new Date() } },
      { $set: { password: hashedPassword }, $unset: { resetTokenHash: "", resetTokenExpiry: "" } }
    );

    if (!user) {
      return NextResponse.json(
        { message: "This reset link is invalid or has expired. Please request a new one." },
        { status: 400 }
      );
    }
    return NextResponse.json({ message: "Password updated. You can sign in now." });
  } catch (error) {
    console.error("reset-password error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
