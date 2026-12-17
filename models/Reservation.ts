import mongoose, { Schema, models } from "mongoose";

const ReservationSchema = new Schema(
  {
    // "sports" = court booking with invitations, "coworking" = room/table booking.
    // Old documents have no type; the code treats "no type" as sports.
    type: {
      type: String,
      enum: ["sports", "coworking"],
      default: "sports",
    },

    // Sports: the sport name. Co-working: the fixed text "Co-Working".
    sport: { type: String, required: true },
    hostName: { type: String, required: true },
    hostEmail: { type: String, default: "" },
    date: { type: String, required: true },
    timeSlot: { type: String, required: true },
    participants: { type: [String], default: [] },
    minParticipants: { type: Number, default: 2 },

    // Co-working only (empty for sports)
    hub: { type: String },          // "HM" or "KLLC"
    spaceId: { type: String },      // e.g. "hm-605-table"
    unitNumber: { type: Number },   // the room/table number inside that space
    facility: { type: String },     // display text, e.g. "Open Tables (HM-605)"
    unit: { type: String },         // display text, e.g. "Table 3"
    userName: { type: String },     // name shown for the booking

    status: {
      type: String,
      enum: ["active", "cancelled"],
      default: "active",
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    // The reason the host typed when cancelling. Shown to the host and to admins only.
    cancelNote: { type: String, maxlength: 300 },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
    // Why it was cancelled: "host" = the host cancelled it, "declined" = too many invitees
    // said no (or did not answer in time), "admin" = an admin deleted the host's account. Old cancelled bookings have no reason (null).
    cancelReason: {
      type: String,
      enum: ["host", "declined", "admin", null],
      default: null,
    },
  },
  { timestamps: true }
);

// Double-booking protection, enforced by MongoDB itself.
// "partial" means the rule only applies to ACTIVE bookings, so a cancelled booking
// frees its slot again. Two requests that arrive at the same moment can no longer
// both succeed: the second one fails with duplicate-key error 11000.
ReservationSchema.index(
  { sport: 1, date: 1, timeSlot: 1 },
  {
    unique: true,
    name: "uniq_active_sports_slot",
    partialFilterExpression: { type: "sports", status: "active" },
  }
);
ReservationSchema.index(
  { hub: 1, spaceId: 1, unitNumber: 1, date: 1, timeSlot: 1 },
  {
    unique: true,
    name: "uniq_active_coworking_unit_slot",
    partialFilterExpression: { type: "coworking", status: "active" },
  }
);

// "My bookings" and the admin lists look bookings up by the host.
ReservationSchema.index({ hostEmail: 1 });

const Reservation = models.Reservation || mongoose.model("Reservation", ReservationSchema);
export default Reservation;
