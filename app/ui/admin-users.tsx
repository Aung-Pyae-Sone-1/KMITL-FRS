"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Search } from "lucide-react";
import { useNotify } from "./notifications";
import { when, type Cancellation } from "./admin-format";
import { CancellationList } from "./cancellation-list";

type AdminUser = {
  _id: string;
  name?: string;
  email: string;
  role?: string;
  banActive: boolean;
  createdAt?: string;
  image?: string;
  bannedUntil?: string;
  activeBookings: number;
  cancelCount: number;
  lastCancelReason: string;
};

type Details = {
  user: { role?: string; createdAt?: string; phoneNumber?: string; banActive: boolean; bannedUntil?: string };
  hostedCount: number;
  activeCount: number;
  cancellationCount: number;
  cancellations: Cancellation[];
};

// The admin's list of accounts. The server checks every action again, so these buttons are
// only the convenient way to call it.
export function AdminUsers() {
  const notify = useNotify();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [me, setMe] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banning, setBanning] = useState<AdminUser | null>(null);
  const [days, setDays] = useState("1"); // "0" = until lifted
  const [viewing, setViewing] = useState<AdminUser | null>(null); // whose details are open
  const [history, setHistory] = useState<Details | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null); // who the dialog is asking about

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/users?q=${encodeURIComponent(search.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setUsers(null);
        setError(data.message || "Could not load the users.");
      } else {
        setUsers(data.users);
        setMe(data.me);
        setError("");
      }
    } catch {
      setError("Could not load the users. Check your connection.");
    }
  }, [search]);

  // Wait until typing pauses before asking the server.
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  // Esc closes whichever dialog is open.
  useEffect(() => {
    if (!deleting && !banning && !viewing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDeleting(null);
      setBanning(null);
      setViewing(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [deleting, banning, viewing]);

  const openDetails = async (u: AdminUser) => {
    setViewing(u);
    setHistory(null);
    try {
      const res = await fetch(`/api/admin/users/details?userId=${u._id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setHistory(data);
    } catch {
      notify("Could not load the details.", "error");
      setViewing(null);
    }
  };

  // Shared by ban, unban and delete: send, show the server's message, reload the list.
  const act = async (id: string, url: string, init: RequestInit) => {
    setBusyId(id);
    try {
      const res = await fetch(url, init);
      const data = await res.json().catch(() => ({}));
      notify(data.message || "Something went wrong.", res.ok ? "success" : "error");
    } catch {
      notify("Could not reach the server.", "error");
    } finally {
      await load();
      setBusyId(null);
    }
  };

  const setBanned = (u: AdminUser, banned: boolean, durationDays?: number) => {
    setBanning(null);
    act(u._id, "/api/admin/users/ban", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u._id, banned, ...(durationDays ? { durationDays } : {}) }),
    });
  };

  const remove = (u: AdminUser) => {
    setDeleting(null);
    act(u._id, "/api/admin/users", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u._id }),
    });
  };

  return (
    <section className="space-y-4">
      <label className="glass-panel flex items-center gap-3 rounded-2xl px-4 py-3">
        <Search size={16} className="text-gray-500" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or email"
          aria-label="Search accounts"
          className="w-full bg-transparent text-sm font-medium outline-none"
        />
      </label>

      {error && <p role="alert" className="glass-panel rounded-2xl p-5 text-sm font-bold text-gray-900">{error}</p>}
      {!users && !error && <p className="p-5 text-sm font-medium text-gray-500">Loading...</p>}
      {users && users.length === 0 && <p className="p-5 text-sm font-medium text-gray-500">No accounts match.</p>}

      {users && users.length > 0 && (
        <div className="glass-panel overflow-x-auto rounded-2xl">
          <table className="w-full text-left text-xs font-medium">
            <thead>
              <tr className="border-b border-gray-200 text-gray-500">
                {["User", "Role", "Status", "Created", "Upcoming bookings", "Cancels", ""].map((h) => (
                  <th key={h} className="px-3 py-3 font-black">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u._id} className="border-b border-gray-200 last:border-0">
                  <td className="px-3 py-3">
                    <span className="block font-black text-gray-900">{u.name || "(no name)"}</span>
                    <span className="block text-gray-500">{u.email}</span>
                  </td>
                  <td className="px-3 py-3 text-gray-500">{u.role || "user"}</td>
                  <td className={`px-3 py-3 font-black ${u.banActive ? "text-red-400" : "text-gray-500"}`}>
                    {u.banActive ? "Banned" : "Active"}
                    {u.banActive && (
                      <span className="block whitespace-nowrap font-medium">
                        {u.bannedUntil ? `until ${when(u.bannedUntil)}` : "(until lifted)"}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-gray-500">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "-"}
                  </td>
                  <td className="px-3 py-3 text-gray-500">{u.activeBookings}</td>
                  <td className="max-w-48 px-3 py-3 text-gray-500">
                    <span className="font-black text-gray-900">{u.cancelCount}</span>
                    {u.cancelCount > 0 && (
                      <span className="block truncate" title={u.lastCancelReason}>
                        Last: {u.lastCancelReason || "no reason given"}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex min-w-32 flex-wrap items-center justify-end gap-1">
                    <button
                      onClick={() => openDetails(u)}
                      className="rounded-xl px-3 py-2 font-black text-orange-500"
                    >
                      Details
                    </button>
                    {u._id === me || u.role === "admin" ? (
                      <span className="font-black text-gray-500">{u._id === me ? "You" : "Admin"}</span>
                    ) : (
                      <>
                        <button
                          disabled={busyId === u._id}
                          onClick={() => {
                            if (u.banActive) return setBanned(u, false);
                            setDays("1");
                            setBanning(u);
                          }}
                          className="rounded-xl border border-gray-200 bg-white px-3 py-2 font-black text-gray-700 disabled:opacity-50"
                        >
                          {u.banActive ? "Lift ban" : "Ban"}
                        </button>
                        {u.banActive && (
                          <button
                            disabled={busyId === u._id}
                            onClick={() => {
                              setDays("1");
                              setBanning(u);
                            }}
                            className="rounded-xl px-3 py-2 font-black text-gray-500"
                          >
                            Change length
                          </button>
                        )}
                        <button
                          disabled={busyId === u._id}
                          onClick={() => setDeleting(u)}
                          className="rounded-xl px-3 py-2 font-black text-red-400 hover:bg-red-50 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </>
                    )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* How long should the ban last? */}
      {banning && (
        <Dialog title="Ban this account" onClose={() => setBanning(null)}>
          <p className="mt-2 break-all text-sm font-bold text-gray-500">{banning.email}</p>
          <label className="mt-4 block text-left text-xs font-bold text-gray-500">
            How long?
            <select
              autoFocus
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-3 text-sm font-bold"
            >
              {[1, 2, 3, 5, 7].map((d) => (
                <option key={d} value={d}>{d === 7 ? "1 week" : `${d} day${d === 1 ? "" : "s"}`}</option>
              ))}
              <option value="0">Until I lift it</option>
            </select>
          </label>
          <div className="mt-6 flex gap-3">
            <button
              onClick={() => setBanning(null)}
              className="flex-1 rounded-2xl border border-gray-200 px-4 py-3 text-sm font-black text-gray-600"
            >
              Close
            </button>
            <button
              onClick={() => setBanned(banning, true, Number(days))}
              className="flex-1 rounded-2xl bg-red-500 px-4 py-3 text-sm font-black text-white hover:bg-red-600"
            >
              Ban account
            </button>
          </div>
        </Dialog>
      )}

      {/* One person's details: their cancellations and the reasons they typed. */}
      {viewing && (
        <Dialog title={viewing.name || "(no name)"} onClose={() => setViewing(null)}>
          <p className="mt-1 break-all text-sm font-bold text-gray-500">{viewing.email}</p>
          {!history && <p className="mt-3 text-xs font-medium text-gray-500">Loading...</p>}
          {history && (
            <>
              <p className="mt-2 text-xs font-medium text-gray-500">
                {history.user.role || "user"} · joined {history.user.createdAt ? new Date(history.user.createdAt).toLocaleDateString() : "-"}
                {history.user.phoneNumber ? ` · ${history.user.phoneNumber}` : ""}
                {history.user.banActive
                  ? ` · banned ${history.user.bannedUntil ? `until ${when(history.user.bannedUntil)}` : "(until lifted)"}`
                  : ""}
              </p>
              <p className="mt-3 text-sm font-black text-gray-900">
                {history.cancellationCount} cancellation{history.cancellationCount === 1 ? "" : "s"} · {history.hostedCount} booked in
                total · {history.activeCount} upcoming
              </p>
              <div className="mt-3 max-h-64 overflow-y-auto">
                <CancellationList items={history.cancellations} />
              </div>
            </>
          )}
          <button
            autoFocus
            onClick={() => setViewing(null)}
            className="mt-6 w-full rounded-2xl border border-gray-200 px-4 py-3 text-sm font-black text-gray-600"
          >
            Close
          </button>
        </Dialog>
      )}

      {/* Delete cannot be undone, so it asks first. */}
      {deleting && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setDeleting(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            className="w-full max-w-sm rounded-[2rem] border border-gray-100 bg-white p-8 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-500">
              <AlertCircle size={28} />
            </div>
            <h3 id="delete-dialog-title" className="text-xl font-black text-gray-900">Delete this account?</h3>
            <p className="mt-2 break-all text-sm font-bold text-gray-500">{deleting.email}</p>
            <p className="mt-2 text-xs font-bold text-gray-400">
              Their upcoming bookings ({deleting.activeBookings}) will be cancelled and their invitations removed. Past
              bookings stay in the history. This cannot be undone.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                autoFocus
                onClick={() => setDeleting(null)}
                className="flex-1 rounded-2xl border border-gray-200 px-4 py-3 text-sm font-black text-gray-600 hover:bg-white/5"
              >
                Keep account
              </button>
              <button
                onClick={() => remove(deleting)}
                className="flex-1 rounded-2xl bg-red-500 px-4 py-3 text-sm font-black text-white hover:bg-red-600"
              >
                Delete account
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-[2rem] border border-gray-100 bg-white p-8 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-xl font-black text-gray-900">{title}</h3>
        {children}
      </div>
    </div>
  );
}
