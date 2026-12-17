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

// Bookable slots are whole hours, 06:00 to 19:00. A slot is over once its hour has passed.
function hourInBangkok() {
  return Number(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", hourCycle: "h23" }).slice(0, 2));
}

export function hasEnded(date: string, timeSlot: string) {
  const today = todayInBangkok();
  return date < today || (date === today && parseInt(timeSlot, 10) < hourInBangkok());
}

// Checks what the browser sent. New bookings are always stored as "06:00". Older sports bookings
// were stored as "6:00", so `both` lists the two spellings to search for when looking for a clash.
export function parseSlot(date: unknown, time: unknown) {
  if (typeof date !== "string" || typeof time !== "string") return { error: "Choose a date and a time." };
  const parsed = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed) || addDays(date, 0) !== date) {
    return { error: "That date is not valid." };
  }
  const hour = /^\d{1,2}:00$/.test(time) ? parseInt(time, 10) : NaN;
  if (!(hour >= 6 && hour <= 19)) return { error: "Choose an hourly slot from 06:00 to 19:00." };
  if (hasEnded(date, time)) return { error: "That time has already passed." };
  const short = `${hour}:00`;
  const padded = `${String(hour).padStart(2, "0")}:00`;
  return { date, time: padded, both: [short, padded] };
}
