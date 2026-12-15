import { NextResponse } from "next/server";
import crypto from "crypto";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";

// How long a reset link works.
const RESET_MINUTES = 15;

/**
 * Step 1 of "forgot password". Body: { email }.
 *
 * There is no email service, so the reset link is PRINTED IN THE SERVER
 * TERMINAL (the window that runs `npm run dev`). The owner copies it from there.
 *
 * The reply is the same whether or not the email exists, so nobody can use this
 * form to find out which emails are registered.
 */
export async function POST(req: Request) {
  const genericReply = NextResponse.json({
    message:
      "If that email has an account, a reset link was printed in the server terminal. It works for 15 minutes.",
  });

  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) {
      return NextResponse.json({ message: "Please enter your email." }, { status: 400 });
    }

    await connectDB();
    const user = await User.findOne({ email }).select("_id email");
    if (!user) return genericReply;

    // Random token. Only its hash goes into the database.
    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await User.updateOne(
      { _id: user._id },
      {
        resetTokenHash: tokenHash,
        resetTokenExpiry: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
      }
    );

    const origin = new URL(req.url).origin;
    console.log(
      `\n[password reset] Link for ${user.email} (valid ${RESET_MINUTES} min):\n${origin}/reset-password/${token}\n`
    );
    return genericReply;
  } catch (error) {
    console.error("forgot-password error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
