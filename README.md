# KMITL FRS (Facility Reservation System)

A full-stack web app where KMITL students and visitors reserve **sports courts**, **co-working spaces**, and see **gym / pool information**. One Next.js project holds the screens (React) and the server (API routes), backed by MongoDB.

> **Want to run it right now? → [Jump to "Run it locally"](#run-it-locally)**

## Navigation

| Section | |
|---|---|
| **[Run it locally](#run-it-locally)** | Install, configure, start, first use, troubleshooting |
| [What the app does](#what-the-app-does) | Features and business rules |
| [Tech stack](#tech-stack) | Tools and versions |
| [Project structure](#project-structure) | Where things live |
| [Documentation for each part](#documentation-for-each-part) | `docs/` and the shared plan and progress files |
| [Git and pull requests](#git-and-pull-requests) | The two remotes and how work reaches the team repository |
| [Known gaps](#known-gaps) | What is unfinished |
| [Working on this project](#working-on-this-project) | Rules for keeping docs in sync |

---

## Run it locally

You need three things: **Node.js**, **a MongoDB database**, and a **`.env.local`** file. Total time: about 10 minutes.

### 1. Install Node.js
Install Node.js **20 or newer** (22 LTS recommended) from <https://nodejs.org>. Check:
```bash
node -v    # should print v20.x or higher
npm -v
```

### 2. Get a MongoDB database (pick ONE)

**Option A: MongoDB Atlas (free cloud database, no install)**
1. Create a free account at <https://www.mongodb.com/atlas> and create a free **M0** cluster.
2. *Database Access* → add a database user (username + password).
3. *Network Access* → add your current IP (or `0.0.0.0/0` for local testing only).
4. *Connect* → *Drivers* → copy the connection string. It looks like
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/kmitl-frs?retryWrites=true&w=majority`
   (put your own password in, and keep a database name such as `kmitl-frs` after the `/`).

**Option B: MongoDB on your own computer**
- With Docker: `docker run -d --name kmitl-mongo -p 27017:27017 mongo:7`
- Or install MongoDB Community Server from <https://www.mongodb.com/try/download/community> and start it.
- Your connection string is then: `mongodb://127.0.0.1:27017/kmitl-frs`

### 3. Install dependencies
From the project folder (the one containing `package.json`):
```bash
npm install
```

### 4. Create `.env.local`
Create a file named exactly `.env.local` in the project root (next to `package.json`):
```env
# Required
MONGODB_URI=mongodb://127.0.0.1:27017/kmitl-frs
JWT_SECRET=put-a-long-random-string-here

# Optional: only needed for "Sign in with Google"
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com

# Optional: stop creating new accounts once this many users exist (unset = no limit)
# e.g. 38 = the 8 demo accounts (including the admin) + 30 more
MAX_USERS=38

# Optional: set to true ONLY if a proxy you control (Vercel, nginx...) sits in front of the app.
# Leave it out when you run `npm run dev` on your own computer. See docs/backend.md, "Rate limiting".
# TRUST_PROXY=true
```
- `JWT_SECRET` can be any long random text. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
- **Without the Google variables the app still works**: email + password sign-up and login do not need them. The Google button will just say it is not configured.
- Never commit `.env.local` or share it. It holds secrets.
- Restart the dev server after you change this file.
- Login uses a **cookie named `session`** set by the server, so there is no token to configure on the browser side.

### 5. Create the demo accounts (optional but recommended)
```bash
npm run seed:demo
```
This creates (or resets) 8 accounts: `student1@kmitl.ac.th` to `student6@kmitl.ac.th` (role **student**), `visitor@example.com` (role **user**) and `demoadmin@kmitl.ac.th` (role **admin**). **Each password is the part of the email before the @**: `student1`, `student2`, ... `student6`, `visitor` and `demoadmin`. They are simple on purpose, for local use only. The script touches only those 8 emails, so it is safe to run again. The admin account is the only way to get the admin role: nobody can sign up as admin. The admin email ends in `@kmitl.ac.th`, so the email rule alone would make it a student, but a stored `admin` role is kept at login.

**Demo bookings (optional).** To give the admin pages something to show, after `npm run seed:demo` run:

```bash
npm run seed:bookings
```

It writes past and upcoming bookings plus cancellations with reasons for the demo students. Running it again replaces only the rows it created (marked `demoSeed: true`); bookings made in the app are left alone.

**Start from an empty booking book.** `npm run refresh:bookings` deletes **all** bookings, invitations and the admin activity log (not just demo rows) and keeps the accounts. It asks you to type `yes`; there is no undo.

### 6. Start the app
```bash
npm run dev
```
Open <http://localhost:3000>.

### 7. First use
1. Log in with a demo account, or choose **Sign up** and create your own (name, email, password; you are logged in straight away).
   - An email ending in **`@kmitl.ac.th`** becomes a **Student** (can book private co-working rooms). Any other email is a **User**.
2. Pick a category on the dashboard and make a booking.
3. To test invitations, book Football or Volleyball (6 players) or Badminton (4) as `student1@kmitl.ac.th` and invite `student2@kmitl.ac.th`, `student3@kmitl.ac.th`, and so on. Then log in as each of them (use a private window for a second session) to accept or decline.
4. Refreshing the page keeps you logged in for 7 days or until you press Logout.

### Other commands
| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload (port 3000) |
| `npm run build` | Production build (also type-checks) |
| `npm run start` | Serve the production build (run `build` first) |
| `npm run lint` | Run ESLint |
| `npm run seed:demo` | Create or reset the 8 demo accounts (6 students, 1 visitor, 1 admin) (password = text before the @) and give each the default profile picture if it has none |
| `npm run seed:bookings` | Demo bookings and cancellations with reasons (`-- --remove` takes them out) |
| `npm run refresh:bookings` | Empty everything except accounts and login limit counters (asks first; `-- --yes` skips the question) |

### Forgot password (local, no email)
1. On the login page click **Forgot Password?**, type the account's email, send.
2. Look at the terminal running `npm run dev`: it prints `[password reset] Link for ... http://localhost:3000/reset-password/<token>`.
3. Open that link within 15 minutes, choose a new password (6+ characters, the same rule as sign-up). The link works once.

### Troubleshooting
| Symptom | Likely cause and fix |
|---|---|
| `Please define MONGODB_URI in .env.local` | The file is missing, misnamed (it must be `.env.local`), or not in the project root |
| Requests hang about 30 seconds, then "Server error" | MongoDB is not reachable: start it, or fix the connection string / Atlas IP allow-list. The server terminal shows the error |
| Login says "Server error" | Usually `JWT_SECRET` is missing in `.env.local`, or MongoDB is unreachable. Check the terminal running `npm run dev` for the message |
| "Sign-up is full" | `MAX_USERS` is set and that many users already exist. Raise or remove it |
| "Google Client ID is not configured" | Optional Google variables are not set. Use email + password instead |
| Port 3000 already in use | `npm run dev -- -p 3001` |
| `npm install` fails on `bcrypt` | Use Node 20 or newer; on Linux make sure `python3`, `make` and a C++ compiler exist |
| Avatar upload works but picture disappears after deploy | Avatars are saved in `public/avatars/` on local disk; fine locally, not on serverless hosts |

---

## What the app does

- **Accounts:** register / log in with email and password, or with Google. Role is decided by email domain: `@kmitl.ac.th` = **student**, anything else = **user**. A third role, **admin**, exists only for the account created by `npm run seed:demo`; it cannot be obtained by signing up. The server keeps you logged in with an httpOnly `session` cookie (7 days). New accounts stop being created once `MAX_USERS` users exist (if set).
- **Checking student addresses:** a password sign-up with a `@kmitl.ac.th` address has visitor rights until the link printed in the server terminal is opened (valid 24 hours; signing in again prints a new one). Google sign-in proves the address by itself. Seeded demo accounts and accounts made before this change are not asked.
- **Admin:** an admin only manages the system (no booking, invitations or profile; the server refuses them) and lands on a dashboard with statistics for current bookings (today and later) and, separately, a history of earlier ones (each with a dot timeline, a time range, auto refresh and a searchable booking log), a user list (search, details, delete), a list of cancellations with their reasons and a log of admin actions. Accounts can be banned for 1 day to 1 week, or until the admin lifts the ban.
- **Cancelling:** a reason is required. There is no penalty; only the admin sees how often people cancel.
- **Demo accounts:** 8 accounts created by `npm run seed:demo` (6 students, 1 visitor, 1 admin), enough to demo invitations, the decline rule and the admin page.
- **Demo accounts on the login page:** a plain green **Demo guide** link in the top right corner opens `/guide`.
- **Guide page (`/guide`):** lists the 8 demo accounts (admin included) and roles, each account's password (the text before the @ in its email), a warning about the sign-up limit (flooding protection), and what to try. The login page has a link to it at the top.
- **Sports:** football, volleyball (min **6** players each), badminton (min **4**), table tennis (min **2**). The host picks a date and an hourly slot (06:00 to 19:00), adds invitee emails (host + invitees must reach the minimum), and the booking is created. One active booking per sport, date and slot. The server refuses past or invalid dates and times, and sends the invitations together with the booking.
- **Invitations:** invitees see their invitations on the **Invitations** page, opened from the orange **Invites (n)** text link in the navbar (n = invites still waiting). The page lists **Pending** first (Accept / Decline, time left), then **Accepted**, then **Declined** (expired invites sit here too, marked "Expired"). An invitation expires **1 hour** after it is sent and then becomes `expired` (hidden from the invitee, shown as expired to the host). If **more than 50%** of the invitations to a reservation are a "no" (declined **or expired**), the reservation is cancelled automatically and the invitations still pending are marked `expired`.
- **Pop-up messages:** every success or error (login, booking, cancelling, profile, invitations) appears as a small **pop-up bar at the top of the screen** (a "toast") that disappears by itself after a few seconds. The app no longer uses the browser's own `alert()` / `confirm()` boxes.
- **Date picker:** the sports and co-working forms use an **in-app calendar** (days before today are disabled) instead of the browser's native date field, which froze on some browsers.
- **Co-working:** hubs **HM** (Private Room ×2, Open Tables HM-605 ×12, Open Tables HM 7th Floor ×6) and **KLLC** (Meeting Room ×2, Karaoke Room ×1, Game Room ×1). Hourly slots 06:00 to 19:00; units already booked for the chosen date and time are crossed out. **Private rooms are for students only.** The page opens on **HM**; two tab buttons (HM / KLLC) switch hub.
- **Exercise:** information page for the gym and swimming pool (hours and fees). It is not bookable.
- **Reservations** (orange text link in the navbar; the page is titled My Reservations): upcoming reservations you host (with each invitee's status; finished ones are no longer listed and cannot be cancelled) and cancel (a centered "Cancel this booking?" dialog asks for a reason first). Below the active ones, a **Cancelled Reservations** section shows your recent cancelled bookings and why (you cancelled with your reason, too many invitees said no, or an admin removed it). Games whose invitation you accepted are listed too, marked "Invite from ..." and without a cancel button. New and declined invitations are on the Invitations page (header "Invites").
- **Cancelling:** a reservation can be cancelled by its host, who must give a reason (3 to 300 characters). It is marked `cancelled`, its invitations are removed and the slot becomes free again. **There is no penalty or automatic ban** (this rule was removed on 2026-12-15).
- **Profile:** edit name, date of birth, address, phone, gender; upload an avatar (JPG/PNG/WEBP/GIF, max 5 MB).

## Tech stack

| Layer | Tool |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript 5 |
| Styling | Tailwind CSS 4, lucide-react icons |
| Database | MongoDB with Mongoose 9 |
| Auth | bcrypt (passwords), jsonwebtoken (JWT in an httpOnly cookie), google-auth-library (Google ID token). NextAuth was removed |
| Tooling | ESLint 9, Vitest, dotenv |

## Project structure

```
KMITL-FRS/
├─ app/
│  ├─ page.tsx                 App shell: login gate, navbar, dashboard, view switching
│  ├─ layout.tsx, globals.css
│  ├─ icon.svg, apple-icon.png, favicon.ico   the app icon
│  ├─ ui/                      React components: login, sport, coworkspace, exercise,
│  │                           admin-page with its tabs (admin-stats, admin-users,
│  │                           admin-cancellations, admin-activity), admin-format, cancellation-list,
│  │                           reservation_summary, invitations-page, profile_page,
│  │                           date-picker (in-app calendar), notifications (pop-up bar)
│  ├─ guide/page.tsx           Public guide: demo accounts, admin features and sign-up limit warning
│  ├─ reset-password/[token]/  Reset-password page (opened from the link printed in the terminal)
│  ├─ auth/google/route.ts     Google login endpoint
│  └─ api/                     login, register, forgot-password, reset-password, verify-email, reservation, coworkspace,
│                              invitation/{send,respond}, user/{update,upload-avatar}, auth/{me,logout},
│                              admin/{stats,users,users/ban,users/details,cancellations,log}
├─ models/                     Mongoose schemas: User, Reservation, Invitation, AdminAction
├─ lib/                        mongodb.ts (connection), auth.ts (session cookie + who-is-calling), user-role.ts (role from email),
│                              invitations.ts (1-hour expiry + auto-cancel rule), rate-limit.ts, password-rules.ts,
│                              ban.ts (when a ban counts), admin-log.ts (admin logbook), booking-date.ts (current or history), email-verification.ts, types.ts
├─ scripts/                    seed-users.js (demo accounts), seed-bookings.js (demo bookings and cancellations), refresh-bookings.js (empty all but accounts), check-duplicate-invitations.js
├─ tests/                       automated tests (npm test)
├─ docs/                       frontend.md, backend.md, db.md
├─ public/                     Static files (and uploaded avatars)
├─ plan.md, progress.md        Shared plan and change log for everyone working here
└─ package.json, tsconfig.json, next.config.ts, eslint.config.mjs, postcss.config.mjs, vitest.config.mts
```

## Documentation for each part

| File | Covers |
|---|---|
| [docs/frontend.md](docs/frontend.md) | Pages, components, state, how the UI calls the API |
| [docs/backend.md](docs/backend.md) | Every API route, authentication, business rules, environment variables |
| [docs/db.md](docs/db.md) | MongoDB collections, fields, relationships |
| [plan.md](plan.md) | Goals, decisions, and the to-do roadmap |
| [progress.md](progress.md) | Dated log of what has been done |

## Tests

```bash
npm test
```

Needs MongoDB running on `127.0.0.1:27017`. The tests use their own database, `kmitl-frs-test`, and **delete it** before and after; they never read `.env.local`. `npm run lint` should report nothing.

## Git and pull requests

This project has two remotes on the owner's computer:

| Remote | Points to | What it is |
|---|---|---|
| `origin` | `github.com/Aung-Pyae-Sone-1/KMITL-FRS` | The owner's own repository (not a fork of the team repository) |
| `upstream` | `github.com/PyPhu/soft-dev` | The **team repository**. The owner has write access |

Work reaches the team repository in one way: make a new branch from `main`, commit, `git push -u upstream <branch>`, then open a **pull request** on PyPhu/soft-dev and merge it there. Afterwards update your own copy: `git switch main`, `git merge --ff-only upstream/main`, `git push origin main`. One commit per feature. `plan.md` and `progress.md` are in `.gitignore`: they are local notes and are never committed.

## Known gaps

These are open items tracked in [plan.md](plan.md):
- **Tests cover the server rules only**, not the screens.
- **Not tested for real:** Google login (needs your own Google client id) and avatar upload.
- **One "no" too few:** a booking cancels itself only when more than half said no, so it can stay active with fewer players than the sport needs.
- **Banning does not cancel bookings.** A banned person's bookings stay, and others can still invite them. Deleting an account does cancel them.
- **Exercise booking** is not built: the page is information only.
- Login, sign-up, Google login and forgot-password are rate limited (login: 5 tries per email per 15 minutes; forgot-password: 3 per email and 5 per hour per IP; register: 5 per hour per IP; limits per IP are 5 times higher unless `TRUST_PROXY=true`, because without a trusted proxy everyone shares one counter). After 5 wrong passwords an account is locked for up to 15 minutes, even for the right password. If you lock yourself out while testing, wait or run `db.ratelimits.deleteMany({})` in MongoDB (see docs/backend.md, "Rate limiting").
- Co-working bookings made before 2026-12-15 have no `type` field; they show under Sports and can be cancelled or deleted (see docs/db.md).
- Password reset has no email: the reset link is printed in the terminal running `npm run dev` (see "Forgot password" below).
