/**
 * Empties the database except the accounts.
 *
 *   npm run refresh:bookings             (asks you to type "yes" first)
 *   npm run refresh:bookings -- --yes    (no question, for use in other scripts)
 *
 * - Reads MONGODB_URI from .env.local.
 * - Deletes EVERY booking and invitation (demo ones and real ones), the admin activity log and
 *   anything else that is not an account. This cannot be undone.
 * - "users" is never touched: bans, roles, passwords and pictures stay as they are.
 * - "ratelimits" is also kept: it is the protection against guessing passwords, not app data.
 */
require("dotenv").config({ path: ".env.local" });
const mongoose = require("mongoose");
const readline = require("readline");

const KEEP = ["users", "ratelimits"];

// Resolves with what was typed, or "" if the input ends without an answer.
function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.on("close", () => resolve(""));
    rl.question(question, (answer) => {
      resolve(answer);
      rl.close();
    });
  });
}

async function main() {
  const { MONGODB_URI } = process.env;
  if (!MONGODB_URI) throw new Error("MONGODB_URI is not set (.env.local)");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection;
  const names = (await db.db.listCollections({ type: "collection" }).toArray())
    .map((c) => c.name)
    .filter((n) => !KEEP.includes(n) && !n.startsWith("system."))
    .sort();
  const countAll = async () => {
    const counts = {};
    for (const n of [...names, "users"]) counts[n] = await db.collection(n).countDocuments();
    return counts;
  };

  const before = await countAll();
  console.log(`Database: ${db.name} on ${db.host}`);
  console.table(before);

  if (!process.argv.includes("--yes")) {
    const answer = await ask(`Delete everything above except users? Type yes: `);
    if (answer.trim().toLowerCase() !== "yes") {
      console.log("\nNothing was deleted.");
      return mongoose.disconnect();
    }
  }

  // deleteMany keeps the collections and their indexes (the double-booking protection).
  for (const n of names) await db.collection(n).deleteMany({});

  const after = await countAll();
  console.log("\nBefore and after:");
  console.table(Object.fromEntries(Object.keys(after).map((n) => [n, { before: before[n], after: after[n] }])));
  console.log(`Accounts kept: ${after.users}${after.users === before.users ? " (unchanged)" : " (CHANGED, check this)"}.`);
  console.log("To refill the demo bookings: npm run seed:bookings");
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("Refresh failed:", err.message);
  await mongoose.disconnect();
  process.exit(1);
});
