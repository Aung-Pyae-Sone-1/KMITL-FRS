export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import Reservation from "@/models/Reservation";
import User from "@/models/User";

// Who cancels, how often and why, most cancellations first. ?q= searches name and email.
// Only cancellations the host made themselves ("host") count. Bookings of deleted accounts have
// no email any more, so they are left out. Nothing here punishes anyone: it is information only.
export async function GET(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    const groups = await Reservation.aggregate([
      { $match: { status: "cancelled", cancelReason: "host", hostEmail: { $nin: ["", null] } } },
      { $sort: { cancelledAt: -1 } },
      {
        $group: {
          _id: "$hostEmail",
          count: { $sum: 1 },
          lastCancelledAt: { $first: "$cancelledAt" },
          items: {
            $push: {
              _id: "$_id", type: "$type", sport: "$sport", hub: "$hub", facility: "$facility", unit: "$unit",
              date: "$date", timeSlot: "$timeSlot", cancelledAt: "$cancelledAt", cancelNote: "$cancelNote",
            },
          },
        },
      },
      // The newest 50 reasons per person are sent; the count still includes all of them.
      { $project: { count: 1, lastCancelledAt: 1, items: { $slice: ["$items", 50] } } },
      { $sort: { count: -1, lastCancelledAt: -1 } },
    ]);

    const accounts = await User.find({ email: { $in: groups.map((g) => g._id) } })
      .select("name email")
      .lean<{ email: string; name?: string }[]>();
    const names = new Map(accounts.map((a) => [a.email, a.name || ""]));

    // Plain text search on the finished list, so no pattern from the user reaches the database.
    const q = (new URL(req.url).searchParams.get("q") || "").trim().toLowerCase();
    const users = groups
      .map(({ _id, ...g }) => ({ email: _id as string, name: names.get(_id) ?? "Deleted user", ...g }))
      .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q));

    return NextResponse.json({ total: users.reduce((n, u) => n + u.count, 0), users });
  } catch (error) {
    console.error("ADMIN_CANCELLATIONS_ERROR:", error);
    return NextResponse.json({ message: "Could not load the cancellations." }, { status: 500 });
  }
}
