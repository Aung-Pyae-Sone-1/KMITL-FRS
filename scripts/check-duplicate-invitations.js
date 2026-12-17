/**
 * Read-only. Run before first starting the app with the new unique index
 * (one invitation per person per booking):
 *
 *   node scripts/check-duplicate-invitations.js
 *
 * If it lists anything, remove the extra copies first, or MongoDB cannot build the index.
 */
require("dotenv").config({ path: ".env.local" });
const mongoose = require("mongoose");

async function main() {
  const { MONGODB_URI } = process.env;
  if (!MONGODB_URI) throw new Error("MONGODB_URI is not set (.env.local)");
  await mongoose.connect(MONGODB_URI);
  const duplicates = await mongoose.connection
    .collection("invitations")
    .aggregate([
      { $group: { _id: { reservation: "$reservation", receiver: "$receiver" }, ids: { $push: "$_id" } } },
      { $match: { "ids.1": { $exists: true } } },
    ])
    .toArray();
  for (const d of duplicates) console.log("duplicate invitations:", d.ids.join(", "));
  console.log(duplicates.length ? `${duplicates.length} duplicate group(s) found.` : "No duplicates: the index is safe to build.");
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Check failed:", err.message);
  process.exit(1);
});
