import Invitation from "@/models/Invitation";
import Reservation from "@/models/Reservation";

// Business rule (Requirement 6): when MORE THAN HALF of the invitations of a booking are a "no",
// the booking cancels itself. A "no" is a decline, and (our recommendation, see docs/backend.md)
// also an invitation nobody answered within its 1 hour. Set to false to count only real declines.
const EXPIRED_COUNTS_AS_NO = true;

// If too many invitees said no, cancel the reservation and close the invitations still open.
export async function cancelIfTooManyNo(reservationId: unknown) {
  const reservation = await Reservation.findById(reservationId);
  if (!reservation || reservation.status === "cancelled") return false;

  const all = await Invitation.find({ reservation: reservationId }).select("status");
  const noCount = all.filter(
    (i) => i.status === "declined" || (EXPIRED_COUNTS_AS_NO && i.status === "expired"),
  ).length;
  if (noCount <= all.length / 2) return false;

  await Reservation.findByIdAndUpdate(reservationId, {
    status: "cancelled",
    cancelledAt: new Date(),
    cancelReason: "declined",
  });
  // Nobody should keep seeing an answerable invitation to a cancelled booking.
  // Already-answered ones (accepted/declined) keep their status as a record.
  await Invitation.updateMany({ reservation: reservationId, status: "pending" }, { status: "expired" });
  return true;
}

// Lazy expiry: invitations whose hour has passed while still "pending" become "expired",
// then every affected booking is checked against the "more than half said no" rule.
// Called whenever invitations are read or answered, so no background job is needed.
export async function expireOverdueInvitations() {
  const overdue = await Invitation.find({
    status: "pending",
    expiresAt: { $lte: new Date() },
  }).select("reservation");
  if (!overdue.length) return;

  await Invitation.updateMany({ _id: { $in: overdue.map((i) => i._id) } }, { status: "expired" });

  const reservationIds = Array.from(new Set(overdue.map((i) => String(i.reservation))));
  for (const id of reservationIds) await cancelIfTooManyNo(id);
}
