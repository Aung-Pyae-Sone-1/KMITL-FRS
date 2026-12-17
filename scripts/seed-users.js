/**
 * Creates (or resets) the 8 demo accounts (6 students, 1 visitor, 1 admin).
 *
 *   npm run seed:demo
 *
 * - Reads MONGODB_URI from .env.local.
 * - Safe to run again: it only touches the 8 demo emails below (upsert).
 * - Every demo account gets the default profile picture (/default_profile.png) when it has
 *   no picture yet (new, missing, null or empty). A picture a demo user uploaded is kept.
 * - Each account's password is the first part of its email (the text before the @),
 *   for example student1@kmitl.ac.th -> "student1", visitor@example.com -> "visitor",
 *   demoadmin@kmitl.ac.th -> "demoadmin".
 *   These are deliberately simple LOCAL demo passwords. Never use this on a public site.
 */
require("dotenv").config({ path: ".env.local" });
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const DEFAULT_AVATAR = "/default_profile.png"; // file in /public

const DEMO_USERS = [
  { name: "Demo Student 1", email: "student1@kmitl.ac.th" },
  { name: "Demo Student 2", email: "student2@kmitl.ac.th" },
  { name: "Demo Student 3", email: "student3@kmitl.ac.th" },
  { name: "Demo Student 4", email: "student4@kmitl.ac.th" },
  { name: "Demo Student 5", email: "student5@kmitl.ac.th" },
  { name: "Demo Student 6", email: "student6@kmitl.ac.th" },
  { name: "Demo Visitor", email: "visitor@example.com" },
  // The only way to get an admin is this script. Sign-up and Google login can never create one.
  { name: "Demo Admin", email: "demoadmin@kmitl.ac.th", role: "admin" },
];

async function main() {
  const { MONGODB_URI } = process.env;
  if (!MONGODB_URI) throw new Error("MONGODB_URI is not set (.env.local)");

  await mongoose.connect(MONGODB_URI);
  const users = mongoose.connection.collection("users");
  const now = new Date();

  for (const u of DEMO_USERS) {
    const role = u.role || (u.email.endsWith("@kmitl.ac.th") ? "student" : "user");
    const plainPassword = u.email.split("@")[0];
    const password = await bcrypt.hash(plainPassword, 10);
    await users.updateOne(
      { email: u.email },
      {
        $set: { name: u.name, email: u.email, role, password, updatedAt: now },
        $unset: { emailPending: "", verifyTokenHash: "", verifyTokenExpiry: "" },
        $setOnInsert: { gender: "prefer-not-to-say", banned: false, createdAt: now },
      },
      { upsert: true }
    );
    // Fix accounts that already exist without a picture; keep uploaded ones.
    await users.updateOne(
      { email: u.email, $or: [{ image: { $exists: false } }, { image: null }, { image: "" }] },
      { $set: { image: DEFAULT_AVATAR } }
    );
    console.log(`ok  ${u.email}  (${role})  password: ${plainPassword}`);
  }

  console.log(`\nDone: ${DEMO_USERS.length} demo accounts ready (including 1 admin).`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});
