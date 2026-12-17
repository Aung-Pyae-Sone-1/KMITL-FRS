# Backend

The backend is the set of **Next.js API routes** (`route.ts` files exporting `GET`, `POST`, `PATCH`, `DELETE`). Each returns JSON. There is no separate server. Last updated: 2026-12-15 (server-side login, NextAuth removed, penalty removed, fixes after the database test, invitation expiry and the Invitations page data, cancelled reservations list).

## Environment variables
| Variable | Used by | Required |
|---|---|---|
| `MONGODB_URI` | `lib/mongodb.ts`, `scripts/seed-users.js` | **Yes** |
| `JWT_SECRET` | `lib/auth.ts` (signs and checks the session cookie) | **Yes** |
| `GOOGLE_CLIENT_ID` | `/auth/google` | For Google login |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | browser (`login.tsx`) | For Google login |
| `TRUST_PROXY` | `lib/rate-limit.ts` | Optional. `true` = believe the `x-forwarded-for` header for the client IP (only when a proxy you control sets it). Default (unset) = ignore the header |
| `MAX_USERS` | `lib/auth.ts` `checkSignupAllowed()` | Optional. When set, no new account is created once that many users exist (register and first Google sign-in). Unset = no limit |

## Helpers (`lib/`)
- `mongodb.ts`: cached `connectDB()`.
- `password-rules.ts`: `MIN_PASSWORD_LENGTH` (6), `MAX_PASSWORD_BYTES` (72, the most bcrypt reads) and `passwordProblem()`, used by sign-up and reset.
- `email-verification.ts`: prints the confirmation link for a `@kmitl.ac.th` sign-up; only a hash of the token is stored.
- `types.ts`: the shapes the screens receive.
- `user-role.ts`: `getRoleFromEmail(email)` returns `"student"` if the email ends with `@kmitl.ac.th`, else `"user"` (it can never return `"admin"`). `resolveRole(storedRole, email)` is what login uses: an account already stored as `"admin"` stays admin, anyone else follows the email domain, except that a student address not yet confirmed (`emailPending`) stays `"user"`. `isAppRole(value)` checks that a value is one of `student | user | admin`.
- `ban.ts`: `isBanActive(user)` is the one definition of banned: `banned` is true and `bannedUntil` is empty or in the future. A timed ban therefore ends by itself; `clearExpiredBan` then tidies the fields when the account is next seen (best effort). `banMessage(user)` the login text, `MAX_BAN_DAYS` = 7.
- `auth.ts`: the login system.
  - `createSessionToken(user)` signs a 7-day JWT `{sub (user id), email, name, role}`.
  - `setSessionCookie(res, token)` / `clearSessionCookie(res)`: cookie `session`, `httpOnly`, `sameSite=lax`, `secure` in production, path `/`, 7 days.
  - `await getSessionUser(req)` (async) verifies the cookie, then **loads the account from the database** and returns `{id, email, name, role}` or `null` (no or bad cookie, account deleted, or a ban that is active, see `ban.ts`). The values, role included, come from the database, so a ban or role change takes effect on the next request although the cookie lasts 7 days. Cost: one small query per protected request. **Every protected route calls this first and answers 401 (`unauthorized()`) when it is null.**
  - `refuseAdmin(session)` returns a 403 ("Admins cannot make bookings or use user features.") for admins. Used by the reservation (GET, POST, DELETE), co-working booking, invitation send and respond, profile update and avatar upload routes. Sending an invitation **to** an admin is refused (403 "This user cannot be invited."), and an admin does not count towards a sport's minimum players.
  - `requireAdmin(req)`: the gate for every admin route (`/api/admin/*`). Uses `getSessionUser`: 401 when it is null (including a banned admin), 403 when the role is not `admin`. Returns `{ok:true, admin}` or `{ok:false, response}`. Use: `const gate = await requireAdmin(req); if (!gate.ok) return gate.response;`
  - `checkSignupAllowed()` implements the `MAX_USERS` cap.

## Authentication
1. **Email + password:** `/api/register` stores a bcrypt hash and logs the new user in. `/api/login` compares the password and logs in. Both set the `session` cookie and return the user (`_id, name, email, image, role`); the token itself is **not** returned to the page.
2. **Google:** the browser gets a Google ID token; `/auth/google` verifies it (`google-auth-library`, audience `GOOGLE_CLIENT_ID`, verified email), finds or creates the user (subject to `MAX_USERS`), and sets the same cookie.
3. **Restore on refresh:** the page calls `GET /api/auth/me`; the server reads the cookie and returns the user (without the password hash), or 401.
4. **Logout:** `POST /api/auth/logout` clears the cookie.

**Rule for every route:** who is calling comes from the cookie, never from the request body or query string.

Notes: the cookie is httpOnly, so page JavaScript cannot read it. `sameSite=lax` means other websites cannot make the browser send it on cross-site POSTs. Emails are lower-cased and trimmed at login/registration and by the User schema. Login, register and Google login are rate limited (see [Rate limiting](#rate-limiting)).

## Rate limiting
**The problem:** anyone can call `/api/login` as fast as they like and try thousands of passwords, or call `/api/register` in a loop to fill the database. Rate limiting means "after N tries in a time window, say no for a while".

**Where the counters live, and why.** A counter must survive between requests. The simplest idea is a JavaScript variable (in-memory). That works with one server process, which is how you run locally. On a host like Vercel each request can run on a different short-lived instance, each with its own memory, so an attacker would get N tries per instance. We therefore keep counters in MongoDB, which every instance already shares. The options, honestly compared:

| Option | Good | Bad |
|---|---|---|
| In-memory variable | Fastest, zero setup | Per instance, lost on restart; useless on serverless |
| **MongoDB counter (chosen)** | No new service or secret; shared by all instances | One extra database round trip per protected request |
| Redis / Upstash | Fastest shared counter, built for this | A new account, new secret and new moving part |

**How it works** (`lib/rate-limit.ts`). Collection `ratelimits`, one document per key: `{key, count, expiresAt}`. Each attempt runs ONE atomic update: if the document is missing or its window has ended, start it at count 1 with `expiresAt = now + window`; otherwise add 1. Atomic matters: if we first read the count and then wrote it, 30 simultaneous requests could all read "4" and all be allowed. (We tested this: 30 parallel guesses gave exactly 5 allowed.) The TTL index lets MongoDB delete old documents, but it only runs about once a minute, so the "has the window ended?" test is done inside the update, not left to the TTL.

**Keys and limits** (the table is `LIMITS` in `lib/rate-limit.ts`; windows are fixed, not sliding):
| Route | Key | Limit |
|---|---|---|
| `/api/login` | `login:ip:<ip>` | 20 attempts per 15 min |
| `/api/login` | `login:email:<sha256 of lower-cased email>` | 5 attempts per 15 min |
| `/api/register` | `register:ip:<ip>` | 5 per hour |
| `/auth/google` | `google:ip:<ip>` | 20 per 15 min |
| `/api/forgot-password` | `forgot:ip:<ip>` | 5 per hour |
| `/api/forgot-password` | `forgot:email:<sha256 of lower-cased email>` | 3 per hour |

The per-IP numbers in this table are for `TRUST_PROXY=true`. Without it (the default) they are **5 times larger** (login 100, register 25, google 100, forgot 25) because everyone shares one counter, see the trade-offs below. Forgot-password counts every request, whether or not the email has an account, so a 429 reveals nothing about which emails exist.

- Login counts every attempt before checking the password (so parallel guesses cannot slip through). A **successful** login deletes the email counter and gives the IP its hit back. The IP counter is deliberately not cleared, so an attacker cannot wipe it by logging into their own account in between.
- The IP is checked first, so a blocked IP cannot make the database grow with new email counters. Emails are hashed so raw addresses are not stored in the counter collection.
- Register counts every attempt, even invalid ones, so junk floods are throttled too.

**What the caller sees:** HTTP **429**, header `Retry-After: <seconds>`, body `{"message":"Too many attempts. Please try again in about N minutes."}`. The login page shows `data.message` in a pop-up bar, so no frontend change was needed.

**Fail-open choice.** If the limiter's own database call throws, we log `RATE_LIMIT_ERROR` and let the request through. If MongoDB is truly down, login fails anyway because the route needs the database, so "fail-closed" would add no protection there. It would only turn a small limiter-only fault into "nobody can log in". For a small demo, availability wins; the logged error tells you to look.

**Trade-offs to know:**
- **Lockout:** once an email has used its 5 tries, even the right password is refused until the window ends (up to 15 minutes). That is the price of per-account limiting: someone can lock a victim out of one account.
- **Shared IPs:** many students on one campus network share an IP, so the per-IP limits (20 logins per 15 min) could trip for innocent users. Raise the limit if that happens.
- **The IP header is only believed when you say so (`TRUST_PROXY=true`).** `x-forwarded-for` is just a header: a proxy you control (Vercel, nginx) overwrites it with the real address, but on a plain server the client writes it, so an attacker could send a new fake address with every request and get a fresh counter each time. So by default (`TRUST_PROXY` unset) we ignore the header and put **every client in one shared bucket named `shared`**. Nobody can dodge a shared counter. The cost is that one noisy client can use up the IP allowance of everybody, so the per-IP allowances are multiplied by 5 (`IP_FACTOR` in `lib/rate-limit.ts`); the per-email limits (the real protection of each account) are not affected. A Next.js route cannot read the raw network address, which is why we cannot simply use the real IP without a proxy.
- Fixed windows allow a burst across a window boundary; acceptable here.

**Changing the limits:** edit the numbers in `LIMITS` in `lib/rate-limit.ts` (`limit` = tries, `windowSec` = seconds) and restart. There are no environment variables. To reset a locked account while testing, delete its document: use MongoDB to run `db.ratelimits.deleteMany({})`, or wait for the window.

## API reference
"Login required" means a valid `session` cookie, otherwise **401** `{message:"Please log in."}`.

### Auth and users
| Route | Method | Login | Body / query | Behaviour | Responses |
|---|---|---|---|---|---|
| `/api/register` | POST | no | `name, email, password, confirmPassword` | Required fields (wrong types are a 400); password at least 6 characters (`MIN_PASSWORD_LENGTH` in `lib/password-rules.ts`, the same rule as reset); passwords must match; email unique; `MAX_USERS` cap; bcrypt hash (cost 10); role from email; sets cookie | 201 `{user}`; 400 (also too-short password); 403 sign-up full; 429 too many; 500 |
| `/api/login` | POST | no | `email, password` | `bcrypt.compare`; same error for unknown email, Google-only account and wrong password; a banned account gets no cookie (checked only after the password matched); refreshes role; sets cookie | 200 `{user}`; 400; 401 "Invalid email or password"; 403 "This account is banned until <date and time> (Bangkok time)." or "This account has been banned."; 429 too many; 500 |
| `/auth/google` | POST | no | `credential` | Verify Google token, find or create user, set cookie (not for a banned account). Path has no `/api` | 200 `{user}`; 400; 401; 403 sign-up full or account banned; 429 too many; 500 |
| `/api/auth/me` | GET | yes | | Current user without password | 200 `{user}`; 401 |
| `/api/auth/logout` | POST | no | | Clears the cookie | 200 |
| `/api/forgot-password` | POST | no | `email` | Step 1 of password reset. If the email exists: makes a random token, stores only its SHA-256 hash + a 15-minute expiry on the user, and **prints the link `<origin>/reset-password/<token>` in the server terminal** (no email service). The reply is identical whether or not the email exists | 200 generic message; 400 no email; 429 too many (limits above); 500 |
| `/api/reset-password` | POST | no | `token, password` | Step 2. Hashes the token, finds a user with that hash and an unexpired expiry, sets the new bcrypt password and removes the token in one atomic update (single use). Password must be 6 characters to 72 bytes (`lib/password-rules.ts`). Sets `passwordChangedAt`, so every earlier login stops working | 200; 400 bad/expired token or short password; 500 |
| `/api/verify-email` | GET | no | `?token=` | Confirms a student address (single use, 24 hours): sets role `student`, then redirects to `/` | 307; 400 bad or expired |
| `/api/user/update` | PATCH | yes | any of `name, dob, address, phoneNumber, gender` | Updates **the logged-in user** only, and only those fields. Returns the user without password | 200 `{user}`; 400 invalid value; 404; 500 |
| `/api/user/upload-avatar` | POST (multipart) | yes | `avatar` file | For the logged-in user. jpeg/png/webp/gif ≤ 5 MB; writes `public/avatars/<email>_<time>.<ext>`; removes the old file; saves URL. Returns user without password | 200 `{user}`; 400; 404; 500 |
| `/avatars/<file>` | GET | no | | Serves uploaded pictures that `npm run start` does not serve from `public/` (files added after the build). Plain `jpg/png/webp/gif` file names only | 200; 404 |

### Admin (admin only: 401 not logged in, 403 not an admin)
| Route | Method | Body | Behaviour | Responses |
|---|---|---|---|---|
| `/api/admin/users/ban` | POST | `userId, banned, durationDays?` | `banned:true` with `durationDays` (whole number 1 to 7) ends by itself; without it the ban lasts until lifted. Banning again replaces the length and keeps `bannedAt`. `banned:false` lifts it and clears the dates (`durationDays` ignored). Admins cannot be banned | 200 `{message, user}`; 400 bad `userId`, `banned` or `durationDays`; 403; 404; 500 |
| `/api/admin/users/details` | GET | `?userId=` | Profile fields (never password or reset fields), `banActive`, `hostedCount`, `activeCount`, `cancellationCount` and the newest 50 `cancellations` with `cancelNote` | 200; 400; 404; 500 |
| `/api/admin/cancellations` | GET | `?q=` | Users who cancelled, most cancellations first: `{total, users:[{name,email,count,lastCancelledAt,items}]}` (newest 50 items each). Only `cancelReason: "host"`, past and current; bookings of deleted accounts have no email and are left out | 200; 500 |
| `/api/admin/log` | GET | | The latest 100 admin actions (ban, unban, delete), newest first, written by the ban and delete routes through `lib/admin-log.ts`. Read only. A failed log write is reported in the server terminal and does not undo the action | 200; 500 |
| `/api/admin/users` | GET | `?q=` | Accounts, newest first, at most 200; `q` searches name and email literally. Fields: `_id, name, email, role, banned, bannedAt, createdAt, image, activeBookings` (bookings they host), `bannedUntil, banActive, cancelCount, lastCancelReason`. Never the password or reset fields. Also returns `me`, the caller's id | 200 `{me, users}`; 500 |
| `/api/admin/users` | DELETE | `userId` (body or query) | Permanently deletes an account (see Deleting an account). Admin accounts, yourself included, cannot be deleted | 200 `{message, cancelledBookings, removedFromBookings, deletedInvitations}`; 400 bad `userId`; 403 target is an admin; 404; 500 |
| `/api/admin/stats` | GET | `?period=current\|past`, `?range=7\|14\|30\|all` (current) or `7\|30\|90\|all` (past), default all | Booking counts: totals, `series` per day (empty days as zero, at most 366), `dots` (one per booking: date, hour, place, category, unit, cancelled, host name, who cancelled and why; at most 600), cancel reasons. No emails. Current = booking date today or later (all day, Bangkok date), past = before today (`lib/booking-date.ts`). "Active" = not cancelled | 200; 400; 500 |
| `/api/admin/stats/logs` | GET | `period`, `range`, `date`, `sort=newest\|oldest\|category` (default newest; category = sports A to Z then co-working), `category=Football\|Volleyball\|Badminton\|Table Tennis\|Co-working`, `q`, `limit` (max 100, default 50), `skip` (max 5000) | `{total, lines}`. One `booked` event per booking (`level` value `INFO`, at `createdAt`) and one `cancelled` event (at `cancelledAt`): `level` `WARN` by the host, `ERROR` when invitees declined or an admin deleted the account. The raw level values are never shown on screen. Lines carry user name, email and reason. `q` is matched as plain text | 200; 400; 500 |

**Deleting an account**, in this order (the account goes last, so a failed run can be repeated):
1. Every upcoming not-cancelled booking they host (finished ones stay as they were, so history numbers do not change) becomes `cancelled` with `cancelReason: "admin"`.
2. Their invitations to other people's not-cancelled bookings are deleted, which removes them from those bookings (the >50% "no" rule is not re-run at that moment), as is every pending invitation they sent or received. Accepted or declined answers on cancelled bookings are kept.
3. All their bookings stay for the statistics, but `hostEmail` is emptied so a later sign-up with the same email does not inherit them.
4. An uploaded picture in `public/avatars` is deleted (only if the path resolves inside that folder).
5. The user document is deleted. Deleting is not a ban: the same email can sign up again.

Where the deleted person would be named through their account, `GET /api/reservation` answers "Deleted user". The booking's stored `hostName` is unchanged.

### Sports reservations: `/api/reservation` (login required)
| Method | Input | Behaviour |
|---|---|---|
| GET | `?date=&sport=` | `{slots:["06:00",...]}` of active bookings for that sport and date |
| GET | (no query) | `{owned, received, cancelled}` for the logged-in user. `cancelled`: the last 20 bookings you hosted that are cancelled, newest first (with `cancelReason` and, for auto-cancelled ones, `invitationDetails`). `owned`: active reservations that are not over yet, with `hostEmail` = your email, each with `invitationDetails[{email,status}]`. `received`: your invitations of **every status** (`pending`, `accepted`, `declined`, `expired`; newest first, last 50; `status` is the invitation's, `reservationStatus` the booking's; `expired` or `pending` ones of a cancelled booking are left out) with the reservation, `senderName`, `invitationId`, `expiresAt`. Before answering, the route runs `expireOverdueInvitations()` (`lib/invitations.ts`) |
| POST | `sport, date, timeSlot, invitees` | Host is the logged-in user. `sport` must be one of Football, Volleyball, Badminton, Table Tennis (400). Date and time are checked (see Date and time below, 400). **Minimum players enforced on the server:** `invitees` is a list of emails; the host plus the different, registered, non-admin people in it must reach the sport's minimum (Football 6, Volleyball 6, Badminton 4, Table Tennis 2), otherwise 400. `minParticipants` in the body is ignored. 409 if an active sports booking has the same sport, date and slot. **The invitations are created by this same request**; if that fails the booking is removed. The 201 reply is the booking plus `notInvited` (addresses with no usable account) |
| DELETE | `?id=`, body `{reason}` | **Only the host** (403 otherwise). `reason` is required: 3 to 300 characters after trimming (400). A booking whose slot is over cannot be cancelled (400). Marks `cancelled` with `cancelledAt`, `cancelReason: "host"`, `cancelNote`, `cancelledBy` (from the session) and deletes its invitations. Response `{message:"Canceled"}`. No penalty. 400 missing or malformed id; 404 not found; 200 if already cancelled |

**Date and time** (`parseSlot` in `lib/booking-date.ts`, both booking routes): `date` is a real `YYYY-MM-DD`, the time is a whole hour from 06:00 to 19:00, and the slot must not be over (Bangkok time; the current hour can still be booked). New bookings are stored as `06:00`; older sports rows stored as `6:00` still count as the same slot.

### Co-working: `/api/coworkspace` (login required; `route.ts` delegates to `coworkspace.ts`)
- **Server space list** (must match the UI list): `hm-private-room` (2), `hm-605-table` (12), `hm-7f-table` (6) for hub HM; `kllc-meeting-room` (2), `kllc-karaoke` (1), `kllc-game-room` (1) for hub KLLC.
- **POST** `{hub, spaceId, unitNumber, date, time, ...}`: host is the logged-in user. All fields required; date and time checked as above; `spaceId` must belong to `hub`; **"Private Room" requires role `student`** (403); unit between 1 and the space's total; 409 on conflict; creates the reservation with `type:"coworking"`, `hub`, `spaceId`, `unitNumber`, `facility`, `unit`, `userName`, minimum 1. 409 on conflict, also when the unique index catches a simultaneous request.
- **GET** `?hub=&date=&time=&spaceId=`: lists active (not cancelled) `type:"coworking"` reservations matching the filters, newest first, with only `hub, spaceId, unitNumber, date, timeSlot` (no names or emails). The co-working screen uses it to cross out taken units.

### Invitations (login required)
| Route | Method | Body | Behaviour |
|---|---|---|---|
| `/api/invitation/send` | POST | `email, reservationId` | Not used by the screens any more (booking creates its own invitations). Sender is the logged-in user. The reservation must exist, be active, and be **hosted by the sender** (403). Receiver found by email (404). 409 if already invited. Creates a `pending` invitation expiring in 1 hour |
| `/api/invitation/respond` | POST | `invitationId, response` | `response` must be `accepted` or `declined` (400). Only the **receiver** can respond (403). 410 if missing, expired (an overdue one is first marked `expired`), or its reservation is already cancelled. On `declined`, if "no" invitations (declined **or expired**, owner decision 2026-12-15; switch `EXPIRED_COUNTS_AS_NO` in `lib/invitations.ts`) are **more than half** of all invitations for that reservation, the reservation becomes `cancelled` (with `cancelledAt`) and every invitation still `pending` is set to `expired`. `GET /api/reservation` also hides pending invitations whose reservation is cancelled |

## Business rules (server side)
- Role from email domain; only students book private co-working rooms. The `admin` role is never given by sign-up, Google login or the profile update: only `npm run seed:demo` (or a direct database edit) creates an admin.
- A host must give a reason to cancel. The host and admins can read it, and admins see how often each person cancels. It is information only: **no penalty**, nothing is blocked automatically. Cancellations by the >50% rule or by account deletion are not counted as the person's.
- A ban lasts 1 to 7 days or until lifted.
- A banned account cannot log in and its existing sessions stop working at once. Its data and bookings are kept (bookings are not cancelled, and others can still invite it). Unbanning restores access. Admins cannot be banned or deleted. Deleting an account is permanent and cancels the upcoming bookings they host.
- One active booking per sport, date and slot.
- Only the host cancels a reservation or invites people to it; only the invitee answers an invitation.
- Invitation expiry 1 hour, applied lazily by `expireOverdueInvitations()` (pending + `expiresAt` passed becomes `expired`, then the auto-cancel rule is checked for those bookings). More than 50% "no" (declined or expired) cancels the reservation.
- Cancellation: soft delete, frees the slot, **no penalty, and no automatic ban**.
- Minimum participants per sport (Football 6, Volleyball 6, Badminton 4, Table Tennis 2) is enforced by the server in `POST /api/reservation`, which creates the invitations itself, and is also checked in the browser (`sport.tsx`) for a faster message.
- Double booking: the same sport, date and slot (or the same co-working unit, date and slot) cannot be active twice; the database's partial unique indexes back up the check (409).
- Sign-up stops at `MAX_USERS` accounts when that variable is set.
- A password sign-up with a `@kmitl.ac.th` address is `user` until the printed link is opened; login then answers with a `notice` and prints a fresh link. Google sign-in on such an account confirms it and removes the unproven password. Accounts that existed before are unaffected.

## Removed on 2026-12-15
- NextAuth (`/api/auth/[...nextauth]`, `SessionProvider`, the `next-auth` package).
- `/api/reservation/[Id]` (duplicate cancel route that the UI never used).
- The cancellation penalty.
- The `localStorage["authToken"]` token.

## Known gaps (backend)
Tracked in [plan.md](../plan.md): reset and confirmation links are printed in the terminal, not emailed (fine locally; needs real email before going public); avatars stored on local disk (`public/avatars`, git-ignored); inconsistent error shapes (`message` vs `error`); logout does not revoke a copied cookie; Google login never tested for real; a booking can stay active with too few players while no more than half said no.

## Scripts
- `scripts/seed-users.js` (`npm run seed:demo`): the 8 demo accounts.
- `scripts/refresh-bookings.js` (`npm run refresh:bookings`): empties every collection except `users` and `ratelimits` (login throttling), after a typed `yes` (or `-- --yes`). Indexes and accounts are untouched. No undo.
- `scripts/check-duplicate-invitations.js`: read-only; lists duplicate invitations that would stop the unique index from being built.
- `scripts/seed-bookings.js` (`npm run seed:bookings`): demo bookings, invitations and cancellations with reasons for those accounts. Marked `demoSeed: true`; `-- --remove` deletes only the marked rows. Stops if the demo accounts are missing.
