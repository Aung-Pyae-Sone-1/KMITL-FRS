# Frontend

Everything the user sees. Built with **Next.js 16 App Router**, **React 19**, **TypeScript**, **Tailwind CSS 4** and **lucide-react** icons. Last updated: 2026-12-15 (penalty UI removed, cookie login, NextAuth removed).

## Pages and layout

| File | Role |
|---|---|
| `app/layout.tsx` | Root HTML shell. Loads Geist fonts and sets the page title ("KMITL Reservation System") |
| `app/page.tsx` | **The whole app UI at URL `/`** (see below) |
| `app/guide/page.tsx` | Public page at `/guide` (server component, no login needed): the 7 demo accounts with roles, each account's password (the text before the @), a warning about the sign-up limit (`MAX_USERS`, shown as a number when set), role explanation and what to try. Linked from the top of the login screen |
| `app/reset-password/[token]/page.tsx` | Page for `/reset-password/<token>`: new password + confirm, strength bar. Needs at least 6 characters (`MIN_PASSWORD_LENGTH` from `lib/password-rules.ts`). Posts `{token, password}` to `/api/reset-password`, then returns to the login page |
| `app/globals.css` | Tailwind import, dark-and-orange theme variables, `.glass-panel` and `.aurora-bg` helpers, and `!important` overrides that remap old blue/white Tailwind classes to the dark theme |

All screens are **client components** (`"use client"`). The server work happens only in `app/api`.

## `app/page.tsx`: the app shell

There is a single page. Navigation is by **React state**, not URLs, so the address bar never changes and refreshing returns to the start.

State: `checkingSession`, `isLoggedIn`, `currentUser {_id,name,email,image,role}`, `activeCategory` (`sports | membership | exercise | null`), `showSummary`, `showProfile`, `reservations`.

Flow:
1. On load it calls `GET /api/auth/me`. If the server accepts the `session` cookie, `currentUser` is filled and the user stays logged in after a refresh. Until the answer arrives an empty dark screen is shown.
2. If not logged in, render `<Login onLogin=...>` and nothing else.
3. When logged in, `fetchUserReservations()` calls `GET /api/reservation` (the server knows who you are from the cookie) immediately and then **every 5 seconds**, and merges `owned` (role `host`) and `received` (role `invitee`) into `reservations`.
   A 401 answer (session expired) returns the user to the login screen.
4. Navbar: Back button, title, **My Reservations** (with count), **Profile** (avatar and first name), role badge (Student / User), Logout (`POST /api/auth/logout`, then back to the login screen).
5. Content switch: Profile, or My Reservations, or the chosen category component, or the dashboard (three category cards + "How it works").
6. `handleCancelReservation(id)` asks `confirm()`, then calls `DELETE /api/reservation?id=<id>` and refreshes. No penalty is applied.

## Components (`app/ui/`)

| Component | Props | Does | API calls |
|---|---|---|---|
| `login.tsx` → `Login` | `onLogin(user)` | Pill link to `/guide` at the top, sign in / sign up toggle, forgot-password view (explains the reset link is printed in the server terminal), password strength bar and a "at least 6 characters" hint (sign-up is blocked in the form below that length, and again by the server), show/hide password, Google button (loads Google's script when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set). The login cookie is set by the server; the page stores nothing | `POST /api/login`, `POST /api/register`, `POST /auth/google`, `POST /api/forgot-password` |
| `sport.tsx` → `SportsCategory` | `user, onAddReservation, onBack` | Choose sport (football, volleyball, badminton, table tennis), date (today or later), hourly slot 06:00 to 19:00, add invitee emails. Blocks submit until host + invitees ≥ the sport's minimum. Creates the reservation, then one invitation per email; if some invites fail the alert lists them | `POST /api/reservation`, `POST /api/invitation/send` |
| `coworkspace.tsx` → `MembershipCategory` | `user, onAddReservation, onBack` | Two tabs at the top switch between the HM and KLLC hubs (HM is open first, no back button), then choose space, unit number, date, hourly slot. Hard-coded list of 6 spaces (must match the server list in `app/api/coworkspace/coworkspace.ts`). Private rooms refused in the browser for non-students | `POST /api/coworkspace` |
| `exercise.tsx` → `ExerciseCategory` | none (the navbar Back button returns to the dashboard) | Static gym and pool information (hours, fees). No booking | none |
| `reservation_summary.tsx` → `ReservationSummary` | `user, reservations, onBack, onCancelReservation, refreshData` | Stats, reservations split by `type` into Sports and Co-Working (co-working cards show hub, facility and unit), host cards with each invitee's status, invitee cards with Accept / Decline, inline cancel confirmation | `POST /api/invitation/respond` |
| `profile_page.tsx` → `ProfilePage` | `user, reservationCount, onBack, onUpdateUser` | View and edit name, dob, address, phone, gender; avatar picker with preview, type (JPG/PNG/WEBP/GIF) and 5 MB checks | `PATCH /api/user/update`, `POST /api/user/upload-avatar` |
| `invitation_list.tsx` → `InvitationList` | `invitations, onRespond` | Pending-invitations list. **Not imported anywhere (dead code)** | none |

Data flows down through props; events flow up through callback props (`onAddReservation`, `onCancelReservation`, `onUpdateUser`, `onLogin`).

## Styling notes

- Tailwind utility classes on elements. Class names such as `bg-blue-50` or `text-[#0070f3]` are **re-coloured by `globals.css`** to the dark/orange palette, so what you see is not what the class name says.
- Theme variables in `:root`: background `#000`, foreground `#f6f2ec`, accent `#ff8a1f`.

## Known gaps (frontend)

- Many `fetch` results are not checked (the invitation sends are now checked).
- The sign-up form still has a Student ID box; the value is ignored.
- `alert()` and `confirm()` are used for all messages.
- Sports slot values are `"6:00"` (no zero pad) while co-working uses `"06:00"`.
- TypeScript `any` is used widely for props.
