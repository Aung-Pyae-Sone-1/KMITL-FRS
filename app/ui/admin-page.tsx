"use client";

import { useState } from "react";
import { AdminStats } from "./admin-stats";
import { AdminUsers } from "./admin-users";
import { AdminCancellations } from "./admin-cancellations";
import { AdminActivity } from "./admin-activity";

// The admin area: one header link, five tabs.
const TABS = { stats: "Statistics", past: "Past", users: "Users", cancellations: "Cancellations", activity: "Activity" } as const;
export function AdminPage() {
  const [tab, setTab] = useState<keyof typeof TABS>("stats");

  return (
    <div className="mx-auto mt-8 max-w-5xl space-y-6 px-4 pb-20">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`rounded-xl border px-4 py-2 text-sm font-black ${
              tab === t ? "border-orange-500 text-orange-500" : "border-gray-200 text-gray-500"
            }`}
          >
            {TABS[t]}
          </button>
        ))}
      </div>
      {tab === "stats" && <AdminStats key="current" period="current" />}
      {tab === "past" && <AdminStats key="past" period="past" />}
      {tab === "users" && <AdminUsers />}
      {tab === "cancellations" && <AdminCancellations />}
      {tab === "activity" && <AdminActivity />}
    </div>
  );
}
