import mongoose from "mongoose";

// The admin's logbook: one line per ban, lifted ban or deleted account.
// Emails are stored as text (not a link to the user), so the line still makes sense
// after the account it talks about has been deleted.
const AdminActionSchema = new mongoose.Schema(
  {
    adminEmail: { type: String, required: true },
    action: { type: String, enum: ["ban", "unban", "delete"], required: true },
    targetEmail: { type: String, default: "" },
    detail: { type: String, default: "" }, // e.g. "3 days"
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.models.AdminAction || mongoose.model("AdminAction", AdminActionSchema);
