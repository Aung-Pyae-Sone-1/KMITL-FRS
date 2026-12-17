export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { isBanActive } from "@/lib/ban";
import Reservation from "@/models/Reservation";
import User from "@/models/User";
import { currentBookings } from "@/lib/booking-date";

const fail = (message: string, status: number) => NextResponse.json({ message }, { status });

// One account for the admin: GET ?userId=
// "Cancellations" are bookings the person cancelled THEMSELVES ("host"). A booking that failed
// because friends said no, or that an admin removed, is not their cancellation.
export async function GET(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    const userId = new URL(req.url).searchParams.get("userId") || "";
    if (!/^[a-f0-9]{24}$/i.test(userId)) return fail("A valid userId is required.", 400);

    // Only these fields are read, so the password and reset fields can never leak.
    const user = await User.findById(userId)
      .select("name email role banned bannedAt bannedUntil createdAt gender phoneNumber address dob")
      .lean<{ _id: unknown; email?: string; banned?: boolean; bannedUntil?: Date }>();
    if (!user) return fail("User not found.", 404);

    const hosted = { hostEmail: user.email };
    const own = { ...hosted, status: "cancelled", cancelReason: "host" };
    const [hostedCount, activeCount, cancellationCount, cancellations] = user.email
      ? await Promise.all([
          Reservation.countDocuments(hosted),
          Reservation.countDocuments({ ...hosted, status: { $ne: "cancelled" }, ...currentBookings() }),
          Reservation.countDocuments(own),
          Reservation.find(own)
            .select("type sport hub facility unit date timeSlot cancelledAt cancelNote")
            .sort({ cancelledAt: -1 })
            .limit(50)
            .lean(),
        ])
      : [0, 0, 0, []];

    return NextResponse.json({
      user: { ...user, _id: String(user._id), banActive: isBanActive(user) },
      hostedCount,
      activeCount,
      cancellationCount,
      cancellations,
    });
  } catch (error) {
    console.error("ADMIN_USER_DETAILS_ERROR:", error);
    return fail("Could not load the details.", 500);
  }
}
