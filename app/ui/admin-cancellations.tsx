"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { when, type Cancellation } from "./admin-format";
import { CancellationList } from "./cancellation-list";

type Row = { email: string; name: string; count: number; lastCancelledAt?: string; items: Cancellation[] };

// Third admin tab: everyone who has cancelled a booking, most often first, with their reasons.
export function AdminCancellations() {
  const [data, setData] = useState<{ total: number; users: Row[] } | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    // Wait until typing pauses before asking the server.
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/cancellations?q=${encodeURIComponent(search.trim())}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.message);
        setData(body);
        setError("");
      } catch {
        setError("Could not load the cancellations.");
      }
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <section className="space-y-4">
      <label className="glass-panel flex items-center gap-3 rounded-2xl px-4 py-3">
        <Search size={16} className="text-gray-500" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or email"
          aria-label="Search cancellations"
          className="w-full bg-transparent text-sm font-medium outline-none"
        />
      </label>

      {error && <p role="alert" className="glass-panel rounded-2xl p-5 text-sm font-bold text-gray-900">{error}</p>}
      {!data && !error && <p className="p-5 text-sm font-medium text-gray-500">Loading...</p>}
      {data && (
        <p className="px-1 text-sm font-black text-gray-900">
          {data.total} cancellation{data.total === 1 ? "" : "s"} by {data.users.length} user{data.users.length === 1 ? "" : "s"}
        </p>
      )}

      <ul className="space-y-3">
        {(data?.users || []).map((u) => (
          <li key={u.email} className="glass-panel rounded-2xl p-4">
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block text-sm font-black text-gray-900">{u.name || "(no name)"}</span>
                  <span className="block break-all text-xs font-medium text-gray-500">{u.email}</span>
                </span>
                <span className="text-right text-xs font-bold text-gray-500">
                  <span className="block text-base font-black text-orange-500">{u.count}</span>
                  last {when(u.lastCancelledAt)}
                </span>
              </summary>
              <div className="mt-3">
                <CancellationList items={u.items} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
