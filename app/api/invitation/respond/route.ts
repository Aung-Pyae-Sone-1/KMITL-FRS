import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Invitation from "@/models/Invitation";
import Reservation from "@/models/Reservation";
import { isValidObjectId } from "mongoose";
import { getSessionUser, unauthorized, refuseAdmin } from "@/lib/auth";
import { cancelIfTooManyNo, expireOverdueInvitations } from "@/lib/invitations";

export async function POST(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();
    const { invitationId, response } = (await req.json().catch(() => null)) ?? {}; // response: 'accepted' | 'declined'

    if ((response !== "accepted" && response !== "declined") || typeof invitationId !== "string" || !isValidObjectId(invitationId)) {
      return NextResponse.json({ message: "Invalid response" }, { status: 400 });
    }

    // Close invitations whose hour has passed first, so an overdue one is never answerable.
    await expireOverdueInvitations();

    const invite = await Invitation.findById(invitationId);
    if (invite && String(invite.receiver) !== session.id) {
      return NextResponse.json({ message: "This invitation is not yours" }, { status: 403 });
    }
    if (!invite || invite.status === "expired" || new Date() > invite.expiresAt) {
      return NextResponse.json({ message: "Invitation expired or not found" }, { status: 410 });
    }

    // A reservation that is already cancelled can no longer be answered.
    const reservation = await Reservation.findById(invite.reservation);
    if (!reservation || reservation.status === "cancelled") {
      return NextResponse.json({ message: "This reservation was cancelled" }, { status: 410 });
    }

    invite.status = response;
    await invite.save();

    // Requirement 6: if more than half say no, the booking cancels itself.
    if (response === "declined") await cancelIfTooManyNo(invite.reservation);

    return NextResponse.json({ message: "Response recorded" });
  } catch (err) {
    console.error("INVITE_RESPOND_ERROR:", err);
    return NextResponse.json({ message: "Error" }, { status: 500 });
  }
}