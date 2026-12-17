"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, RefreshCw } from "lucide-react";
import { COLOR, DotTimeline, type Dot } from "./admin-dots";
import { LogPanel } from "./admin-log-panel";

type Stats = {
  totals: { all: number; active: number; cancelled: number };
  series: { date: string; active: number; cancelled: number }[];
  dots: Dot[];
  cancelReasons: { host: number; declined: number; admin: number; unknown: number };
  accounts: { total: number; students: number; users: number; admins: number; banned: number };
};

const RANGES = {
  current: [["7", "Next 7 days"], ["14", "Next 14 days"], ["30", "Next 30 days"], ["all", "All upcoming"]],
  past: [["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["all", "All history"]],
};

const select = "rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-700";

// The Current and History tabs, laid out like a Grafana dashboard. The server checks for admin
// (requireAdmin) on every request, so this page just shows whatever the server allows.
export function AdminStats({ period }: { period: "current" | "past" }) {
  const past = period === "past";
  const kept = past ? "Completed" : "Active"; // what a not-cancelled booking is called
  const [range, setRange] = useState("all");
  const [every, setEvery] = useState(0); // auto refresh in seconds, 0 = off
  const [tick, setTick] = useState(0);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState("");
  const [day, setDay] = useState(""); // the day bar that was clicked

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/stats?period=${period}&range=${range}`);
      const data = await res.json();
      if (!res.ok) {
        setStats(null);
        setError(data.message || "Could not load statistics.");
      } else {
        setStats(data);
        setError("");
        setUpdated(new Date().toLocaleTimeString("en-GB"));
      }
    } catch {
      setError("Could not load statistics. Check your connection.");
    } finally {
      setLoading(false);
    }
  }, [period, range]);

  useEffect(() => {
    load();
  }, [load, tick]);

  useEffect(() => {
    if (!every) return;
    const t = setInterval(() => setTick((n) => n + 1), every * 1000);
    return () => clearInterval(t);
  }, [every]);

  const share = stats?.totals.all ? Math.round((stats.totals.cancelled / stats.totals.all) * 100) : 0;
  const reasons = stats
    ? [
        ["Host cancelled", stats.cancelReasons.host],
        ["Invitees said no", stats.cancelReasons.declined],
        ["Account deleted by admin", stats.cancelReasons.admin],
        ["No reason saved", stats.cancelReasons.unknown],
      ].filter((r): r is [string, number] => Number(r[1]) > 0)
    : [];

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight text-gray-900">
            <BarChart3 size={24} /> {past ? "Booking history" : "Current bookings"}
          </h1>
          <p className="mt-1 text-xs font-medium text-gray-500">
            {past ? "Bookings whose date has passed." : "Bookings dated today or later."}
            {updated && ` Last updated ${updated}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Time range" value={range} onChange={(e) => { setRange(e.target.value); setDay(""); }} className={select}>
            {RANGES[period].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Auto refresh" value={every} onChange={(e) => setEvery(Number(e.target.value))} className={select}>
            <option value={0}>Auto refresh: Off</option>
            <option value={10}>Every 10s</option>
            <option value={30}>Every 30s</option>
          </select>
          <button onClick={() => setTick((n) => n + 1)} disabled={loading} className={`flex items-center gap-2 ${select} disabled:opacity-50`}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {error && <p role="alert" className="glass-panel rounded-2xl p-5 text-sm font-bold text-gray-900">{error}</p>}
      {!stats && loading && <p className="p-5 text-sm font-medium text-gray-500">Loading...</p>}

      {stats && (
        <>
          <div className={`grid grid-cols-2 gap-3 ${past ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
            <Panel label="Total bookings" value={stats.totals.all} color="#f3f4f6" />
            <Panel label={kept} value={stats.totals.active} color={COLOR.active} />
            <Panel label="Cancelled" value={stats.totals.cancelled} color={COLOR.cancelled} note={`${share}% of total`} />
            {!past && (
              <Panel
                label="Accounts"
                value={stats.accounts.total}
                color="#9ca3af"
                note={`${stats.accounts.students} student, ${stats.accounts.users} user, ${stats.accounts.admins} admin, ${stats.accounts.banned} banned`}
              />
            )}
          </div>

          <DotTimeline
            dates={stats.series.map((d) => d.date)}
            dots={stats.dots}
            total={stats.totals.all}
            today={past ? "" : (stats.series[0]?.date ?? "")}
            activeName={kept}
            newest={past}
            onSelect={setDay}
          />

          <section className="glass-panel rounded-2xl p-5">
            <h2 className="mb-3 text-base font-black text-orange-500">Why bookings were cancelled</h2>
            {reasons.length === 0 ? (
              <p className="text-xs font-medium text-gray-500">No cancellations.</p>
            ) : (
              <ul className="space-y-3">
                {reasons.map(([name, n]) => (
                  <li key={name}>
                    <div className="mb-1 flex justify-between gap-3 text-xs font-bold">
                      <span className="text-gray-900">{name}</span>
                      <span className="text-gray-500">{n} ({Math.round((n / stats.totals.cancelled) * 100)}%)</span>
                    </div>
                    <div className="h-2 rounded-r" style={{ width: `${(n / stats.totals.cancelled) * 100}%`, background: COLOR.cancelled }} aria-hidden="true" />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <LogPanel period={period} range={range} date={day} tick={tick} onClearDate={() => setDay("")} />
        </>
      )}
    </div>
  );
}

// A small number card with a coloured top edge.
function Panel({ label, value, color, note }: { label: string; value: number; color: string; note?: string }) {
  return (
    <div className="glass-panel rounded-xl border-t-2 px-4 py-2.5" style={{ borderTopColor: color }}>
      <p className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-bold text-gray-500">{label}</span>
        <span className="text-xl font-black text-gray-900">{value}</span>
      </p>
      {note && <p className="text-[10px] font-medium text-gray-500">{note}</p>}
    </div>
  );
}
