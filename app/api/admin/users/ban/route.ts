export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import User from "@/models/User";

const fail = (message: string, status: number) => NextResponse.json({ message }, { status });

// Ban or unban one account: POST { userId, banned: true | false }.
// Banning only sets a flag: the account and its bookings stay, so unbanning restores everything.
export async function POST(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    const body = await req.json().catch(() => null);
    const userId = body?.userId;
    const banned = body?.banned;
    if (typeof userId !== "string" || !/^[a-f0-9]{24}$/i.test(userId)) {
      return fail("A valid userId is required.", 400);
    }
    // Only real true/false: the text "false" would otherwise count as yes.
    if (typeof banned !== "boolean") return fail("banned must be true or false.", 400);

    const target = await User.findById(userId).select("role banned");
    if (!target) return fail("User not found.", 404);
    // No admin can be banned here (including yourself), so the app can never lose all its admins.
    if (userId.toLowerCase() === gate.admin.id || target.role === "admin") {
      return fail("Admin accounts cannot be banned.", 403);
    }

    // Banning twice keeps the first date.
    const change = !banned
      ? { $set: { banned: false }, $unset: { bannedAt: 1 } }
      : target.banned
        ? { $set: { banned: true } }
        : { $set: { banned: true, bannedAt: new Date() } };

    const user = await User.findByIdAndUpdate(userId, change, { returnDocument: "after" })
      .select("name email banned bannedAt")
      .lean();

    return NextResponse.json({ message: banned ? "Account banned." : "Account unbanned.", user });
  } catch (error) {
    console.error("ADMIN_BAN_ERROR:", error);
    return fail("Could not update the account.", 500);
  }
}
