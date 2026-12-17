"use client";

import { useEffect, useState } from "react";
import { when } from "./admin-format";

type Action = {
  _id: string;
  adminEmail: string;
  action: "ban" | "unban" | "delete";
  targetEmail: string;
  detail: string;
  createdAt: string;
};

const LABEL = { ban: "Banned", unban: "Lifted the ban on", delete: "Deleted" } as const;

// Fourth admin tab: who did what, and when.
export function AdminActivity() {
  const [actions, setActions] = useState<Action[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/log")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message);
        setActions(data.actions);
      })
      .catch(() => setError("Could not load the activity."));
  }, []);

  if (error) return <p role="alert" className="glass-panel rounded-2xl p-5 text-sm font-bold text-gray-900">{error}</p>;
  if (!actions) return <p className="p-5 text-sm font-medium text-gray-500">Loading...</p>;
  if (actions.length === 0) return <p className="p-5 text-sm font-medium text-gray-500">No admin actions yet.</p>;

  return (
    <ul className="space-y-2">
      {actions.map((a) => (
        <li key={a._id} className="glass-panel flex flex-wrap justify-between gap-2 rounded-2xl p-4 text-xs">
          <div className="min-w-0">
            <p className="break-all text-sm font-black text-gray-900">
              {LABEL[a.action]} {a.targetEmail || "an account"}
              {a.detail && <span className="font-medium text-gray-500"> · {a.detail}</span>}
            </p>
            <p className="break-all font-medium text-gray-500">by {a.adminEmail}</p>
          </div>
          <span className="font-bold text-gray-500">{when(a.createdAt)}</span>
        </li>
      ))}
    </ul>
  );
}
