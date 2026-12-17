# Frontend

Everything the user sees. Built with **Next.js 16 App Router**, **React 19**, **TypeScript**, **Tailwind CSS 4** and **lucide-react** icons. Last updated: 2026-12-15 (pop-up bar, in-app date picker, Invitations page, cancelled reservations, HM/KLLC tabs).

## Pages and layout

| File | Role |
|---|---|
| `app/icon.svg`, `apple-icon.png`, `favicon.ico` | The app icon (calendar with a tick) for the browser tab and home screen |
| `app/layout.tsx` | Root HTML shell. Loads Geist fonts, sets the page title ("KMITL FRS") and wraps everything in `NotificationProvider` (the pop-up bar, `app/ui/notifications.tsx`) |
| `app/page.tsx` | **The whole app UI at URL `/`** (see below) |
| `app/guide/page.tsx` | Public page at `/guide` (server component, no login needed): the 8 demo accounts with roles (admin included), what the admin can do, each account's password (the text before the @), a warning about the sign-up limit (`MAX_USERS`, shown as a number when set), role explanation and what to try. Linked from the top of the login screen |
| `app/reset-password/[token]/page.tsx` | Page for `/reset-password/<token>`: new password + confirm, strength bar. Needs at least 6 characters (`MIN_PASSWORD_LENGTH` from `lib/password-rules.ts`). Posts `{token, password}` to `/api/reset-password`, then returns to the login page |
| `app/ui/admin-page.tsx` | Admin area with five tabs: Current (today and later), History (before today), Users, Cancellations, Activity |
| `app/page.tsx` (admin) | An admin gets only the header (name, Admin badge, Logout) and `AdminPage`, opening on Current. No booking cards, Back, Invites, Reservations or Profile, and no reservation polling |
| `app/ui/admin-activity.tsx` | Activity tab: the admin logbook from `GET /api/admin/log` |
| `app/ui/admin-cancellations.tsx` | Cancellations tab: search, total, users ordered by count, expandable reasons |
| `app/ui/cancellation-list.tsx`, `admin-format.ts` | Shared list of reasons and date formatting |
| `app/ui/admin-users.tsx` | Users tab: searchable account table with cancel counts, a Details panel, Ban (dialog: 1, 2, 3, 5 days, 1 week or until lifted), Lift ban, Change length and Delete (Delete asks for confirmation; no buttons on admin rows or yourself). Calls `/api/admin/users` and `/api/admin/users/ban` |
| `app/ui/admin-stats.tsx` | Current and History tabs, dashboard style: time range, auto refresh (off, 10s, 30s), small number cards, a dot timeline, cancel reasons and logs |
| `app/ui/admin-dots.tsx`, `admin-log-panel.tsx` | Booking timeline (days across, hours down, one dot per booking: green = active or completed, red with a cross = cancelled; hover shows place, category, host and cancel reason; chips filter by sport or co-working; click filters the logs; crowded cells show +N) and the log stream with a Filter drop-down (sort by time or category, show one category, reset), search, expandable lines and Load more. No chart library |
| `app/globals.css` | Tailwind import, dark-and-orange theme variables, `.glass-panel` and `.aurora-bg` helpers, and `!important` overrides that remap old blue/white Tailwind classes to the dark theme |

All screens are **client components** (`"use client"`). The server work happens only in `app/api`.

## `app/page.tsx`: the app shell

There is a single page. Navigation is by **React state**, not URLs, so the address bar never changes and refreshing returns to the start.

State: `checkingSession`, `isLoggedIn`, `currentUser {_id,name,email,image,role}`, `activeCategory` (`sports | membership | exercise | null`), `showSummary`, `showProfile`, `showInvites`, `reservations` (bookings you host), `invites` (every invitation sent to you, any status), `cancelled` (your recent cancelled bookings).

Flow:
1. On load it calls `GET /api/auth/me`. If the server accepts the `session` cookie, `currentUser` is filled and the user stays logged in after a refresh. Until the answer arrives an empty dark screen is shown.
2. If not logged in, render `<Login onLogin=...>` and nothing else. After a login, `GET /api/auth/me` is called so the profile form starts with every saved field.
3. When logged in, `fetchUserReservations()` calls `GET /api/reservation` (the server knows who you are from the cookie) immediately and then **every 5 seconds**. `owned` (bookings not over yet) becomes `reservations`, `received` becomes `invites` and `cancelled` becomes `cancelled`. A failed refresh keeps what is on screen.
   A 401 answer (session expired or account banned) returns the user to the login screen with the message "You were logged out. Your account may have been banned." The login form shows the server's "This account has been banned."
4. Navbar: Back button, title, **Admin** (admins only; opens `admin-page.tsx`), **Invites (n)** and **Reservations (n)** (both plain orange text links, not buttons, no icons; the number after Invites counts invitations still waiting for an answer, the number after Reservations counts the bookings you host; Invites opens the Invitations page (`showInvites`, `invitations-page.tsx`), Reservations opens My Reservations), **Profile** (avatar and first name), role badge (Student / User / Admin), Logout (`POST /api/auth/logout`, then back to the login screen).
5. Content switch: Profile, or My Reservations, or the chosen category component, or the dashboard (three category cards + "How it works").
6. `handleCancelReservation(id, reason)` is called after the centered cancel dialog on the Reservations page (which requires a reason of 3 to 300 characters, with a counter), then calls `DELETE /api/reservation?id=<id>` with `{reason}` and refreshes. No penalty is applied.

## Components (`app/ui/`)

| Component | Props | Does | API calls |
|---|---|---|---|
| `login.tsx` → `Login` | `onLogin(user)` | Plain green "Demo guide" text link (monospace font) to `/guide` in the top right corner, sign in / sign up toggle, forgot-password view (explains the reset link is printed in the server terminal), password strength bar and a "at least 6 characters" hint (sign-up is blocked in the form below that length, and again by the server), show/hide password, Google's own rendered sign-in button (when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set). The login cookie is set by the server; the page stores nothing | `POST /api/login`, `POST /api/register`, `POST /auth/google`, `POST /api/forgot-password` |
| `sport.tsx` → `SportsCategory` | `user, onAddReservation` | A white cross at the top right of the booking card closes it (there is no "Back to Sports" button). Choose sport (football, volleyball, badminton, table tennis), date (today or later), hourly slot 06:00 to 19:00, add invitee emails. Blocks submit until host + invitees ≥ the sport's minimum. Sends the booking with the invitee emails; the server creates the invitations. A pop-up lists addresses that have no account | `POST /api/reservation` |
| `date-picker.tsx` → `DatePicker`, `todayKey()` | `value` (YYYY-MM-DD), `onChange`, `className` | In-app month-grid calendar used by the sports and co-working forms instead of the native date input (which did not work in Romulus's browser). Days before today are disabled; Previous/Next month; closes on pick, outside click or Escape; its open state lives inside the component so the 5 s polling re-render does not close it. Value stays a `YYYY-MM-DD` string | none |
| `coworkspace.tsx` → `MembershipCategory` | `user, onAddReservation, onBack` | Two tabs at the top switch between the HM and KLLC hubs (HM is open first, no back button), then choose space, unit number, date, hourly slot. Hard-coded list of 6 spaces (must match the server list in `app/api/coworkspace/coworkspace.ts`). Private rooms refused in the browser for non-students | `POST /api/coworkspace` |
| `exercise.tsx` → `ExerciseCategory` | none (the navbar Back button returns to the dashboard) | Static gym and pool information (hours, fees). No booking | none |
| `reservation_summary.tsx` → `ReservationSummary` | `user, reservations, onBack, onCancelReservation, refreshData` | Stats, reservations split by `type` into Sports and Co-Working (co-working cards show hub, facility and unit), host cards with each invitee's status (pending / accepted / declined / expired), a **Cancelled Reservations** section below the active ones (last 20 bookings you hosted that were cancelled, marked "Cancelled by you" with your reason, "Failed: too many invitees declined" or "Removed by admin", with each invitee's answer when known), a centered "Cancel this booking?" dialog (requires a reason; Keep booking / Yes, cancel; Esc or a click outside closes it). Invitee cards were removed: invitations live on the Invitations page (header "Invites" link) | none |
| `profile_page.tsx` → `ProfilePage` | `user, reservationCount, onBack, onUpdateUser` | View and edit name, dob, address, phone, gender; avatar picker with preview, type (JPG/PNG/WEBP/GIF) and 5 MB checks | `PATCH /api/user/update`, `POST /api/user/upload-avatar` |
| `invitations-page.tsx` → `InvitationsPage` | `invites, onChanged` | Full page "Invitations" with three groups in order: **Pending** (sport, host, date, slot, live countdown, Accept / Decline), **Accepted**, **Declined** (declined and expired, expired ones tagged "Expired"; invites to a booking that was cancelled afterwards are tagged "Booking cancelled"). Overdue pending invites move to Declined at once. Result shown with `notify` | `POST /api/invitation/respond` |
| `invitation_list.tsx` → `InvitationList` | `invitations, onRespond` | Pending-invitations list. **Not imported anywhere (dead code)** | none |

Data flows down through props; events flow up through callback props (`onAddReservation`, `onCancelReservation`, `onUpdateUser`, `onLogin`).

## Styling notes

- Tailwind utility classes on elements. Class names such as `bg-blue-50` or `text-[#0070f3]` are **re-coloured by `globals.css`** to the dark/orange palette, so what you see is not what the class name says.
- Theme variables in `:root`: background `#000`, foreground `#f6f2ec`, accent `#ff8a1f`.

## Known gaps (frontend)

- Some `fetch` results are not checked.
- The sign-up form still has a Student ID box; the value is ignored.
- `app/ui/invitation_list.tsx` is dead code (see the component table) and `app/page.tsx` still has `any` types.
- Accepted invitations are shown only on the Invitations page, not in the invitee's Reservations page.
- Pop-up messages (login, sign-up and reset errors, bookings, cancelling, profile changes) appear as a **pop-up bar** at the top centre of the screen (`app/ui/notifications.tsx`: `NotificationProvider` wraps the app in `app/layout.tsx`; components call `const notify = useNotify(); notify("Saved", "success")`, types `success`, `error`, `info`). A bar disappears after 4 s (errors 6 s) or when dismissed with the X; at most 4 show at once.
- No browser pop-ups are left: cancelling uses the centered cancel dialog.
- TypeScript `any` is used widely for props.
