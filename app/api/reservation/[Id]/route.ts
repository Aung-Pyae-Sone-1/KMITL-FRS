import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Reservation from "@/models/Reservation";
import Invitation from "@/models/Invitation";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ Id: string }> },
) {
  try {
    const { Id } = await context.params;
    await connectDB();

    const reservation = await Reservation.findById(Id);
    if (!reservation) {
      return NextResponse.json(
        { message: "Reservation not found" },
        { status: 404 },
      );
    }

    if (reservation.status !== "cancelled") {
      await Reservation.findByIdAndUpdate(Id, {
        status: "cancelled",
        cancelledAt: new Date(),
      });
      await Invitation.deleteMany({ reservation: Id });
    }

    return NextResponse.json({ message: "Canceled successfully" });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { message: "Delete failed" },
      { status: 500 },
    );
  }
}
