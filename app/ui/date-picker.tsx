"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Today's date in the user's own time zone, as YYYY-MM-DD. */
export function todayKey() {
  const now = new Date();
  return toKey(now.getFullYear(), now.getMonth(), now.getDate());
}

type Props = {
  value: string; // YYYY-MM-DD or ""
  onChange: (value: string) => void;
  className?: string;
  ariaLabel?: string;
};

/**
 * In-app calendar (no native <input type="date">, which is unreliable in some browsers).
 * Days before today are disabled. Open/closed state and the shown month live here, so a
 * parent re-render (the 5 s polling in page.tsx) does not close or reset it.
 */
export function DatePicker({ value, onChange, className = "", ariaLabel = "Choose date" }: Props) {
  const today = todayKey();
  const [open, setOpen] = useState(false);
  const initial = value || today;
  const [view, setView] = useState({ y: Number(initial.slice(0, 4)), m: Number(initial.slice(5, 7)) - 1 });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const todayY = Number(today.slice(0, 4));
  const todayM = Number(today.slice(5, 7)) - 1;
  const canGoPrev = view.y > todayY || (view.y === todayY && view.m > todayM);

  const shift = (delta: number) => {
    const d = new Date(view.y, view.m + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };

  const firstWeekday = new Date(view.y, view.m, 1).getDay();
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const label = value ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : "Select date";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            const base = value || today;
            setView({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 });
          }
          setOpen(!open);
        }}
        className={`flex items-center justify-between gap-3 text-left ${className}`}
      >
        <span className={value ? "" : "opacity-60"}>{label}</span>
        <Calendar size={16} className="text-[var(--accent)] shrink-0" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Calendar"
          className="absolute left-0 top-full z-50 mt-2 w-72 rounded-2xl border border-[var(--border)] bg-[#0f0f0f] p-4 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              disabled={!canGoPrev}
              onClick={() => shift(-1)}
              className="rounded-full p-1.5 text-white hover:bg-white/10 disabled:opacity-25 disabled:hover:bg-transparent"
            >
              <ChevronLeft size={18} />
            </button>
            <span className="text-sm font-black text-white">{MONTHS[view.m]} {view.y}</span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shift(1)}
              className="rounded-full p-1.5 text-white hover:bg-white/10"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1 text-[10px] font-black uppercase text-[var(--muted)]">{w}</span>
            ))}
            {cells.map((day, i) => {
              if (day === null) return <span key={`e${i}`} />;
              const key = toKey(view.y, view.m, day);
              const disabled = key < today;
              const selected = key === value;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={disabled}
                  aria-label={key}
                  aria-pressed={selected}
                  onClick={() => {
                    onChange(key);
                    setOpen(false);
                  }}
                  className={`h-9 rounded-lg text-sm font-bold transition ${
                    selected
                      ? "bg-[var(--accent)] text-black"
                      : key === today
                        ? "border border-[var(--accent)] text-white hover:bg-white/10"
                        : "text-white hover:bg-white/10"
                  } disabled:cursor-not-allowed disabled:text-white/20 disabled:hover:bg-transparent`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
