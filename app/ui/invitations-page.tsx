"use client";

import { useEffect, useState } from "react";
import { Check, X, Timer, Calendar, Clock, Mail } from "lucide-react";
import { useNotify } from "./notifications";
import type { Invite } from "@/lib/types";

// The Invitations page (header link "Invites"). Three groups, in this order:
// pending (can answer), accepted, declined. An invite nobody answered in time is
// shown in the last group, marked "Expired", because it counts as a "no".
type Kind = "pending" | "accepted" | "declined";

type CardProps = {
  now: number;
  busyId: string | null;
  respond: (invitationId: string, response: "accepted" | "declined") => void;
};

const overdue = (i: Invite, now: number) => i.status === "pending" && new Date(i.expiresAt).getTime() <= now;

function timeLeft(expiresAt: string, now: number) {
  const diff = Math.max(0, new Date(expiresAt).getTime() - now);
  const m = Math.floor(diff / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return `${m}m ${String(s).padStart(2, "0")}s left`;
}

export function InvitationsPage({ invites, onChanged }: { invites: Invite[]; onChanged: () => void }) {
  const notify = useNotify();
  const [now, setNow] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);

  // Tick every second so the countdowns run and an overdue invite drops out of "pending" at once.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const isOverdue = (i: Invite) => overdue(i, now);
  const pending = invites.filter((i) => i.status === "pending" && !isOverdue(i));
  const accepted = invites.filter((i) => i.status === "accepted");
  const declined = invites.filter((i) => i.status === "declined" || i.status === "expired" || isOverdue(i));

  const respond = async (invitationId: string, response: "accepted" | "declined") => {
    setBusyId(invitationId);
    try {
      const res = await fetch("/api/invitation/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId, response }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) notify(data.message || "Could not send your answer.", "error");
      else notify(response === "accepted" ? "Invitation accepted." : "Invitation declined.", "success");
    } catch {
      notify("Could not send your answer. Check your connection.", "error");
    } finally {
      setBusyId(null);
      onChanged();
    }
  };

  const cardProps = { now, busyId, respond };

  return (
    <main className="mx-auto mt-8 max-w-5xl space-y-10 px-4 pb-20">
      <div className="rounded-[2.5rem] border border-orange-500/30 bg-gradient-to-br from-[#1b120a] to-[#2a1708] p-10 text-white shadow-2xl shadow-black/50">
        <h1 className="flex items-center gap-3 text-4xl font-black tracking-tight"><Mail size={32} /> Invitations</h1>
        <p className="mt-3 text-sm font-medium text-orange-100/80">
          Games you were invited to. An invitation lasts 1 hour; if you don&apos;t answer it expires and counts as a no.
        </p>
      </div>
      <Section title="Pending" hint="Nothing waiting for your answer." items={pending} kind="pending" {...cardProps} />
      <Section title="Accepted" hint="You haven't accepted any invitations yet." items={accepted} kind="accepted" {...cardProps} />
      <Section title="Declined" hint="No declined or expired invitations." items={declined} kind="declined" {...cardProps} />
    </main>
  );
}

function Card({ inv, kind, now, busyId, respond }: CardProps & { inv: Invite; kind: Kind }) {
  const id = inv.invitationId;
  const busy = busyId === id;
  const expired = kind === "declined" && (inv.status === "expired" || overdue(inv, now));
  const bookingCancelled = inv.reservationStatus === "cancelled";
  return (
    <li className="rounded-2xl border border-white/10 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-black text-gray-900">{inv.sport || inv.facility || "Booking"}</h3>
            {kind === "accepted" && <Tag color="text-green-500">Accepted</Tag>}
            {kind === "declined" && <Tag color="text-red-400">{expired ? "Expired" : "Declined"}</Tag>}
            {bookingCancelled && <Tag color="text-gray-400">{inv.cancelReason === "admin" ? "Removed by admin" : "Booking cancelled"}</Tag>}
          </div>
          <p className="text-xs font-medium text-gray-500">
            Invited by <span className="font-bold text-gray-700">{inv.senderName || inv.hostName}</span>
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-bold text-gray-500">
            <span className="flex items-center gap-1.5"><Calendar size={15} className="text-orange-500" /> {inv.date}</span>
            <span className="flex items-center gap-1.5"><Clock size={15} className="text-orange-500" /> {inv.timeSlot}</span>
            {kind === "pending" && (
              <span className="flex items-center gap-1.5 text-orange-500"><Timer size={15} /> {timeLeft(inv.expiresAt, now)}</span>
            )}
          </div>
        </div>
        {kind === "pending" && (
          <div className="flex gap-2">
            <button
              disabled={busy}
              onClick={() => respond(id, "accepted")}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#0070f3] px-5 py-2.5 text-sm font-black text-white transition-transform hover:scale-105 disabled:opacity-50"
            >
              <Check size={16} /> Accept
            </button>
            <button
              disabled={busy}
              onClick={() => respond(id, "declined")}
              className="flex items-center justify-center gap-2 rounded-xl bg-gray-100 px-5 py-2.5 text-sm font-black text-gray-600 transition-colors hover:bg-gray-200 disabled:opacity-50"
            >
              <X size={16} /> Decline
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

function Section({ title, hint, items, kind, ...cardProps }: CardProps & { title: string; hint: string; items: Invite[]; kind: Kind }) {
  return (
  <section className="space-y-3">
    <div className="ml-1 flex items-baseline gap-3">
      <h2 className="text-lg font-black text-gray-900">{title}</h2>
      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-black text-gray-500">{items.length}</span>
    </div>
    {items.length === 0 ? (
      <p className="ml-1 text-xs font-medium text-gray-400">{hint}</p>
    ) : (
      <ul className="space-y-3">
        {items.map((inv) => (
          <Card key={inv.invitationId} inv={inv} kind={kind} {...cardProps} />
        ))}
      </ul>
    )}
  </section>
  );
}

function Tag({ color, children }: { color: string; children: React.ReactNode }) {
  return <span className={`text-[10px] font-black uppercase tracking-wide ${color}`}>● {children}</span>;
}
