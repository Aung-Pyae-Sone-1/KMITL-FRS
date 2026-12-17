# KMITL FRS (Facility Reservation System)

A web app for booking sports courts and co-working spaces at KMITL.

[Features](#what-the-app-does) · [Stack](#tech-stack) · [Structure](#project-structure) · [Run](#run-it-locally) · [Docs](#more-documentation) · [Gaps](#known-gaps)

## What the app does

- **Sports:** book football, volleyball, badminton or table tennis and invite your teammates. The booking is cancelled if more than half say no; an invite left unanswered for 1 hour counts as no.
- **Co-working:** reserve a room or table at HM or KLLC and see which ones are already taken.
- **Gym and pool:** hours and fees (no booking).
- **Your bookings:** view upcoming ones and accepted invites, cancel your own, and edit your profile.

| Role | Who | Can do |
|---|---|---|
| Student | Confirmed `@kmitl.ac.th` address | Book everything, including private rooms |
| Visitor | Any other address | Book everything except private rooms |
| Admin | Demo setup account | Manage users and view statistics; cannot book |

## Tech stack

| Layer | Tool |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript 5 |
| Styling | Tailwind CSS 4, lucide-react |
| Database | MongoDB with Mongoose 9 |
| Auth | bcrypt, JWT in an httpOnly cookie, Google ID token |
| Tooling | ESLint 9, Vitest, Docker |

## Project structure

```
KMITL-FRS/
├─ app/
│  ├─ page.tsx          App shell: login, navigation, views
│  ├─ ui/               React components
│  ├─ api/              Server routes
│  ├─ auth/google/      Google sign-in
│  ├─ avatars/          Serves uploaded pictures
│  ├─ guide/            Public demo guide
│  └─ reset-password/   Password reset page
├─ models/              Database schemas
├─ lib/                 Shared logic (auth, booking rules, rate limits)
├─ scripts/             Demo data and maintenance
├─ tests/               Automated tests
├─ docs/                Frontend, backend and database notes
├─ public/              Static files
└─ Dockerfile, docker-compose.yml
```

## Run it locally

You only need [Docker Desktop](https://www.docker.com/products/docker-desktop/), open and running. In the project folder:

**1.** Create the secret key that signs logins (once):

```bash
echo "JWT_SECRET=$(openssl rand -hex 32)" > .env
```

**2.** Build and start the app and its database:

```bash
docker compose up --build -d
```

**3.** Create the demo accounts:

```bash
docker compose exec app npm run seed:demo
```

**4.** (Optional) Add sample bookings and cancellations:

```bash
docker compose exec app npm run seed:bookings
```

Open <http://localhost:3000> in Chrome or Firefox (Safari does not keep the login over plain http). The **Demo guide** link on the login page has the demo accounts and what to try.

- **Email links** (password reset, student confirmation) are printed in `docker compose logs -f app`.
- **Stop:** `docker compose down` keeps your data; `docker compose down -v` deletes it.
- **Local use only:** the demo passwords are public.

## More documentation

- [docs/frontend.md](docs/frontend.md): screens and components
- [docs/backend.md](docs/backend.md): API routes, sign-in and rules
- [docs/db.md](docs/db.md): database collections

## Known gaps

- Email links are only printed in the terminal.
- A booking can stay active with too few players if no more than half said no.
- Banning a user does not cancel their bookings.
- Uploaded pictures are stored on the server's disk.
- Gym and pool cannot be booked.
- Google sign-in is untested, and the tests do not cover the screens.
