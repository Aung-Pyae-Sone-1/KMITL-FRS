import mongoose from "mongoose";

const InvitationSchema = new mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    receiver: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reservation: { type: mongoose.Schema.Types.ObjectId, ref: "Reservation" },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined", "expired"],
      default: "pending",
    },
    // Requirement 2: 1-hour expiration
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 60 * 60 * 1000), // 1 hour from now
    },
  },
  { timestamps: true }
);

// One invitation per person per booking.
InvitationSchema.index({ reservation: 1, receiver: 1 }, { unique: true });
InvitationSchema.index({ receiver: 1, createdAt: -1 });
InvitationSchema.index({ status: 1, expiresAt: 1 });

export default mongoose.models.Invitation || mongoose.model("Invitation", InvitationSchema);