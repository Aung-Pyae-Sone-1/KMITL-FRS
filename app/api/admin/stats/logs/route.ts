export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { bookingRange } from "@/lib/booking-date";
import { expireOverdueInvitations } from "@/lib/invitations";
import Reservation from "@/models/Reservation";
import User from "@/models/User";

// ?sort= : by the time of the event, or by category (sports A to Z, then
// co-working places A to Z, newest first inside each).
const CATEGORIES = ["Football", "Volleyball", "Badminton", "Table Tennis", "Co-working"];
const SORTS: Record<string, Record<string, 1 | -1>> = {
  newest: { at: -1, _id: -1, kind: 1 },
  oldest: { at: 1, _id: 1, kind: 1 },
  category: { category: -1, what: 1, at: -1, _id: -1, kind: 1 },
};

// The booking log: one line when a booking was made (INFO) and one when it was cancelled
// (WARN = by the host, ERROR = by the system: too many invitees said no, or an admin deleted
// the account). Admins only, because the lines name people.
// ?period= &range= (as /api/admin/stats), &date=YYYY-MM-DD, &sort=newest|oldest|category, &category=, &q=, &limit=, &skip=
export async function GET(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    const bad = () => NextResponse.json({ message: "Bad log request." }, { status: 400 });
    const params = new URL(req.url).searchParams;
    const scope = bookingRange(params.get("period") || "current", params.get("range") || "all");
    const date = params.get("date") || "";
    const sort = params.get("sort") || "newest";
    const category = params.get("category") || "";
    const limit = Number(params.get("limit") ?? 50);
    const skip = Number(params.get("skip") ?? 0);
    const q = (params.get("q") || "").trim().slice(0, 100);
    if (!scope || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) return bad();
    if (!Object.hasOwn(SORTS, sort)) return bad();
    if (category && !CATEGORIES.includes(category)) return bad();
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return bad();
    if (!Number.isInteger(skip) || skip < 0 || skip > 5000) return bad();

    await expireOverdueInvitations();

    // The typed text is matched literally, never as a pattern.
    const literal = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const cancelled = { $eq: ["$status", "cancelled"] };
    const [result] = await Reservation.aggregate([
      {
        $match: {
          $and: [
            scope.filter,
            ...(date ? [{ date }] : []),
            ...(category === "Co-working" ? [{ type: "coworking" }] : category ? [{ type: { $ne: "coworking" }, sport: category }] : []),
          ],
        },
      },
      {
        $addFields: {
          events: [
            { kind: "booked", at: "$createdAt", level: "INFO" },
            {
              kind: "cancelled",
              at: { $cond: [cancelled, "$cancelledAt", null] },
              level: { $cond: [{ $in: ["$cancelReason", ["declined", "admin"]] }, "ERROR", "WARN"] },
            },
          ],
        },
      },
      { $unwind: "$events" },
      { $match: { "events.at": { $ne: null } } },
      { $lookup: { from: User.collection.name, localField: "hostEmail", foreignField: "email", as: "account" } },
      {
        $project: {
          at: "$events.at",
          kind: "$events.kind",
          level: "$events.level",
          what: { $cond: [{ $eq: ["$type", "coworking"] }, "$facility", "$sport"] },
          category: { $cond: [{ $eq: ["$type", "coworking"] }, "Co-working", "Sport"] },
          unit: 1,
          date: 1,
          timeSlot: 1,
          email: "$hostEmail",
          name: { $ifNull: [{ $first: "$account.name" }, "Deleted user"] },
          // Why it was cancelled: what the host wrote, or what the system did.
          note: {
            $cond: [
              { $eq: ["$events.kind", "booked"] },
              "",
              {
                $switch: {
                  branches: [
                    { case: { $eq: ["$cancelReason", "declined"] }, then: "Too many invitees said no" },
                    { case: { $eq: ["$cancelReason", "admin"] }, then: "Account deleted by an admin" },
                  ],
                  default: { $ifNull: ["$cancelNote", "No reason recorded"] },
                },
              },
            ],
          },
        },
      },
      ...(literal
        ? [{ $match: { $or: ["name", "email", "what", "note"].map((f) => ({ [f]: { $regex: literal, $options: "i" } })) } }]
        : []),
      {
        $facet: {
          total: [{ $count: "n" }],
          lines: [{ $sort: SORTS[sort] }, { $skip: skip }, { $limit: limit }],
        },
      },
    ]);

    return NextResponse.json({ total: result.total[0]?.n ?? 0, lines: result.lines });
  } catch (error) {
    console.error("ADMIN_STATS_LOGS_ERROR:", error);
    return NextResponse.json({ message: "Could not load the logs." }, { status: 500 });
  }
}
