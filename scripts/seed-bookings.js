/**
 * Fills the database with demo bookings, invitations and cancellations (with reasons),
 * so the admin pages have something to show at once.
 *
 *   npm run seed:demo                     (first, creates the demo accounts)
 *   npm run seed:bookings                 (writes the demo bookings)
 *   npm run seed:bookings -- --remove     (takes them out again)
 *
 * - Reads MONGODB_URI from .env.local.
 * - Safe to run again: everything it writes is marked demoSeed: true, and only marked rows are
 *   removed. Bookings made in the app are never touched. It never creates or changes accounts.
 * - Dates are counted from today, so there are always past and upcoming bookings.
 */
require("dotenv").config({ path: ".env.local" });
const mongoose = require("mongoose");

// A date `n` days from today in Bangkok, as "YYYY-MM-DD".
const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
const ago = (days) => new Date(Date.now() - days * 86400000);
// Hosts and players: 1 to 6 = the demo students, "v" = the demo visitor. The admin never takes part.
const email = (who) => (who === "v" ? "visitor@example.com" : `student${who}@kmitl.ac.th`);
const PLAYERS = [1, 2, 3, 4, 5, 6, "v"];

// Players needed including the host (same numbers as app/api/reservation/route.ts).
const MIN_PLAYERS = { Football: 6, Volleyball: 6, Badminton: 4, "Table Tennis": 2 };

// Co-working spaces (same ids and names as app/api/coworkspace/coworkspace.ts).
const SPACES = {
  private: { hub: "HM", spaceId: "hm-private-room", facility: "Private Room (HM)", word: "Room" }, // students only
  t605: { hub: "HM", spaceId: "hm-605-table", facility: "Open Tables (HM-605)", word: "Table" },
  t7f: { hub: "HM", spaceId: "hm-7f-table", facility: "Open Tables (HM 7th Floor)", word: "Table" },
  meeting: { hub: "KLLC", spaceId: "kllc-meeting-room", facility: "Meeting Room (KLLC)", word: "Room" },
  karaoke: { hub: "KLLC", spaceId: "kllc-karaoke", facility: "Karaoke Room (KLLC)", word: "Room" },
  game: { hub: "KLLC", spaceId: "kllc-game-room", facility: "Game Room (KLLC)", word: "Room" },
};

// Sports: [sport, days from today, hour, host, invited players, their answers]
// An answer: "a" accepted, "p" still waiting, "d" declined, "e" expired. No more than half say no.
const SPORTS = [
  // past
  ["Badminton", -9, "17:00", 1, [2, 3, 4], "aaa"],
  ["Football", -6, "16:00", 2, [1, 3, 4, 5, 6], "aaaad"],
  ["Table Tennis", -2, "12:00", 3, [4], "a"],
  // upcoming
  ["Badminton", 1, "18:00", 5, [1, 2, 6], "aap"],
  ["Volleyball", 3, "15:00", 4, [1, 2, 3, 5, 6], "aaapp"],
  ["Table Tennis", 5, "11:00", 1, [6], "p"],
  ["Football", 6, "17:00", 6, [1, 2, 3, 4, 5], "aappe"],
  ["Table Tennis", 2, "16:00", "v", [3], "a"],
];

// Co-working: [space, unit number, days from today, hour, host]
const ROOMS = [
  // past
  ["private", 1, -7, "10:00", 2],
  ["t605", 3, -4, "13:00", 6],
  // upcoming
  ["meeting", 1, 1, "14:00", 3],
  ["t7f", 2, 2, "10:00", 1],
  ["private", 2, 3, "09:00", 4],
  ["karaoke", 1, 4, "19:00", 5],
  ["game", 1, 5, "18:00", 6],
  ["t605", 5, 6, "08:00", "v"],
  ["t605", 6, 7, "11:00", 2],
];

// Cancelled by the person who booked.
// [sport or space, days from today, hour, host, days ago it was cancelled, reason]
const CANCELLED = [
  ["Badminton", -5, "17:00", 2, 6, "My class was moved to the same time."],
  ["Football", -1, "16:00", 2, 2, "It was raining too hard to play."],
  ["Table Tennis", 2, "13:00", 2, 1, "I am not feeling well."],
  ["private", 5, "13:00", 2, 0, "Our study group found another room."],
  ["Volleyball", 4, "17:00", 3, 1, "Two of my teammates cannot come."],
  ["Table Tennis", 6, "15:00", 3, 0, "Booked the wrong day by mistake."],
  ["meeting", 3, "10:00", 3, 3, "The project meeting was postponed."],
  ["Badminton", 7, "10:00", 1, 0, "I have a midterm exam that morning."],
  ["t605", 1, "14:00", 1, 2, "I will study at home instead."],
  ["karaoke", -3, "18:00", 5, 4, "A family visit came up."],
  ["game", 2, "12:00", "v", 1, "I can no longer be on campus that day."],
];

async function main() {
  const { MONGODB_URI } = process.env;
  if (!MONGODB_URI) throw new Error("MONGODB_URI is not set (.env.local)");
  const removeOnly = process.argv.includes("--remove");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection;
  console.log(`Database: ${db.name}`);
  const reservations = db.collection("reservations");
  const invitations = db.collection("invitations");

  const users = await db.collection("users").find({ email: { $in: PLAYERS.map(email) } }).toArray();
  if (!removeOnly && users.length < PLAYERS.length) {
    throw new Error("Demo accounts are missing. Run `npm run seed:demo` first.");
  }

  const oldInvites = await invitations.deleteMany({ demoSeed: true });
  const oldBookings = await reservations.deleteMany({ demoSeed: true });
  if (oldBookings.deletedCount || removeOnly) {
    console.log(`Removed ${oldBookings.deletedCount} old demo bookings and ${oldInvites.deletedCount} invitations.`);
  }
  if (removeOnly) return mongoose.disconnect();

  const user = (who) => users.find((u) => u.email === email(who));
  const written = []; // bookings that really went in, for the summary
  const invited = {}; // invitation status -> count
  let skipped = 0;

  async function add(host, fields, players = [], answers = "") {
    const createdAt = ago(7 + (written.length % 7) + written.length / 48); // spread out, before any cancellation
    const doc = {
      _id: new mongoose.Types.ObjectId(),
      hostName: user(host).name,
      hostEmail: email(host),
      status: "active",
      cancelledAt: null,
      cancelReason: null,
      participants: [],
      ...fields,
      demoSeed: true,
      createdAt,
      updatedAt: createdAt,
    };
    try {
      await reservations.insertOne(doc);
    } catch (err) {
      // The slot is already taken by a booking made in the app: leave that one alone.
      if (err.code !== 11000) throw err;
      skipped++;
      return;
    }
    written.push({ ...doc, host });
    if (!players.length) return;

    const STATUS = { a: "accepted", p: "pending", d: "declined", e: "expired" };
    await invitations.insertMany(
      players.map((p, i) => {
        const status = STATUS[answers[i]];
        invited[status] = (invited[status] || 0) + 1;
        // A waiting invitation gets a fresh hour; every other one was sent when the booking was made.
        const sentAt = status === "pending" ? new Date() : createdAt;
        return {
          sender: user(host)._id,
          receiver: user(p)._id,
          reservation: doc._id,
          status,
          expiresAt: new Date(sentAt.getTime() + 3600000),
          demoSeed: true,
          createdAt: sentAt,
          updatedAt: sentAt,
        };
      })
    );
  }

  const sportFields = (sport, d, timeSlot) => ({
    type: "sports", sport, date: day(d), timeSlot, minParticipants: MIN_PLAYERS[sport],
  });
  const roomFields = (space, unitNumber, d, timeSlot, host) => {
    const { hub, spaceId, facility, word } = SPACES[space];
    return {
      type: "coworking", sport: "Co-Working", userName: user(host).name, hub, spaceId, facility,
      unit: `${word} ${unitNumber}`, unitNumber, date: day(d), timeSlot, minParticipants: 1,
    };
  };

  for (const [sport, d, hour, host, players, answers] of SPORTS) {
    await add(host, sportFields(sport, d, hour), players, answers);
  }
  for (const [space, unitNumber, d, hour, host] of ROOMS) {
    await add(host, roomFields(space, unitNumber, d, hour, host));
  }
  for (const [what, d, hour, host, daysAgo, cancelNote] of CANCELLED) {
    const fields = SPACES[what] ? roomFields(what, 1, d, hour, host) : sportFields(what, d, hour);
    // Cancelling removes the invitations, the same as in the app, so none are written here.
    await add(host, {
      ...fields, status: "cancelled", cancelledAt: ago(daysAgo), cancelReason: "host",
      cancelNote, cancelledBy: user(host)._id,
    });
  }
  // One booking that failed because the invited friends said no (or never answered).
  await add(6, { ...sportFields("Badminton", 3, "19:00"), status: "cancelled", cancelledAt: ago(1), cancelReason: "declined" }, [1, 2, 3], "dde");
  // One booking an admin removed when deleting its owner's account: no host left.
  await add(4, {
    ...sportFields("Table Tennis", 4, "09:00"), status: "cancelled", cancelledAt: ago(2),
    cancelReason: "admin", hostName: "Deleted user", hostEmail: "",
  });

  // Summary
  const today = day(0);
  const active = written.filter((b) => b.status === "active");
  const cancelled = written.filter((b) => b.status === "cancelled");
  const byUser = {};
  for (const b of cancelled.filter((b) => b.cancelReason === "host")) {
    byUser[email(b.host)] = (byUser[email(b.host)] || 0) + 1;
  }
  console.log(`\nWrote ${written.length} demo bookings${skipped ? ` (${skipped} skipped: slot already booked)` : ""}.`);
  console.table({
    "active, today or later": active.filter((b) => b.date >= today).length,
    "active, date passed": active.filter((b) => b.date < today).length,
    "cancelled by the user": cancelled.filter((b) => b.cancelReason === "host").length,
    "cancelled: invitees declined": cancelled.filter((b) => b.cancelReason === "declined").length,
    "cancelled: removed by admin": cancelled.filter((b) => b.cancelReason === "admin").length,
  });
  console.log("Cancellations by user:");
  console.table(byUser);
  console.log("Invitations by status:");
  console.table(invited);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("Seed failed:", err.message);
  await mongoose.disconnect();
  process.exit(1);
});
