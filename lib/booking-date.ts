// Booking dates are stored as "YYYY-MM-DD" text, so comparing the text compares the days.
// A booking is "current" when its date is today or later (today counts all day, whatever the
// hour), and history when the date is before today. "Today" is the date in Bangkok.
function todayInBangkok() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

// MongoDB filters for the two groups. Every booking matches exactly one of them.
export function currentBookings() {
  return { date: { $gte: todayInBangkok() } };
}

export function pastBookings() {
  return { date: { $lt: todayInBangkok() } };
}
