import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import { getSessionUser, unauthorized } from "@/lib/auth";

// Who am I? Used by the browser on page load to restore the login.
export async function GET(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();

    await connectDB();
    const user = await User.findById(session.id).select("-password").lean();
    if (!user) return unauthorized();

    return NextResponse.json({ user });
  } catch (error) {
    console.error("ME_ERROR:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
