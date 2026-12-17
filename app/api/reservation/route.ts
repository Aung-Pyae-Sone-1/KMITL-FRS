import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Reservation from "@/models/Reservation";
import Invitation from "@/models/Invitation";
import User from "@/models/User";
import { getSessionUser, unauthorized, refuseAdmin } from "@/lib/auth";
import { expireOverdueInvitations } from "@/lib/invitations";

// The server's own list of sports and how many players each needs (host included).
// The browser shows the same numbers, but the server never trusts the browser for them.
const SPORT_RULES: Record<string, { minParticipants: number }> = {
  Football: { minParticipants: 6 },
  Volleyball: { minParticipants: 6 },
  Badminton: { minParticipants: 4 },
  "Table Tennis": { minParticipants: 2 },
};

export async function GET(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();
    const { searchParams } = new URL(req.url);

    const date = searchParams.get("date");
    const sport = searchParams.get("sport");

    //CASE 1: Fetch booked time slots

    if (date && sport) {
      const reservations = await Reservation.find({
        date,
        sport,
        type: { $ne: "coworking" },
        status: { $ne: "cancelled" },
      }).select("timeSlot");

      return NextResponse.json({
        slots: reservations.map((r) => r.timeSlot),
      });
    }

    //CASE 2: Fetch the logged-in user's reservations
    // First turn invitations whose hour passed into "expired" (and cancel bookings that now have too many "no").
    await expireOverdueInvitations();
    const user = await User.findById(session.id);
    if (!user) {
      return NextResponse.json({
        owned: [],
        received: [],
      });
    }

    const ownedReservations = await Reservation.find({
      hostEmail: user.email,
      status: { $ne: "cancelled" },
    }).lean();

    const ownedWithInvites = await Promise.all(
      ownedReservations.map(async (res: any) => {
        const invites = await Invitation.find({ reservation: res._id })
          .populate("receiver", "email")
          .lean();

        return {
          ...res,
          id: res._id.toString(),
          role: "host",
          invitationDetails: invites.map((i: any) => ({
            email: i.receiver?.email || "Deleted user",
            status: i.status,
          })),
        };
      }),
    );

    const receivedInvites = await Invitation.find({
      receiver: user._id,
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("sender", "name")
      .populate("reservation")
      .lean();

    const invitations = receivedInvites
      // Every answer state is returned (pending, accepted, declined, expired): the Invitations page
      // groups them. "expired" ones of a cancelled booking are just noise, so they are left out.
      .filter(
        (inv: any) =>
          inv.reservation &&
          !(inv.reservation.status === "cancelled" && (inv.status === "expired" || inv.status === "pending")),
      )
      .map((inv: any) => ({
        ...inv.reservation,
        cancelNote: undefined, // the host's reason is not shown to the people they invited
        cancelledBy: undefined,
        id: inv.reservation._id.toString(),
        invitationId: inv._id.toString(),
        senderName: inv.sender?.name || "Deleted user", // the sender may have been deleted
        expiresAt: inv.expiresAt,
        status: inv.status, // the invitation's status (not the booking's)
        reservationStatus: inv.reservation.status,
        role: "invitee",
      }));

    // Bookings I hosted that were cancelled (by me, or because too many invitees said no).
    // Newest first, last 20. Invitations of host-cancelled bookings are deleted, so only
    // auto-cancelled ones still show each invitee's answer.
    const cancelledReservations = await Reservation.find({
      hostEmail: user.email,
      status: "cancelled",
    })
      .sort({ cancelledAt: -1 })
      .limit(20)
      .lean();

    const cancelled = await Promise.all(
      cancelledReservations.map(async (res: any) => {
        const invites = await Invitation.find({ reservation: res._id })
          .populate("receiver", "email")
          .lean();
        return {
          ...res,
          id: res._id.toString(),
          role: "host",
          invitationDetails: invites.map((i: any) => ({
            email: i.receiver?.email || "Deleted user",
            status: i.status,
          })),
        };
      }),
    );

    return NextResponse.json({
      owned: ownedWithInvites,
      received: invitations,
      cancelled,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        owned: [],
        received: [],
        error: error.message,
      },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();
    const body = await req.json();
    const { sport, date, timeSlot, invitees } = body;

    if (!sport || !date || !timeSlot) {
      return NextResponse.json(
        { message: "Sport, date and time slot are required." },
        { status: 400 },
      );
    }

    const rule = SPORT_RULES[sport];
    if (!rule) {
      return NextResponse.json({ message: "Unknown sport." }, { status: 400 });
    }

    const user = await User.findById(session.id);
    if (!user) {
      return NextResponse.json(
        { message: "User not found." },
        { status: 404 },
      );
    }

    // Minimum players, checked on the server: the host plus the DIFFERENT, real
    // (registered) people being invited must reach the sport's minimum.
    const inviteEmails: string[] = Array.isArray(invitees)
      ? Array.from(
          new Set(
            invitees
              .filter((e: unknown) => typeof e === "string")
              .map((e: string) => e.trim().toLowerCase()),
          ),
        ).filter((e) => e && e !== user.email)
      : [];
    const realInvitees = inviteEmails.length
      ? await User.countDocuments({ email: { $in: inviteEmails }, role: { $ne: "admin" } })
      : 0;
    if (1 + realInvitees < rule.minParticipants) {
      return NextResponse.json(
        { message: `${sport} needs at least ${rule.minParticipants} players (you plus ${rule.minParticipants - 1} registered people).` },
        { status: 400 },
      );
    }

    const existing = await Reservation.findOne({
      type: { $ne: "coworking" },
      sport,
      date,
      timeSlot,
      status: { $ne: "cancelled" }, // ยังไม่ถูกยกเลิก
    });

    if (existing) {
      return NextResponse.json(
        { message: "This time slot is already booked" },
        { status: 409 }, // Conflict
      );
    }

    // The host is always the logged-in user; only whitelisted fields are taken from the body.
    const reservation = await Reservation.create({
      type: "sports",
      sport,
      date,
      timeSlot,
      minParticipants: rule.minParticipants,
      hostName: user.name || user.email,
      hostEmail: user.email,
      status: "active",
    });
    return NextResponse.json(reservation, { status: 201 });
  } catch (error: any) {
    // The database's unique index caught a simultaneous double booking.
    if (error?.code === 11000) {
      return NextResponse.json(
        { message: "This time slot is already booked" },
        { status: 409 },
      );
    }
    console.error("POST_RESERVATION_ERROR:", error);
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}

// --- ADDED DELETE METHOD ---
export async function DELETE(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id)
      return NextResponse.json({ message: "ID required" }, { status: 400 });

    // The host has to say why. Checked here too: the browser's check alone can be skipped.
    const body = await req.json().catch(() => null);
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (reason.length < 3 || reason.length > 300) {
      return NextResponse.json({ message: "Please give a reason (3 to 300 characters)." }, { status: 400 });
    }

    const reservation = await Reservation.findById(id);
    if (!reservation) {
      return NextResponse.json({ message: "Reservation not found" }, { status: 404 });
    }

    if (reservation.hostEmail !== session.email) {
      return NextResponse.json(
        { message: "Only the host can cancel this reservation" },
        { status: 403 },
      );
    }

    if (reservation.status === "cancelled") {
      return NextResponse.json({ message: "Reservation already cancelled" }, { status: 200 });
    }

    await Reservation.findByIdAndUpdate(id, {
      status: "cancelled",
      cancelledAt: new Date(),
      cancelReason: "host",
      cancelNote: reason,
      cancelledBy: session.id, // taken from the login, never from the request
    });
    await Invitation.deleteMany({ reservation: id });

    return NextResponse.json({ message: "Canceled" }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
