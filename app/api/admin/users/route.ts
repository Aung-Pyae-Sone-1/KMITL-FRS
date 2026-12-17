export const runtime = "nodejs";

import { unlink } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { isBanActive } from "@/lib/ban";
import Invitation from "@/models/Invitation";
import Reservation from "@/models/Reservation";
import User from "@/models/User";
import { currentBookings, hasEnded } from "@/lib/booking-date";
import { logAdminAction } from "@/lib/admin-log";

const fail = (message: string, status: number) => NextResponse.json({ message }, { status });

// Accounts for the admin's user table, newest first. ?q= searches name and email.
// Only the fields the screen shows are selected: never the password or reset fields.
export async function GET(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    // The search text is escaped so characters like ".*(" are searched for literally
    // instead of being read as a (possibly broken or very slow) pattern.
    const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 100);
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

    const users = await User.find(q ? { $or: [{ name: pattern }, { email: pattern }] } : {})
      .select("name email role banned bannedAt bannedUntil createdAt image")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean<{ _id: unknown; email: string; banned?: boolean; bannedUntil?: Date }[]>();
    const bookings = await Reservation.aggregate([
      { $match: { ...currentBookings(), status: { $ne: "cancelled" }, hostEmail: { $in: users.map((u) => u.email) } } },
      { $group: { _id: "$hostEmail", total: { $sum: 1 } } },
    ]);
    const booked = new Map(bookings.map((b) => [b._id, b.total]));
    // How often each person cancelled, and what they wrote the last time.
    const cancels = await Reservation.aggregate([
      { $match: { status: "cancelled", cancelReason: "host", hostEmail: { $in: users.map((u) => u.email) } } },
      { $sort: { cancelledAt: -1 } },
      { $group: { _id: "$hostEmail", total: { $sum: 1 }, lastReason: { $first: "$cancelNote" } } },
    ]);
    const cancelled = new Map(cancels.map((c) => [c._id, c]));

    return NextResponse.json({
      me: gate.admin.id, // so the screen can mark your own row
      users: users.map((u) => ({
        ...u,
        _id: String(u._id),
        banActive: isBanActive(u), // false once a timed ban has run out
        activeBookings: booked.get(u.email) || 0,
        cancelCount: cancelled.get(u.email)?.total || 0,
        lastCancelReason: cancelled.get(u.email)?.lastReason || "",
      })),
    });
  } catch (error) {
    console.error("ADMIN_USERS_ERROR:", error);
    return fail("Could not load the users.", 500);
  }
}

// Delete one account for good: DELETE { userId } (or ?userId=). Unlike a ban this cannot be undone.
export async function DELETE(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    const body = await req.json().catch(() => null);
    const userId = body?.userId ?? new URL(req.url).searchParams.get("userId");
    if (typeof userId !== "string" || !/^[a-f0-9]{24}$/i.test(userId)) {
      return fail("A valid userId is required.", 400);
    }

    const target = await User.findById(userId).select("email role image");
    if (!target) return fail("User not found.", 404);
    // No admin can be deleted here (including yourself), so the app can never lose all its admins.
    if (userId.toLowerCase() === gate.admin.id || target.role === "admin") {
      return fail("Admin accounts cannot be deleted.", 403);
    }

    // The account is removed LAST: if a step fails, the admin can simply press Delete again.

    // 1. Cancel the bookings they host, so the slots are free again.
    // (The email check stops an account with no email from matching old bookings with none.)
    // Bookings that are over stay as they were, so the history numbers do not change.
    const own = target.email
      ? (await Reservation.find({ hostEmail: target.email, status: { $ne: "cancelled" } }).select("_id date timeSlot"))
          .filter((r) => !hasEnded(r.date, r.timeSlot))
      : [];
    const ownIds = own.map((r) => r._id);
    await Reservation.updateMany(
      { _id: { $in: ownIds } },
      { status: "cancelled", cancelledAt: new Date(), cancelReason: "admin" }
    );

    // 2. Take them out of other people's active bookings. Who is in a booking is recorded by the
    // invitations, so their invitation is removed (the participants list too, if it names them).
    const invitedTo = await Invitation.find({ receiver: target._id }).distinct("reservation");
    const activeOthers = await Reservation.find({ _id: { $in: invitedTo }, status: { $ne: "cancelled" } }).distinct("_id");
    if (target.email) {
      // Only bookings that name them, so other bookings are not touched at all.
      await Reservation.updateMany(
        { status: { $ne: "cancelled" }, participants: target.email },
        { $pull: { participants: target.email } }
      );
    }
    // Deleted: everything still unanswered that involves them, and their place in active bookings.
    // Kept: accepted/declined answers on cancelled bookings, as history.
    const removed = await Invitation.deleteMany({
      $or: [
        { status: "pending", $or: [{ sender: target._id }, { receiver: target._id }, { reservation: { $in: ownIds } }] },
        { receiver: target._id, reservation: { $in: activeOthers } },
      ],
    });

    // 3. Old bookings stay for the statistics, but lose the email: bookings are linked by email,
    // so someone signing up later with the same address must not inherit this history.
    if (target.email) {
      await Reservation.updateMany({ hostEmail: target.email }, { hostEmail: "" });
    }

    // 4. Their uploaded picture. The resolved path must stay inside public/avatars, so a strange
    // value such as "/avatars/../../package.json" deletes nothing. A missing file is fine.
    if (target.image?.startsWith("/avatars/")) {
      const folder = path.join(process.cwd(), "public", "avatars");
      const file = path.join(process.cwd(), "public", target.image);
      if (file.startsWith(folder + path.sep)) await unlink(file).catch(() => {});
    }

    await User.deleteOne({ _id: target._id });
    await logAdminAction({
      adminEmail: gate.admin.email,
      action: "delete",
      targetEmail: target.email || "",
      detail: `${ownIds.length} booking${ownIds.length === 1 ? "" : "s"} cancelled`,
    });

    return NextResponse.json({
      message: "Account deleted.",
      cancelledBookings: ownIds.length,
      removedFromBookings: activeOthers.length,
      deletedInvitations: removed.deletedCount,
    });
  } catch (error) {
    console.error("ADMIN_DELETE_USER_ERROR:", error);
    return fail("Could not delete the account.", 500);
  }
}
