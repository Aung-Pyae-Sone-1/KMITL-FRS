import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import Invitation from "@/models/Invitation";
import Reservation from "@/models/Reservation";
import { isValidObjectId } from "mongoose";
import { getSessionUser, unauthorized, refuseAdmin } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();

    const { email, reservationId } = (await req.json().catch(() => null)) ?? {};

    if (typeof email !== "string" || !email || typeof reservationId !== "string" || !isValidObjectId(reservationId)) {
      return NextResponse.json({ message: "Missing or invalid fields" }, { status: 400 });
    }

    // Only the host of an active reservation can invite people to it.
    const reservation = await Reservation.findById(reservationId);
    if (!reservation || reservation.status === "cancelled") {
      return NextResponse.json({ message: "Reservation not found" }, { status: 404 });
    }
    if (reservation.hostEmail !== session.email) {
      return NextResponse.json({ message: "Only the host can invite people" }, { status: 403 });
    }

    // 1. Find the Receiver by email
    const receiver = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!receiver) {
      return NextResponse.json({ message: "Receiver user not found" }, { status: 404 });
    }

    if (receiver.role === "admin") {
      return NextResponse.json({ message: "This user cannot be invited." }, { status: 403 });
    }

    // 2. Find the Sender by ID to get their name
    const sender = await User.findById(session.id);
    if (!sender) {
      return NextResponse.json({ message: "Sender user not found" }, { status: 404 });
    }

    // 3. Check if invitation already exists
    const exist = await Invitation.findOne({
      receiver: receiver._id,
      reservation: reservationId,
    });

    if (exist) {
      return NextResponse.json({ message: "User already invited to this session" }, { status: 409 });
    }

    // 4. Create the invite with a 1-hour expiration (Requirement 2)
    const invite = await Invitation.create({
      sender: sender._id,
      receiver: receiver._id,
      reservation: reservationId,
      status: "pending",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000) // Explicitly set 1 hour
    });

    return NextResponse.json({ message: "Invite sent successfully", invite }, { status: 201 });

  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      return NextResponse.json({ message: "User already invited to this session" }, { status: 409 });
    }
    console.error("INVITE_SEND_ERROR:", err);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}