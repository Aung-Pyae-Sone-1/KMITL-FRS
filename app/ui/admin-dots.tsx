"use client";

import { useEffect, useRef, useState } from "react";

export type Dot = {
  id: string;
  date: string;
  hour: string; // "09:00"
  what: string;
  category: "Sport" | "Co-working";
  unit: string;
  cancelled: boolean;
  host: string;
  why: string; // who cancelled and why, "" if not cancelled
};

const CHIPS = ["All", "Football", "Volleyball", "Badminton", "Table Tennis", "Co-working"];
const MAX_IN_CELL = 3; // more bookings than this in one cell become a "+N" marker

export const COLOR = { active: "#16a34a", cancelled: "#ef4444" };
const BOOKABLE = Array.from({ length: 14 }, (_, i) => `${String(i + 6).padStart(2, "0")}:00`); // 06:00 to 19:00

// Red dots carry a small cross as well, so they can be told apart without seeing the colour.
function Mark({ cancelled }: { cancelled: boolean }) {
  return (
    <span className="flex h-3 w-3 items-center justify-center rounded-full text-[9px] font-black leading-none text-black" style={{ background: cancelled ? COLOR.cancelled : COLOR.active }}>
      {cancelled ? "×" : ""}
    </span>
  );
}

export function Legend({ activeName }: { activeName: string }) {
  return (
    <div className="flex gap-4 text-xs font-bold text-gray-500">
      <span className="flex items-center gap-1.5"><Mark cancelled={false} /> {activeName}</span>
      <span className="flex items-center gap-1.5"><Mark cancelled /> Cancelled</span>
    </div>
  );
}

const day = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

// The timeline: days across, hours down, one dot per booking. Point at (or tab to) a dot to read
// it, click it to show only that day in the logs.
export function DotTimeline({ dates, dots: all, total, today, activeName, newest, onSelect }: {
  dates: string[];
  dots: Dot[];
  total: number; // all bookings in the range, to say so if not all are drawn
  today: string; // highlighted column ("" for history)
  activeName: string;
  newest: boolean; // history opens scrolled to the latest day
  onSelect: (date: string) => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ dots: Dot[]; x: number; y: number } | null>(null);
  const [chip, setChip] = useState("All");
  const dots = all.filter((d) => chip === "All" || (chip === "Co-working" ? d.category === chip : d.what === chip));

  useEffect(() => {
    if (newest && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [newest, dates.length]);

  const hours = [...new Set([...BOOKABLE, ...dots.map((d) => d.hour)])].sort();
  const cells = new Map<string, Dot[]>();
  for (const d of dots) {
    const key = `${d.date} ${d.hour}`;
    cells.set(key, [...(cells.get(key) ?? []), d]);
  }

  const show = (list: Dot[], el: HTMLElement) => {
    const box = panel.current!.getBoundingClientRect();
    const at = el.getBoundingClientRect();
    // Keep the box inside the panel.
    const x = Math.min(Math.max(at.left - box.left + at.width / 2, 130), box.width - 130);
    setTip({ dots: list, x, y: at.top - box.top });
  };

  const button = (list: Dot[], label: string, children: React.ReactNode, className: string) => (
    <button
      key={list[0].id}
      type="button"
      onMouseEnter={(e) => show(list, e.currentTarget)}
      onMouseLeave={() => setTip(null)}
      onFocus={(e) => show(list, e.currentTarget)}
      onBlur={() => setTip(null)}
      onClick={() => onSelect(list[0].date)}
      aria-label={label}
      className={className}
    >
      {children}
    </button>
  );
  const describe = (d: Dot) =>
    `${d.what}, ${d.category}, ${day(d.date, { day: "numeric", month: "short" })} ${d.hour}, ${d.cancelled ? "cancelled" : activeName.toLowerCase()}`;
  const cell = (list: Dot[]) => {
    const shown = list.length > MAX_IN_CELL ? list.slice(0, MAX_IN_CELL - 1) : list;
    const rest = list.slice(shown.length);
    return (
      <>
        {shown.map((d) => button([d], describe(d), <Mark cancelled={d.cancelled} />, "flex h-5 w-4 items-center justify-center hover:scale-125 focus-visible:scale-125"))}
        {rest.length > 0 && button(rest, `${rest.length} more bookings: ${rest.map(describe).join("; ")}`, `+${rest.length}`, "px-0.5 text-[10px] font-black text-gray-900")}
      </>
    );
  };

  return (
    <section ref={panel} className="glass-panel relative rounded-2xl p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-black text-gray-900">Booking timeline</h2>
        <Legend activeName={activeName} />
      </div>
      <p className="mb-2 text-xs font-medium text-gray-500">
        Point at a dot to see the booking, click it to show that day in the logs.
        {total > all.length && ` Showing ${all.length} of ${total}: pick a shorter range to see the rest.`}
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={chip === c}
            onClick={() => setChip(c)}
            className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${chip === c ? "border-orange-500 text-orange-500" : "border-white/10 text-gray-500"}`}
          >
            {c}
          </button>
        ))}
      </div>

      {dates.length === 0 ? (
        <p className="text-xs font-medium text-gray-500">No bookings yet.</p>
      ) : (
        <div ref={scroller} onScroll={() => setTip(null)} className="overflow-x-auto [color-scheme:dark]">
          <div className="grid min-w-full text-[10px] font-bold text-gray-500" style={{ gridTemplateColumns: `3rem repeat(${dates.length}, minmax(2.75rem, 1fr))` }}>
            {hours.map((hour) => (
              <div key={hour} className="contents">
                <span className="sticky left-0 z-10 flex h-6 items-center bg-[#0f0b08]">{hour}</span>
                {dates.map((date) => (
                  <span key={date} className={`flex min-h-6 items-center justify-center border-b border-l border-white/5 ${date === today ? "bg-orange-500/10" : ""}`}>
                    {cells.has(`${date} ${hour}`) && cell(cells.get(`${date} ${hour}`)!)}
                  </span>
                ))}
              </div>
            ))}
            <span className="sticky left-0 bg-[#0f0b08]" />
            {dates.map((date) => (
              <span key={date} className={`pt-1 text-center leading-tight ${date === today ? "text-orange-500" : ""}`}>
                {day(date, { day: "numeric" })}
                <br />
                {day(date, { month: "short" })}
              </span>
            ))}
          </div>
        </div>
      )}

      {tip && (
        <div role="tooltip" className="pointer-events-none absolute z-20 w-60 -translate-x-1/2 -translate-y-full space-y-2 rounded-xl border border-white/20 bg-[#17110c] p-3 text-xs shadow-xl" style={{ left: tip.x, top: tip.y - 6 }}>
          {tip.dots.map((d) => (
            <div key={d.id}>
              <p className="font-black text-gray-900">{d.what}</p>
              <p className="font-medium text-gray-500">{d.category}{d.unit && ` · ${d.unit}`}</p>
              <p className="font-medium text-gray-500">{day(d.date, { weekday: "short", day: "numeric", month: "short" })}, {d.hour} · {d.host}</p>
              <p className="mt-1 flex items-center gap-1.5 font-bold text-gray-700">
                <Mark cancelled={d.cancelled} /> {d.cancelled ? "Cancelled" : activeName}
              </p>
              {d.why && <p className="break-words font-medium text-gray-500">{d.why}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
