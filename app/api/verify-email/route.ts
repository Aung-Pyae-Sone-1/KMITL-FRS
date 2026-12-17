import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import { hashToken } from "@/lib/email-verification";

// The link from the terminal. A good token gives the account its student rights, once.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  await connectDB();
  const user = token
    ? await User.findOneAndUpdate(
        { verifyTokenHash: hashToken(token), verifyTokenExpiry: { $gt: new Date() } },
        { $set: { role: "student" }, $unset: { emailPending: 1, verifyTokenHash: 1, verifyTokenExpiry: 1 } },
      )
    : null;
  if (!user) {
    return new Response("This link is invalid or has expired. Sign in again to get a new one.", { status: 400 });
  }
  return NextResponse.redirect(new URL("/", req.url));
}
