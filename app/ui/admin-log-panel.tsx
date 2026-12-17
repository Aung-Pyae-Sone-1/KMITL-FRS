"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ListFilter } from "lucide-react";

type Line = {
  _id: string;
  at: string;
  kind: "booked" | "cancelled";
  level: "INFO" | "WARN" | "ERROR";
  what?: string;
  category: "Sport" | "Co-working";
  unit?: string;
  date: string;
  timeSlot: string;
  email?: string;
  name: string;
  note: string;
};

const LEVEL_COLOR = { INFO: "#16a34a", WARN: "#ef4444", ERROR: "#ef4444" }; // green booked, red cancelled
// What happened, in the line itself.
const event = (l: Line) =>
  l.kind === "booked" ? "booked" : l.level === "WARN" ? "cancelled by host" : "cancelled by system";
const PAGE = 50;
const SORTS = [["newest", "Time: newest first"], ["oldest", "Time: oldest first"], ["category", "Category"]];
const CATEGORIES = ["All", "Football", "Volleyball", "Badminton", "Table Tennis", "Co-working"];
const stamp = (iso: string) => new Date(iso).toLocaleString("sv-SE"); // 2026-12-18 01:39:12

// Grafana-style log stream under the charts. Search, sorting and pages are all done by the server.
export function LogPanel({ period, range, date, tick, onClearDate }: {
  period: string;
  range: string;
  date: string;
  tick: number; // changes on every refresh
  onClearDate: () => void;
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [category, setCategory] = useState("All");
  const [menu, setMenu] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  const [want, setWant] = useState(PAGE); // how many lines to show
  const [data, setData] = useState<{ total: number; lines: Line[] }>({ total: 0, lines: [] });
  const [open, setOpen] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const lines: Line[] = [];
      let total = 0;
      // The server sends at most 100 lines at a time.
      for (let skip = 0; skip < want; skip += 100) {
        const query = new URLSearchParams({
          period, range, date, q: search.trim(), sort, category: category === "All" ? "" : category,
          limit: String(Math.min(100, want - skip)), skip: String(skip),
        });
        const res = await fetch(`/api/admin/stats/logs?${query}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.message);
        lines.push(...body.lines);
        total = body.total;
        if (lines.length >= total) break;
      }
      setData({ total, lines });
      setError("");
    } catch {
      setError("Could not load the logs.");
    }
  }, [period, range, date, search, sort, category, want]);

  // The drop-down closes on Escape or a click anywhere else.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuBox.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  const pick = (set: (v: string) => void, value: string) => {
    set(value);
    setWant(PAGE);
  };
  const option = (name: string, on: boolean, choose: () => void) => (
    <button key={name} type="button" aria-pressed={on} onClick={choose} className={`block w-full rounded-lg px-2 py-1 text-left text-xs font-bold hover:bg-white/10 ${on ? "text-orange-500" : "text-gray-700"}`}>
      {name}
    </button>
  );

  // Wait a moment so typing does not send a request for every letter.
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load, tick]);

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-black text-gray-900">
          Logs <span className="text-xs font-medium text-gray-500">{data.lines.length} of {data.total}</span>
        </h2>
        {date && (
          <button type="button" onClick={onClearDate} className="rounded-lg border border-orange-500 px-2 py-1 text-xs font-bold text-orange-500">
            {date} only, show all
          </button>
        )}
        <div ref={menuBox} className="relative">
          <button type="button" aria-expanded={menu} onClick={() => setMenu(!menu)} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-bold text-gray-700">
            <ListFilter size={13} />
            Filter · {sort === "category" ? "Category" : sort === "oldest" ? "Time ↑" : "Time ↓"}
            {category !== "All" && ` · ${category}`}
            <ChevronDown size={13} />
          </button>
          {menu && (
            <div className="absolute left-0 z-20 mt-1 w-48 rounded-xl border border-white/20 bg-[#17110c] p-2 shadow-xl sm:left-auto sm:right-0">
              <p className="px-2 py-1 text-[10px] font-black uppercase text-gray-500">Sort by</p>
              {SORTS.map(([value, name]) => option(name, sort === value, () => pick(setSort, value)))}
              <p className="mt-2 px-2 py-1 text-[10px] font-black uppercase text-gray-500">Category</p>
              {CATEGORIES.map((c) => option(c, category === c, () => pick(setCategory, c)))}
              <button type="button" onClick={() => { pick(setSort, "newest"); setCategory("All"); }} className="mt-2 w-full rounded-lg border border-white/10 py-1 text-xs font-bold text-gray-500">
                Reset
              </button>
            </div>
          )}
        </div>
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setWant(PAGE);
          }}
          placeholder="Search name, email, place, reason"
          aria-label="Search logs"
          className="w-full rounded-lg border border-white/10 bg-transparent px-3 py-1.5 text-xs font-medium outline-none sm:w-64"
        />
      </div>

      {error && <p role="alert" className="text-xs font-bold text-gray-900">{error}</p>}
      {!error && data.lines.length === 0 && <p className="text-xs font-medium text-gray-500">No log lines.</p>}

      <ul className="max-h-[28rem] overflow-auto font-mono text-[11px] leading-relaxed [color-scheme:dark]">
        {data.lines.map((l) => {
          const id = l._id + l.kind;
          return (
            <li key={id} className="border-b border-l-4 border-b-white/5" style={{ borderLeftColor: LEVEL_COLOR[l.level] }}>
              <button type="button" aria-expanded={open === id} onClick={() => setOpen(open === id ? "" : id)} className="flex w-full flex-wrap gap-x-3 py-1 pl-2 text-left hover:bg-white/5">
                <span className="text-gray-500">{stamp(l.at)}</span>
                <span aria-hidden="true" className="w-2 text-center font-black" style={{ color: LEVEL_COLOR[l.level] }}>{l.kind === "booked" ? "●" : "×"}</span>
                <span className="min-w-0 flex-1 break-words text-gray-700">
                  {l.name} · {event(l)} · {sort === "category" && `${l.category}: `}{l.what || "a booking"} · {l.date} {l.timeSlot}
                  {l.note && ` · "${l.note}"`}
                </span>
              </button>
              {open === id && (
                <dl className="grid grid-cols-[5rem_1fr] gap-x-3 pb-2 pl-4 text-gray-500">
                  {[
                    ["user", l.name],
                    ["email", l.email || "(deleted)"],
                    ["event", `${event(l)} at ${stamp(l.at)}`],
                    ["booking", `${l.what || "?"}${l.unit ? `, ${l.unit}` : ""} on ${l.date} at ${l.timeSlot}`],
                    ...(l.note ? [["reason", l.note]] : []),
                  ].map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt>{k}</dt>
                      <dd className="min-w-0 break-words text-gray-700">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>

      {data.lines.length < data.total && (
        <button type="button" onClick={() => setWant(want + PAGE)} className="mt-3 rounded-lg border border-white/20 px-3 py-1.5 text-xs font-bold text-gray-700">
          Load more
        </button>
      )}
    </section>
  );
}
