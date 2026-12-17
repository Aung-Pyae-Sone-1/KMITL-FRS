export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { activeBanFilter } from "@/lib/ban";
import { addDays, bookingRange } from "@/lib/booking-date";
import { expireOverdueInvitations } from "@/lib/invitations";
import Reservation from "@/models/Reservation";
import User from "@/models/User";

const MAX_DAYS = 366; // the most days (timeline columns) that are sent
const MAX_DOTS = 600; // the most bookings drawn on the timeline

// Booking statistics for the admin screen: numbers, plus one row per booking for the timeline
// (with the host's name and any cancel reason, which only admins may see). No emails are sent.
// ?period=current|past and ?range= (see bookingRange). The booking events are in ./logs.
export async function GET(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    const params = new URL(req.url).searchParams;
    const scope = bookingRange(params.get("period") || "current", params.get("range") || "all");
    if (!scope) return NextResponse.json({ message: "Unknown period or range." }, { status: 400 });

    // Same clean-up the booking list does, so the cancelled numbers are up to date.
    await expireOverdueInvitations();

    // "Active" = not cancelled. Old bookings have no type: they are sports.
    const isCancelled = { $eq: ["$status", "cancelled"] };
    const count = {
      active: { $sum: { $cond: [isCancelled, 0, 1] } },
      cancelled: { $sum: { $cond: [isCancelled, 1, 0] } },
    };

    const [[bookings], roles, banned] = await Promise.all([
      Reservation.aggregate([
        { $match: scope.filter },
        {
          $facet: {
            totals: [{ $group: { _id: null, ...count } }],
            days: [{ $group: { _id: "$date", ...count } }, { $sort: { _id: 1 } }],
            // One row per booking, for the dots on the timeline. If there are too many, Current keeps
            // the nearest dates and History the newest.
            dots: [
              { $sort: { date: scope.past ? -1 : 1, timeSlot: 1, _id: 1 } },
              { $limit: MAX_DOTS },
              { $project: { type: 1, sport: 1, facility: 1, unit: 1, date: 1, timeSlot: 1, status: 1, hostEmail: 1, cancelReason: 1, cancelNote: 1 } },
            ],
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

    // One entry per day, including days with no bookings.
    const found = new Map((bookings.days as Group[]).map((g) => [g._id as string, g]));
    const dates = [...found.keys()];
    const first = scope.from || dates[0];
    const last = scope.to || dates[dates.length - 1];
    const series: { date: string; active: number; cancelled: number }[] = [];
    if (first && last) {
      // History keeps the newest days if the series is too long, Current the nearest ones.
      const start = scope.past && addDays(last, 1 - MAX_DAYS) > first ? addDays(last, 1 - MAX_DAYS) : first;
      for (let date = start; date <= last && series.length < MAX_DAYS; date = addDays(date, 1)) {
        series.push({ date, active: found.get(date)?.active ?? 0, cancelled: found.get(date)?.cancelled ?? 0 });
      }
    }

    const active: number = bookings.totals[0]?.active ?? 0;
    const cancelled: number = bookings.totals[0]?.cancelled ?? 0;
    const reason = (key: string | null) =>
      bookings.cancelReasons.find((r: { _id: string | null }) => r._id === key)?.total ?? 0;
    const role = (key: string) => roles.find((r) => r._id === key)?.total ?? 0;

    const hosts = await User.find({ email: { $in: bookings.dots.map((b: any) => b.hostEmail).filter(Boolean) } })
      .select("name email")
      .lean<{ email: string; name?: string }[]>();
    const names = new Map(hosts.map((h) => [h.email, h.name || "(no name)"]));
    // Who cancelled and why, in words.
    const why = (b: { status: string; cancelReason?: string; cancelNote?: string }) => {
      if (b.status !== "cancelled") return "";
      if (b.cancelReason === "declined") return "Automatically: too many invitees said no";
      if (b.cancelReason === "admin") return "By an admin: account deleted";
      return b.cancelNote ? `By the host: "${b.cancelNote}"` : "No reason recorded";
    };

    return NextResponse.json({
      totals: { all: active + cancelled, active, cancelled },
      series,
      dots: bookings.dots.map((b: any) => ({
        id: String(b._id),
        date: b.date,
        hour: String(b.timeSlot).padStart(5, "0"), // saved as "9:00" or "09:00"
        what: (b.type === "coworking" ? b.facility : b.sport) || "Unknown",
        category: b.type === "coworking" ? "Co-working" : "Sport",
        unit: b.unit || "",
        cancelled: b.status === "cancelled",
        host: names.get(b.hostEmail) ?? "Deleted user",
        why: why(b),
      })),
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
