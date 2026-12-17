import Link from "next/link";

// Read the environment on every request so MAX_USERS can change without a rebuild.
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Guide | KMITL Reservation System",
};

const demoUsers = [
  { email: "student1@kmitl.ac.th", name: "Demo Student 1", role: "Student" },
  { email: "student2@kmitl.ac.th", name: "Demo Student 2", role: "Student" },
  { email: "student3@kmitl.ac.th", name: "Demo Student 3", role: "Student" },
  { email: "student4@kmitl.ac.th", name: "Demo Student 4", role: "Student" },
  { email: "student5@kmitl.ac.th", name: "Demo Student 5", role: "Student" },
  { email: "student6@kmitl.ac.th", name: "Demo Student 6", role: "Student" },
  { email: "visitor@example.com", name: "Demo Visitor", role: "User" },
  { email: "demoadmin@kmitl.ac.th", name: "Demo Admin", role: "Admin" },
].map((u) => ({ ...u, password: u.email.split("@")[0] })); // password = the part before the @ (matches scripts/seed-users.js)

export default function GuidePage() {
  const maxUsers = Number(process.env.MAX_USERS);
  const hasLimit = Number.isFinite(maxUsers) && maxUsers > 0;
  const muted = { color: "var(--muted)" };

  return (
    <div className="aurora-bg min-h-screen w-full px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link href="/" className="inline-block text-sm font-bold" style={{ color: "var(--accent)" }}>
          ← Back to login
        </Link>

        <header className="glass-panel rounded-2xl p-8">
          <h1 className="text-3xl font-bold">Guide: try the demo</h1>
          <p className="mt-2 text-sm" style={muted}>
            KMITL Facility Reservation System. This page explains how to log in with the demo accounts and what to try.
          </p>
        </header>

        <section className="glass-panel rounded-2xl border border-red-500/40 p-6" role="note">
          <h2 className="text-lg font-bold" style={{ color: "var(--danger)" }}>
            Warning: sign-up is limited
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            <li>
              {hasLimit
                ? `The system stops creating accounts once ${maxUsers} users exist in total (the 8 demo accounts count).`
                : "The project owner can cap the total number of accounts (setting MAX_USERS). Once the cap is reached, sign-up and first-time Google login are refused."}
            </li>
            <li>
              This limit protects the free database from <b>login and sign-up flooding</b>: bots or scripts that create many fake accounts.
            </li>
            <li>
              Please <b>use a demo account below</b> instead of signing up, and do not create accounts you do not need. Do not run scripts against this site.
            </li>
            <li>If you see &ldquo;Sign-up is full&rdquo;, the limit has been reached. Use a demo account.</li>
          </ul>
        </section>

        <section className="glass-panel rounded-2xl p-6">
          <h2 className="text-lg font-bold">Demo accounts</h2>
          <p className="mt-1 text-sm" style={muted}>
            These accounts are for testing (created by <code>npm run seed:demo</code>). Run <code>npm run seed:bookings</code> to fill the app with demo bookings, or <code>npm run refresh:bookings</code> to empty them all and keep the accounts. Each password is the first part of its email, the text before the @.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr style={muted}>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Password</th>
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2">Role</th>
                </tr>
              </thead>
              <tbody>
                {demoUsers.map((u) => (
                  <tr key={u.email} className="border-t border-white/10">
                    <td className="py-2 pr-4 font-mono">{u.email}</td>
                    <td className="py-2 pr-4 font-mono">{u.password}</td>
                    <td className="py-2 pr-4">{u.name}</td>
                    <td className="py-2">{u.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-xs" style={muted}>
            These are simple demo passwords for local use only. Do not reuse them anywhere else, and do not put this app on a public site with them.
          </p>
        </section>

        <section className="glass-panel rounded-2xl p-6">
          <h2 className="text-lg font-bold">Roles</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            <li>
              <b>Student</b>: an email ending in <code>@kmitl.ac.th</code>. Can book everything, including co-working <b>private rooms</b>.
            </li>
            <li>
              <b>User</b>: any other email. Can book sports and open co-working tables, but <b>not</b> private rooms.
            </li>
            <li>
              <b>Admin</b>: sees statistics and cancellations, and can ban or delete accounts. Nobody can sign up as admin.
            </li>
          </ul>
        </section>

        <section className="glass-panel rounded-2xl p-6">
          <h2 className="text-lg font-bold">What the admin can do</h2>
          <p className="mt-2 text-sm">
            Log in as <code>demoadmin@kmitl.ac.th</code>. The admin only manages the system (no booking, invitations or profile) and lands on the dashboard: statistics for bookings from today onwards, with earlier ones on a separate History tab (both with a dot timeline of bookings, a time range and booking logs); a user list where an account
            can be banned (1 day to 1 week, or until the admin lifts it), have its ban lifted, or be deleted for good; everyone&rsquo;s
            cancellations with their reasons; and a log of admin actions. Everyone else must give a reason when they cancel a booking.
          </p>
        </section>

        <section className="glass-panel rounded-2xl p-6">
          <h2 className="text-lg font-bold">What to try</h2>
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
            <li>
              <b>Book a sport with invitations.</b> Log in as <code>student1@kmitl.ac.th</code>, choose Sports, pick Badminton, a date and an hour,
              and invite <code>student2</code>, <code>student3</code> and <code>student4@kmitl.ac.th</code>. Badminton needs 4 players in total
              (you plus 3). Football and Volleyball need 6, Table Tennis needs 2.
            </li>
            <li>
              <b>Answer the invitations.</b> Open a second private/incognito window, log in as an invited student, and open <b>Invites</b> to
              accept or decline. Invitations expire after 1 hour. If more than half of the invitations are declined, the reservation is cancelled automatically.
            </li>
            <li>
              <b>Co-working.</b> Reserve a table or a room in the HM or KLLC hub. Try a <b>private room</b> as <code>visitor@example.com</code> and see it refused.
            </li>
            <li>
              <b>Cancel</b> a reservation from My Reservations (only the host can). You are asked for a reason. There is no penalty; the slot becomes free again.
            </li>
            <li>
              <b>Refresh the page</b>: you stay logged in. Use Logout to end the session.
            </li>
          </ol>
        </section>
      </div>
    </div>
  );
}
