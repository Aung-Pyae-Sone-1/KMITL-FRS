/**
 * Rate limiting backed by MongoDB.
 *
 * WHY MONGODB? On Vercel every request may run on a different serverless instance, and an
 * instance's memory is thrown away when it goes idle. A counter kept in a JS variable would
 * therefore be per-instance and easy to bypass. MongoDB is already shared by all instances,
 * so we keep the counters there (no new service, no new cost). Trade-off: one extra database
 * round trip per protected request (a few ms). Redis/Upstash would be faster, but it is one
 * more account and one more secret for a demo of ~7 users.
 *
 * HOW IT WORKS (fixed window): one document per key, e.g. "login:ip:1.2.3.4":
 *   { key, count, expiresAt }
 * The first hit creates it with expiresAt = now + window. Later hits only add 1 to count.
 * When expiresAt has passed, the next hit starts a new window (count back to 1). MongoDB's TTL
 * index also deletes expired documents, but only about once a minute, so we must not rely on
 * it for correctness: the "has the window passed?" check is done inside the update itself.
 * The whole read-modify-write is ONE atomic findOneAndUpdate, so parallel requests cannot
 * both read "4" and both write "5".
 *
 * FAIL-OPEN: if the rate-limit store itself errors, we log it and ALLOW the request.
 * Reason: these routes need MongoDB anyway (if the database is really down, login fails by
 * itself), so failing closed would add no safety there. It would only turn a small, limiter-only
 * fault (a missing index permission, a transient error) into "nobody can log in", which is worse
 * for a demo than a short period without throttling. The error is always logged.
 */
import mongoose from "mongoose";
import { createHash } from "crypto";
import connectDB from "@/lib/mongodb";

const RateLimitSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, required: true, default: 0 },
  // TTL index: MongoDB removes the document shortly after this date.
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

const RateLimit =
  (mongoose.models.RateLimit as mongoose.Model<{ key: string; count: number; expiresAt: Date }>) ||
  mongoose.model("RateLimit", RateLimitSchema, "ratelimits");

export type RateLimitResult = {
  /** false when the caller is over the limit */
  allowed: boolean;
  /** how many seconds until the window ends (use for the Retry-After header) */
  retryAfterSec: number;
};

let indexesReady: Promise<unknown> | null = null;

/**
 * Atomically add 1 to the counter for `key` (starting a new window if needed) and say
 * whether the caller is still within `limit` hits per `windowSec` seconds.
 * Every call COUNTS as a hit, including the one that gets rejected.
 */
export async function hit(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
  try {
    await connectDB();
    indexesReady ??= RateLimit.init();
    await indexesReady;

    const now = new Date();
    const newExpiry = new Date(now.getTime() + windowSec * 1000);
    // Pipeline update: "if the old window is over (or the doc is new) start at 1, else add 1".
    const update = [
      {
        $set: {
          count: {
            $cond: [
              { $lt: [{ $ifNull: ["$expiresAt", new Date(0)] }, now] },
              1,
              { $add: [{ $ifNull: ["$count", 0] }, 1] },
            ],
          },
          expiresAt: {
            $cond: [{ $lt: [{ $ifNull: ["$expiresAt", new Date(0)] }, now] }, newExpiry, "$expiresAt"],
          },
        },
      },
    ];

    let doc;
    try {
      doc = await RateLimit.findOneAndUpdate({ key }, update, {
        upsert: true,
        returnDocument: "after",
        updatePipeline: true,
      });
    } catch (err: any) {
      // Two first-ever hits for the same key can race on the unique index (E11000).
      // The loser simply retries: the document now exists, so it becomes a normal update.
      if (err?.code !== 11000) throw err;
      doc = await RateLimit.findOneAndUpdate({ key }, update, {
        upsert: true,
        returnDocument: "after",
        updatePipeline: true,
      });
    }

    const retryAfterSec = Math.max(1, Math.ceil((doc!.expiresAt.getTime() - Date.now()) / 1000));
    return { allowed: doc!.count <= limit, retryAfterSec };
  } catch (err) {
    console.error("RATE_LIMIT_ERROR (failing open):", err);
    return { allowed: true, retryAfterSec: 0 };
  }
}

/** Forget a key (used to clear the per-email counter after a successful login). */
export async function reset(key: string): Promise<void> {
  try {
    await connectDB();
    await RateLimit.deleteOne({ key });
  } catch (err) {
    console.error("RATE_LIMIT_RESET_ERROR:", err);
  }
}

/** Give back one hit (used to un-count a successful login on the IP counter). Never below 0. */
export async function refund(key: string): Promise<void> {
  try {
    await connectDB();
    await RateLimit.updateOne({ key, count: { $gt: 0 } }, { $inc: { count: -1 } });
  } catch (err) {
    console.error("RATE_LIMIT_REFUND_ERROR:", err);
  }
}

/**
 * Client IP. On Vercel the platform sets x-forwarded-for itself (the first entry is the real
 * client), so it can be trusted there. On a plain server without a trusted proxy a client could
 * send its own header and pick a fresh "IP" each time, so only trust this behind a proxy you control.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Short, fixed-length key part so we do not store raw emails in the counter collection. */
export function keyPart(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

/** Ready-made 429 response with a Retry-After header and a readable message. */
export function tooManyRequests(retryAfterSec: number, message?: string): Response {
  const minutes = Math.max(1, Math.ceil(retryAfterSec / 60));
  return new Response(
    JSON.stringify({
      message: message ?? `Too many attempts. Please try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    }),
    {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": String(retryAfterSec) },
    }
  );
}

/** Limits in one place so they are easy to tune. Windows are in seconds. */
export const LIMITS = {
  loginPerEmail: { limit: 5, windowSec: 15 * 60 },
  loginPerIp: { limit: 20, windowSec: 15 * 60 },
  registerPerIp: { limit: 5, windowSec: 60 * 60 },
  googlePerIp: { limit: 20, windowSec: 15 * 60 },
} as const;
