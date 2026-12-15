import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Invitation from "@/models/Invitation";
import Reservation from "@/models/Reservation";
import { getSessionUser, unauthorized } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const session = getSessionUser(req);
    if (!session) return unauthorized();

    await connectDB();
    const { invitationId, response } = await req.json(); // response: 'accepted' | 'declined'

    if (response !== "accepted" && response !== "declined") {
      return NextResponse.json({ message: "Invalid response" }, { status: 400 });
    }

    const invite = await Invitation.findById(invitationId);
    if (invite && String(invite.receiver) !== session.id) {
      return NextResponse.json({ message: "This invitation is not yours" }, { status: 403 });
    }
    if (!invite || new Date() > invite.expiresAt) {
      return NextResponse.json({ message: "Invitation expired or not found" }, { status: 410 });
    }

    // A reservation that is already cancelled can no longer be answered.
    const reservation = await Reservation.findById(invite.reservation);
    if (!reservation || reservation.status === "cancelled") {
      return NextResponse.json({ message: "This reservation was cancelled" }, { status: 410 });
    }

    invite.status = response;
    await invite.save();

    // Requirement 6: If > 50% decline, cancel booking
    if (response === "declined") {
      const allInvites = await Invitation.find({ reservation: invite.reservation });
      const declinedCount = allInvites.filter(i => i.status === "declined").length;
      
      if (declinedCount > allInvites.length / 2) {
        await Reservation.findByIdAndUpdate(invite.reservation, {
          status: "cancelled",
          cancelledAt: new Date(),
        });
        // Nobody should keep seeing an answerable invitation to a cancelled booking.
        // Already-answered ones (accepted/declined) keep their status as a record.
        await Invitation.updateMany(
          { reservation: invite.reservation, status: "pending" },
          { status: "expired" }
        );
      }
    }

    return NextResponse.json({ message: "Response recorded" });
  } catch (err) {
    return NextResponse.json({ message: "Error" }, { status: 500 });
  }
}