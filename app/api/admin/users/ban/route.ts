export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import User from "@/models/User";
import { logAdminAction } from "@/lib/admin-log";
import { isBanActive, MAX_BAN_DAYS } from "@/lib/ban";

const fail = (message: string, status: number) => NextResponse.json({ message }, { status });

// Ban or unban one account: POST { userId, banned: true | false, durationDays? }.
// durationDays (1 to 7) makes the ban end by itself; without it the ban lasts until an admin lifts it.
// banned: false lifts any ban. The account and its bookings stay, so lifting restores everything.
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

    // Lifting a ban ignores the duration.
    const days = banned ? (body?.durationDays ?? null) : null;
    if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= MAX_BAN_DAYS)) {
      return fail(`durationDays must be a whole number from 1 to ${MAX_BAN_DAYS}.`, 400);
    }

    const target = await User.findById(userId).select("role banned bannedUntil");
    if (!target) return fail("User not found.", 404);
    // No admin can be banned here (including yourself), so the app can never lose all its admins.
    if (userId.toLowerCase() === gate.admin.id || target.role === "admin") {
      return fail("Admin accounts cannot be banned.", 403);
    }

    // Banning someone who is already banned changes the end date but keeps the start date.
    let change: Record<string, object> = { $set: { banned: false }, $unset: { bannedAt: 1, bannedUntil: 1 } };
    if (banned) {
      const set: Record<string, unknown> = { banned: true };
      if (!isBanActive(target)) set.bannedAt = new Date();
      if (days === null) change = { $set: set, $unset: { bannedUntil: 1 } };
      else change = { $set: { ...set, bannedUntil: new Date(Date.now() + days * 24 * 60 * 60 * 1000) } };
    }

    const user = await User.findByIdAndUpdate(userId, change, { returnDocument: "after" })
      .select("name email banned bannedAt bannedUntil")
      .lean<{ email?: string }>();

    await logAdminAction({
      adminEmail: gate.admin.email,
      action: banned ? "ban" : "unban",
      targetEmail: user?.email || "",
      detail: !banned ? "" : days ? `${days} day${days === 1 ? "" : "s"}` : "until lifted",
    });

    return NextResponse.json({ message: banned ? (days ? `Account banned for ${days} day${days === 1 ? "" : "s"}.` : "Account banned.") : "Ban lifted.", user });
  } catch (error) {
    console.error("ADMIN_BAN_ERROR:", error);
    return fail("Could not update the account.", 500);
  }
}
