import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Reservation from "@/models/Reservation";
import Invitation from "@/models/Invitation";
import User from "@/models/User";
import { getSessionUser, unauthorized, refuseAdmin } from "@/lib/auth";
import { expireOverdueInvitations } from "@/lib/invitations";
import { hasEnded, parseSlot } from "@/lib/booking-date";
import { isValidObjectId } from "mongoose";

// The server's own list of sports and how many players each needs (host included).
// The browser shows the same numbers, but the server never trusts the browser for them.
type Row = { _id: unknown; date: string; timeSlot: string };

type ReceivedInvite = {
  _id: unknown;
  status: string;
  expiresAt: Date;
  sender: { name?: string } | null;
  reservation: (Row & { status: string }) | null;
};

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
        slots: reservations.map((r) => String(r.timeSlot).padStart(5, "0")),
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

    const ownedReservations = (
      await Reservation.find({ hostEmail: user.email, status: { $ne: "cancelled" } }).lean<Row[]>()
    ).filter((r) => !hasEnded(r.date, r.timeSlot));

    const receivedInvites = await Invitation.find({
      receiver: user._id,
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("sender", "name")
      .populate("reservation")
      .lean<ReceivedInvite[]>();

    const invitations = receivedInvites
      // Every answer state is returned (pending, accepted, declined, expired): the Invitations page
      // groups them. "expired" ones of a cancelled booking are just noise, so they are left out.
      .filter(
        (inv) =>
          inv.reservation &&
          !(inv.reservation.status === "cancelled" && (inv.status === "expired" || inv.status === "pending")),
      )
      .flatMap((inv) => inv.reservation ? [{
        ...inv.reservation,
        cancelNote: undefined, // the host's reason is not shown to the people they invited
        cancelledBy: undefined,
        id: String(inv.reservation._id),
        invitationId: String(inv._id),
        senderName: inv.sender?.name || "Deleted user", // the sender may have been deleted
        expiresAt: inv.expiresAt,
        status: inv.status, // the invitation's status (not the booking's)
        reservationStatus: inv.reservation.status,
        role: "invitee",
      }] : []);

    // Bookings I hosted that were cancelled (by me, or because too many invitees said no).
    // Newest first, last 20. Invitations of host-cancelled bookings are deleted, so only
    // auto-cancelled ones still show each invitee's answer.
    const cancelledReservations = await Reservation.find({
      hostEmail: user.email,
      status: "cancelled",
    })
      .sort({ cancelledAt: -1 })
      .limit(20)
      .lean<Row[]>();

    // One query for the invitations of every booking shown, instead of one per booking.
    const invites = await Invitation.find({
      reservation: { $in: [...ownedReservations, ...cancelledReservations].map((r) => r._id) },
    })
      .populate("receiver", "email")
      .lean<{ reservation: unknown; receiver: { email?: string } | null; status: string }[]>();
    const asHost = (res: Row) => ({
      ...res,
      id: String(res._id),
      role: "host",
      invitationDetails: invites
        .filter((i) => String(i.reservation) === String(res._id))
        .map((i) => ({ email: i.receiver?.email || "Deleted user", status: i.status })),
    });
    const ownedWithInvites = ownedReservations.map(asHost);
    const cancelled = cancelledReservations.map(asHost);

    return NextResponse.json({
      owned: ownedWithInvites,
      received: invitations,
      cancelled,
    });
  } catch (error) {
    console.error("GET_RESERVATION_ERROR:", error);
    return NextResponse.json({ message: "Could not load reservations." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();
    const body = await req.json().catch(() => null);
    const { sport, date, timeSlot, invitees } = body ?? {};

    if (typeof sport !== "string" || !date || !timeSlot) {
      return NextResponse.json(
        { message: "Sport, date and time slot are required." },
        { status: 400 },
      );
    }

    const rule = Object.hasOwn(SPORT_RULES, sport) ? SPORT_RULES[sport] : null;
    if (!rule) {
      return NextResponse.json({ message: "Unknown sport." }, { status: 400 });
    }

    const slot = parseSlot(date, timeSlot);
    if ("error" in slot) {
      return NextResponse.json({ message: slot.error }, { status: 400 });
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
    const receivers = inviteEmails.length
      ? await User.find({ email: { $in: inviteEmails }, role: { $ne: "admin" } }).select("email")
      : [];
    if (1 + receivers.length < rule.minParticipants) {
      return NextResponse.json(
        { message: `${sport} needs at least ${rule.minParticipants} players (you plus ${rule.minParticipants - 1} registered people).` },
        { status: 400 },
      );
    }

    const existing = await Reservation.findOne({
      type: { $ne: "coworking" },
      sport,
      date: slot.date,
      timeSlot: { $in: slot.both },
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
      date: slot.date,
      timeSlot: slot.time,
      minParticipants: rule.minParticipants,
      hostName: user.name || user.email,
      hostEmail: user.email,
      status: "active",
    });

    // The invitations are made here, with the booking, so a booking can never be left without them.
    try {
      await Invitation.insertMany(
        receivers.map((receiver) => ({ sender: user._id, receiver: receiver._id, reservation: reservation._id })),
      );
    } catch (error) {
      await Invitation.deleteMany({ reservation: reservation._id });
      await Reservation.deleteOne({ _id: reservation._id });
      throw error;
    }

    // Addresses with no account (or an admin's) get no invitation; the host is told which.
    const invited = new Set(receivers.map((r) => r.email));
    return NextResponse.json(
      { ...reservation.toObject(), notInvited: inviteEmails.filter((e) => !invited.has(e)) },
      { status: 201 },
    );
  } catch (error) {
    // The database's unique index caught a simultaneous double booking.
    if ((error as { code?: number }).code === 11000) {
      return NextResponse.json(
        { message: "This time slot is already booked" },
        { status: 409 },
      );
    }
    console.error("POST_RESERVATION_ERROR:", error);
    return NextResponse.json({ message: "Could not save the reservation." }, { status: 500 });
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

    if (!id || !isValidObjectId(id))
      return NextResponse.json({ message: "A valid ID is required" }, { status: 400 });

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

    if (hasEnded(reservation.date, reservation.timeSlot)) {
      return NextResponse.json({ message: "This booking is over and can no longer be cancelled." }, { status: 400 });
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
  } catch (error) {
    console.error("DELETE_RESERVATION_ERROR:", error);
    return NextResponse.json({ message: "Could not cancel the reservation." }, { status: 500 });
  }
}
