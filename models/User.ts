import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    name: String,
    email: {
      type: String,
      unique: true,
      lowercase: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ["student", "user", "admin"],
      default: "user",
    },
    // Ban (set by an admin). A banned account keeps its data but may not use the app.
    // Not a role, so lifting the ban restores everything.
    banned: { type: Boolean, default: false },
    bannedAt: { type: Date },
    bannedUntil: { type: Date }, // when the ban ends by itself; empty = until an admin lifts it
    password: String,
    // A password sign-up with a @kmitl.ac.th address has visitor rights until the link is opened.
    emailPending: { type: Boolean },
    verifyTokenHash: { type: String, select: false },
    verifyTokenExpiry: { type: Date, select: false },
    passwordChangedAt: { type: Date }, // logins made before this moment stop working
    image: String,
    dob: {
      type: Date, 
    },
    address: {
      type: String,
    },
    phoneNumber: {
      type: String, 
    },
    // Password reset (see /api/forgot-password and /api/reset-password).
    // Only a SHA-256 hash of the token is stored; the real token exists only in
    // the link printed in the server terminal. select:false keeps these out of
    // normal queries, so they are never sent to the browser by accident.
    resetTokenHash: { type: String, select: false },
    resetTokenExpiry: { type: Date, select: false },
    gender: {
      type: String,
      enum: ["male", "female", "other", "prefer-not-to-say"],
      default: "prefer-not-to-say"
    },
  },
  { timestamps: true }
);

export default mongoose.models.User ||
  mongoose.model("User", UserSchema);
