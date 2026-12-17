// Booking dates are stored as "YYYY-MM-DD" text, so comparing the text compares the days.
// A booking is "current" when its date is today or later (today counts all day, whatever the
// hour), and "past" when the date is before today. "Today" is the date in Bangkok.
export function todayInBangkok() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}
