// Booking dates are stored as "YYYY-MM-DD" text, so comparing the text compares the days.
// A booking is "current" when its date is today or later (today counts all day, whatever the
// hour), and history when the date is before today. "Today" is the date in Bangkok.
function todayInBangkok() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

export const addDays = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);

// MongoDB filters for the two groups. Every booking matches exactly one of them.
export function currentBookings() {
  return { date: { $gte: todayInBangkok() } };
}

// The time picker on the Current and History tabs. Returns null for a value it does not offer.
// "from" and "to" are the first and last day of the range ("" = no limit on that side).
export function bookingRange(period: string, range: string) {
  if (period !== "current" && period !== "past") return null;
  const past = period === "past";
  const offered = past ? ["7", "30", "90", "all"] : ["7", "14", "30", "all"];
  if (!offered.includes(range)) return null;

  const today = todayInBangkok();
  const days = range === "all" ? 0 : Number(range);
  const from = past ? (days ? addDays(today, -days) : "") : today;
  const to = past ? addDays(today, -1) : days ? addDays(today, days - 1) : "";
  const date: Record<string, string> = {};
  if (from) date.$gte = from;
  if (to) date.$lte = to;
  return { past, from, to, filter: { date } };
}
