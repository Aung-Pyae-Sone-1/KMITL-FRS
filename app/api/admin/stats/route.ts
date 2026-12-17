export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { activeBanFilter } from "@/lib/ban";
import { todayInBangkok } from "@/lib/booking-date";
import { expireOverdueInvitations } from "@/lib/invitations";
import Reservation from "@/models/Reservation";
import User from "@/models/User";

// Booking statistics for the admin screen. Only numbers leave the server: no names, no emails.
export async function GET(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    // Same clean-up the booking list does, so the cancelled numbers are up to date.
    await expireOverdueInvitations();

    // ?period=past counts bookings dated before today; anything else counts today and later.
    const past = new URL(req.url).searchParams.get("period") === "past";
    const today = todayInBangkok();

    // "Active" = not cancelled. Old bookings have no type: they are sports.
    const isCancelled = { $eq: ["$status", "cancelled"] };
    const count = {
      active: { $sum: { $cond: [isCancelled, 0, 1] } },
      cancelled: { $sum: { $cond: [isCancelled, 1, 0] } },
    };

    const [[bookings], roles, banned] = await Promise.all([
      Reservation.aggregate([
        { $match: { date: past ? { $lt: today } : { $gte: today } } },
        {
          $facet: {
            totals: [{ $group: { _id: null, ...count } }],
            sports: [
              { $match: { type: { $ne: "coworking" } } },
              { $group: { _id: "$sport", ...count } },
            ],
            coworking: [
              { $match: { type: "coworking" } },
              { $group: { _id: "$facility", ...count } },
            ],
            timeSlots: [{ $group: { _id: "$timeSlot", ...count } }],
            cancelReasons: [
              { $match: { status: "cancelled" } },
              { $group: { _id: "$cancelReason", total: { $sum: 1 } } },
            ],
          },
        },
      ]),
      User.aggregate([{ $group: { _id: "$role", total: { $sum: 1 } } }]),
      User.countDocuments(activeBanFilter()),
    ]);

    type Group = { _id: string | null; active: number; cancelled: number };
    const rows = (groups: Group[]) =>
      groups
        .map((g) => ({ name: g._id || "Unknown", active: g.active, cancelled: g.cancelled }))
        .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name));

    const active: number = bookings.totals[0]?.active ?? 0;
    const cancelled: number = bookings.totals[0]?.cancelled ?? 0;
    const reason = (key: string | null) =>
      bookings.cancelReasons.find((r: { _id: string | null }) => r._id === key)?.total ?? 0;
    const role = (key: string) => roles.find((r) => r._id === key)?.total ?? 0;

    return NextResponse.json({
      totals: { all: active + cancelled, active, cancelled },
      sports: rows(bookings.sports),
      coworking: rows(bookings.coworking),
      timeSlots: rows(bookings.timeSlots),
      cancelReasons: { host: reason("host"), declined: reason("declined"), admin: reason("admin"), unknown: reason(null) },
      accounts: {
        total: roles.reduce((sum, r) => sum + r.total, 0),
        students: role("student"),
        users: role("user"),
        admins: role("admin"),
        banned,
      },
    });
  } catch (error) {
    console.error("ADMIN_STATS_ERROR:", error);
    return NextResponse.json({ message: "Could not load statistics." }, { status: 500 });
  }
}
