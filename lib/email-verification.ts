import { createHash, randomBytes } from "crypto";
import User from "@/models/User";

const VALID_HOURS = 24;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// There is no email service, so (like password reset) the link is printed in the server terminal.
// Only a hash of the token is stored.
export async function printVerificationLink(req: Request, user: { _id: unknown; email: string }) {
  const token = randomBytes(32).toString("hex");
  await User.updateOne(
    { _id: user._id },
    { verifyTokenHash: hashToken(token), verifyTokenExpiry: new Date(Date.now() + VALID_HOURS * 60 * 60 * 1000) },
  );
  const origin = new URL(req.url).origin;
  console.log(`\n[email check] Link for ${user.email} (valid ${VALID_HOURS} hours):\n${origin}/api/verify-email?token=${token}\n`);
}

export const VERIFY_MESSAGE =
  "Open the link printed in the server terminal to confirm your KMITL email. Until then you have visitor rights.";
