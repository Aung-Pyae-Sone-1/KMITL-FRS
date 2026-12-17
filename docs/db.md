# Database

**MongoDB** accessed through **Mongoose 9**. Connection string comes from `MONGODB_URI` (`.env.local`). Last updated: 2026-12-15 (co-working fields, unique indexes, `cancelReason`, expired invitations, default demo avatars).

## Connection (`lib/mongodb.ts`)
`connectDB()` connects once and caches the connection on `global.mongoose` so hot reloads and many requests reuse one connection. Every API route calls `await connectDB()` first. If `MONGODB_URI` is missing the module throws at import time.

Mongoose runs in **strict mode** (default): any field not in a schema is silently discarded on create/save.

## Collections

### `users` (`models/User.ts`)
| Field | Type | Notes |
|---|---|---|
| `name` | String | |
| `email` | String, unique, lower-cased and trimmed by the schema | Login identity. The session token carries the user id and email |
| `role` | `"student"`, `"user"` or `"admin"`, default `"user"` | `student`/`user` is set from the email domain by `lib/user-role.ts` (`@kmitl.ac.th` → student) and refreshed at login. `admin` is only created by `npm run seed:demo` and is never overwritten by that refresh |
| `banned` | Boolean, default `false` | Set and cleared by an admin (`POST /api/admin/users/ban`). A banned account cannot log in or use its session, and keeps all its data |
| `bannedAt` | Date | When the ban was set; removed on unban |
| `bannedUntil` | Date | When a timed ban ends by itself; empty = until an admin lifts it. Banned right now = `banned` and (no `bannedUntil` or it is in the future) |
| `password` | String | **bcrypt hash**. Absent for Google-only accounts |
| `image` | String | Google picture URL, `/avatars/<file>` path, or `/default_profile.png`. `npm run seed:demo` sets the default picture on every demo account that has none (uploaded pictures are kept) |
| `dob` | Date | |
| `address`, `phoneNumber` | String | |
| `gender` | `male | female | other | prefer-not-to-say`, default `prefer-not-to-say` | |
| `createdAt`, `updatedAt` | Date | automatic |

Added for account safety: `passwordChangedAt` (Date; logins made before it stop working), `emailPending` (Boolean; a student address not yet confirmed), `verifyTokenHash` and `verifyTokenExpiry` (`select: false`; removed once confirmed).

Password reset fields (added 2026-12-15): `resetTokenHash` (String, SHA-256 of the reset token) and `resetTokenExpiry` (Date). Both are `select: false`, so normal queries never load or return them. They are removed when the password is reset.

> Removed 2026-12-15: `cancellation_count`, `last_cancellation_date`, `ban_until` (cancellation penalty). Old documents may still contain them in MongoDB; they are ignored.

### `reservations` (`models/Reservation.ts`)
One collection holds both kinds of booking. `type` tells them apart.

| Field | Type | Notes |
|---|---|---|
| `type` | `"sports"` or `"coworking"`, default `"sports"` | Old documents have no `type`; the code treats "no type" as sports |
| `sport` | String, required | Sport name, or `"Co-Working"` for co-working bookings |
| `hostName` | String, required | |
| `hostEmail` | String, default `""` | The host's email (lower-case). Ownership checks compare it with the logged-in user. Links to the user **by text, not by id** |
| `date` | String, required | `YYYY-MM-DD` |
| `timeSlot` | String, required | e.g. `"06:00"`. Sports bookings made earlier may be `"6:00"`; the clash check treats both as one slot |
| `participants` | [String], default `[]` | |
| `minParticipants` | Number, default 2 | Set by the server from its own sport table (Football 6, Volleyball 6, Badminton 4, Table Tennis 2) |
| `hub` | String | Co-working only: `HM` or `KLLC` |
| `spaceId` | String | Co-working only: e.g. `hm-605-table` |
| `unitNumber` | Number | Co-working only: room/table number |
| `facility`, `unit`, `userName` | String | Co-working only: display text (`Open Tables (HM-605)`, `Table 3`, the host's name) |
| `status` | `"active"` or `"cancelled"`, default `"active"` | Cancel = soft delete |
| `cancelledAt` | Date | Set on cancel |
| `cancelReason` | `"host"`, `"declined"`, `"admin"` or null | Why it was cancelled: the host did it, or too many invitees said no / did not answer. Old cancelled bookings have null (shown as plain "Cancelled"). `"admin"` = an admin deleted the host's account (those bookings also have `hostEmail` emptied) |
| `cancelNote` | String, max 300 | The reason the host typed. Older cancellations have none ("No reason recorded") |
| `cancelledBy` | ObjectId → User | Who cancelled, taken from the login (host cancellations only) |
| `createdAt`, `updatedAt` | Date | automatic |

**Unique indexes (double-booking protection, updated 2026-12-15).** Both are *partial*: they only look at documents that are `status: "active"`, so a cancelled booking frees its slot.
- `uniq_active_sports_slot`: `sport + date + timeSlot`, only for `type: "sports"`.
- `uniq_active_coworking_unit_slot`: `hub + spaceId + unitNumber + date + timeSlot`, only for `type: "coworking"`.

If two people click at the same moment, MongoDB lets one in and rejects the other with duplicate-key error `11000`; the routes turn that into HTTP 409. Mongoose creates the indexes automatically the first time the model is used. **If the collection already holds two active bookings for the same slot, MongoDB cannot build the index** (an error is logged); cancel or delete one of them and restart.

**Old data.** Co-working bookings saved before 2026-12-15 lost their co-working fields (the schema used to drop them). They have no `type`, so they appear under Sports in My Reservations and are not covered by the new indexes. No migration was written: cancel them, or delete them in MongoDB. Old fields `canteen`, `totalSeats`, `reservations`, `time` are no longer written.

### `invitations` (`models/Invitation.ts`)
| Field | Type | Notes |
|---|---|---|
| `sender` | ObjectId → User | |
| `receiver` | ObjectId → User | |
| `reservation` | ObjectId → Reservation | |
| `status` | `pending | accepted | declined | expired`, default `pending` | `expired` is set (a) lazily once `expiresAt` has passed while still `pending`, and (b) when the reservation is cancelled automatically. Expired counts as a "no" for the more-than-half rule |
| `expiresAt` | Date | now + 1 hour |
| `createdAt`, `updatedAt` | Date | automatic |

**Indexes.** `invitations`: unique `reservation + receiver`; `receiver + createdAt`; `status + expiresAt`. `reservations` also has one on `hostEmail`. Before first starting with these, run `node scripts/check-duplicate-invitations.js`: duplicates would stop the unique index from being built.

## `ratelimits` (`lib/rate-limit.ts`)
One document per limit key: `{key, count, expiresAt}`. See docs/backend.md, "Rate limiting".

## `adminactions` (model `AdminAction`)
The admin's logbook. Emails are stored as text, so a line survives the deletion of the account (the deleted email is kept here on purpose).

| Field | Type | Notes |
|---|---|---|
| `adminEmail` | String | Who did it |
| `action` | `"ban"`, `"unban"` or `"delete"` | |
| `targetEmail` | String | The account affected |
| `detail` | String | Ban length, or bookings cancelled by a delete |
| `createdAt` | Date | When |

**Demo data.** `npm run seed:bookings` writes reservations and invitations with an extra field `demoSeed: true` (not in the models, used only by that script). Re-running it, or `-- --remove`, removes only those rows.

## Relationships

```
User ──< Invitation (sender)
User ──< Invitation (receiver)
Reservation ──< Invitation
Reservation --(hostEmail / hostName text)--> User     (no ObjectId reference)
```

## Rules enforced in code (not by the database)
- One active reservation per `sport + date + timeSlot` (sports) or per co-working unit + date + slot: checked in the POST routes **and** guaranteed by the unique indexes above.
- Cancelling a reservation deletes its invitations.
- More than 50% declined invitations cancel the reservation; invitations still `pending` then become `expired` (and are hidden from invitees). Declined and expired invitations both count toward the 50%.

## Changing the schema
Edit the file in `models/`, then update this document. There are no migrations; existing documents keep old fields until rewritten.
