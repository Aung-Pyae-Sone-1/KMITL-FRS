import User from "@/models/User";

// What "banned right now" means, in one place so every check agrees.
// A ban with an end date (bannedUntil) stops counting by itself once that moment passes:
// no background job is needed. A ban without one lasts until an admin lifts it.

export const MAX_BAN_DAYS = 7;

type BanFields = { banned?: boolean | null; bannedUntil?: Date | null };

export function isBanActive(user: BanFields | null | undefined): boolean {
  if (!user?.banned) return false;
  return !user.bannedUntil || new Date(user.bannedUntil).getTime() > Date.now();
}

/** The same rule as a database filter. */
export function activeBanFilter() {
  return { banned: true, $or: [{ bannedUntil: null }, { bannedUntil: { $gt: new Date() } }] };
}

/** What a banned person is told when they try to log in. */
export function banMessage(user: BanFields): string {
  if (!user.bannedUntil) return "This account has been banned.";
  const until = new Date(user.bannedUntil).toLocaleString("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `This account is banned until ${until} (Bangkok time).`;
}

/**
 * Tidies up a ban that has run out. The ban already stopped counting (see isBanActive), so this
 * is only housekeeping: if the update fails, nothing is broken and we carry on.
 */
export async function clearExpiredBan(userId: unknown, user: BanFields) {
  if (!user.banned || isBanActive(user)) return;
  await User.updateOne(
    // The date check stops this from erasing a new ban placed a moment ago.
    { _id: userId, banned: true, bannedUntil: { $lte: new Date() } },
    { $set: { banned: false }, $unset: { bannedAt: 1, bannedUntil: 1 } }
  ).catch((err) => console.error("CLEAR_EXPIRED_BAN_ERROR:", err));
}
