"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, RefreshCw } from "lucide-react";

type Row = { name: string; active: number; cancelled: number };

type Stats = {
  totals: { all: number; active: number; cancelled: number };
  sports: Row[];
  coworking: Row[];
  timeSlots: Row[];
  cancelReasons: { host: number; declined: number; admin: number; unknown: number };
  accounts: { total: number; students: number; users: number; admins: number; banned: number };
};

// Admin only. The header hides the link from other people, but the real lock is the server
// (/api/admin/stats calls requireAdmin), so this page just shows whatever the server allows.
export function AdminStats({ period }: { period: "current" | "past" }) {
  const past = period === "past";
  const kept = past ? "completed" : "active"; // what a not-cancelled booking is called
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/stats?period=${period}`);
      const data = await res.json();
      if (!res.ok) {
        setStats(null);
        setError(data.message || "Could not load statistics.");
      } else {
        setStats(data);
        setError("");
      }
    } catch {
      setError("Could not load statistics. Check your connection.");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-[2.5rem] p-8">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-black tracking-tight text-gray-900">
            <BarChart3 size={28} /> {past ? "Booking history" : "Current bookings"}
          </h1>
          <p className="mt-2 text-sm font-medium text-gray-500">
            {past ? "Bookings whose date has passed." : "Bookings dated today or later."}
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-bold text-gray-700 disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="glass-panel rounded-2xl p-5 text-sm font-bold text-gray-900">{error}</p>}
      {!stats && loading && <p className="p-5 text-sm font-medium text-gray-500">Loading...</p>}

      {stats && (
        <>
          <div className={`grid grid-cols-2 gap-4 ${past ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
            <Tile label="Total bookings" value={stats.totals.all} />
            <Tile label={past ? "Completed" : "Active"} value={stats.totals.active} />
            <Tile
              label="Cancelled"
              value={stats.totals.cancelled}
              note={stats.totals.all ? `${Math.round((stats.totals.cancelled / stats.totals.all) * 100)}% of all` : undefined}
            />
            {!past && (
              <Tile
                label="Accounts"
                value={stats.accounts.total}
                note={`${stats.accounts.students} student, ${stats.accounts.users} user, ${stats.accounts.admins} admin, ${stats.accounts.banned} banned`}
              />
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Bars title="Sports" rows={stats.sports} unit={kept} />
            <Bars title="Co-working spaces" rows={stats.coworking} unit={kept} />
            <Bars title="Time slots" rows={stats.timeSlots} unit={kept} />
            <Bars
              title="Why bookings were cancelled"
              unit="cancelled"
              rows={[
                { name: "Host cancelled", active: stats.cancelReasons.host, cancelled: 0 },
                { name: "Invitees said no", active: stats.cancelReasons.declined, cancelled: 0 },
                { name: "Account deleted by admin", active: stats.cancelReasons.admin, cancelled: 0 },
                { name: "No reason saved", active: stats.cancelReasons.unknown, cancelled: 0 },
              ].filter((r) => r.active > 0)}
            />
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="glass-panel rounded-2xl p-5">
      <p className="text-xs font-bold text-gray-500">{label}</p>
      <p className="mt-1 text-3xl font-black text-gray-900">{value}</p>
      {note && <p className="mt-1 text-[11px] font-medium text-gray-500">{note}</p>}
    </div>
  );
}

// One horizontal bar per row, longest first. Bar length = the first number; it is also written out.
function Bars({ title, rows, unit = "active" }: { title: string; rows: Row[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.active));
  return (
    <section className="glass-panel rounded-2xl p-6">
      <h2 className="mb-4 text-base font-black text-gray-900">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-xs font-medium text-gray-500">No bookings yet.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.name}>
              <div className="mb-1 flex justify-between gap-3 text-xs font-bold">
                <span className="text-gray-900">{r.name}</span>
                <span className="whitespace-nowrap text-gray-500">
                  {r.active} {unit}
                  {r.cancelled > 0 && `, ${r.cancelled} cancelled`}
                </span>
              </div>
              <div className="h-2" aria-hidden="true">
                <div className="h-2 rounded-r bg-[#ff8a1f]" style={{ width: `${(r.active / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
