"use client";

import React, { useState, FormEvent } from "react";
import { Users, Calendar, Clock, Mail, X } from "lucide-react";
import { useNotify } from "./notifications";
import { DatePicker } from "./date-picker";

type SportType = "football" | "volleyball" | "badminton" | "tabletennis";

const sportsConfig: Record<SportType, { name: string; minParticipants: number; icon: string; color: string }> = {
  football: { name: "Football", minParticipants: 6, icon: "⚽", color: "green" },
  volleyball: { name: "Volleyball", minParticipants: 6, icon: "🏐", color: "orange" },
  badminton: { name: "Badminton", minParticipants: 4, icon: "🏸", color: "red" },
  tabletennis: { name: "Table Tennis", minParticipants: 2, icon: "🏓", color: "blue" },
};

export function SportsCategory({ user, onAddReservation }: any) {
  const notify = useNotify();
  const [selectedSport, setSelectedSport] = useState<SportType | null>(null);
  const [formData, setFormData] = useState({ date: "", time: "" });
  const [invitations, setInvitations] = useState<{ email: string; status: string }[]>([]);
  const [emailInput, setEmailInput] = useState("");

  const addInvitation = () => {
    if (!emailInput.trim()) return;
    if (invitations.some((inv) => inv.email === emailInput)) return;
    setInvitations([...invitations, { email: emailInput, status: "pending" }]);
    setEmailInput("");
  };

  const removeInvitation = (email: string) => {
    setInvitations(invitations.filter((inv) => inv.email !== email));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSport) return;

    if (!formData.date) {
      notify("Please choose a date.", "error");
      return;
    }

    const config = sportsConfig[selectedSport];
    const totalParticipants = invitations.length + 1;

    if (totalParticipants < config.minParticipants) {
      notify(`Minimum ${config.minParticipants} participants required.`, "error");
      return;
    }

    const reservationData = {
      sport: config.name,
      date: formData.date,
      timeSlot: formData.time,
      hostName: user.name,
      hostEmail: user.email,
      invitees: invitations.map((inv) => inv.email), // server re-checks the minimum players with this
    };

    try {
      // UPDATED PATH: Removed /auth/ to match your folder deletion
      const res = await fetch("/api/reservation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reservationData),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to save reservation");
      }
      const savedRes = await res.json();

      // 2. Send Invitations to each email added
      const failedInvites: string[] = [];
      for (const inv of invitations) {
        const inviteRes = await fetch("/api/invitation/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: inv.email,
            reservationId: savedRes._id
          }),
        });
        if (!inviteRes.ok) {
          const err = await inviteRes.json().catch(() => ({}));
          failedInvites.push(`${inv.email} (${err.message || "failed"})`);
        }
      }

      onAddReservation(savedRes);
      setSelectedSport(null);
      setInvitations([]);
      setFormData({ date: "", time: "" });
      if (failedInvites.length) {
        notify(`${config.name} reservation confirmed, but these invites failed: ${failedInvites.join(", ")}`, "error");
      } else {
        notify(`${config.name} reservation confirmed and invites sent.`, "success");
      }
    } catch (err) {
      console.error(err);
      notify(err instanceof Error ? err.message : "Error saving reservation to database.", "error");
    }
  };

  if (!selectedSport) {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
          
          <h2 className="text-2xl font-black text-gray-900">Sports Facilities</h2>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          {Object.entries(sportsConfig).map(([key, config]) => (
            <button
              key={key}
              onClick={() => setSelectedSport(key as SportType)}
              className="p-8 bg-white border-2 border-gray-100 rounded-[2rem] hover:border-blue-500 hover:shadow-xl transition-all group text-center"
            >
              <div className="text-6xl mb-4 group-hover:scale-110 transition-transform">{config.icon}</div>
              <h3 className="text-xl font-black mb-2 text-gray-900 opacity-100">{config.name}</h3>
              <div className="flex items-center gap-2 text-gray-900 justify-center font-bold">
                <Users className="w-4 h-4" />
                <span className="text-sm">Min {config.minParticipants} players</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const config = sportsConfig[selectedSport];

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div className="relative bg-white rounded-[2.5rem] border border-gray-100 p-10 shadow-sm">
        <button
          type="button"
          onClick={() => setSelectedSport(null)}
          aria-label="Cancel booking"
          className="absolute top-5 right-5 rounded-full p-2 text-white opacity-80 transition hover:opacity-100 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <X size={22} />
        </button>
        <div className="flex items-center gap-5 mb-10">
          <span className="text-6xl">{config.icon}</span>
          <div>
            <h2 className="text-3xl font-black text-gray-900">{config.name}</h2>
            <p className="text-gray-400 font-bold">Minimum {config.minParticipants} participants required</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block mb-2 font-black text-gray-700 uppercase text-[10px] tracking-widest">Host Name</label>
            <input type="text" readOnly value={user.name} className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl font-bold text-gray-800 cursor-not-allowed" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block mb-2 font-black text-gray-700 uppercase text-[10px] tracking-widest flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0070f3]" /> Date
              </label>
              <DatePicker value={formData.date} onChange={(date) => setFormData({ ...formData, date })} className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl font-bold focus:ring-2 focus:ring-blue-100 transition-all outline-none text-gray-800" />
            </div>

            <div>
              <label className="block mb-2 font-black text-gray-700 uppercase text-[10px] tracking-widest flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0070f3]" /> Time Slot
              </label>
              <select required className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl font-bold appearance-none outline-none focus:ring-2 focus:ring-blue-100 text-gray-800" value={formData.time} onChange={(e) => setFormData({ ...formData, time: e.target.value })}>
                <option value="">Select Time</option>
                {Array.from({ length: 14 }, (_, i) => i + 6).map((hour) => (
                  <option key={hour} value={`${hour}:00`}>{hour.toString().padStart(2, '0')}:00</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block mb-2 font-black text-gray-700 uppercase text-[10px] tracking-widest flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0070f3]" /> Invite Participants
            </label>
            <div className="flex gap-2 mb-4 text-gray-800">
              <input type="email" value={emailInput} onChange={(e) => setEmailInput(e.target.value)} className="flex-1 px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl font-bold outline-none focus:ring-2 focus:ring-blue-100" placeholder="email@example.com" />
              <button type="button" onClick={addInvitation} className="px-6 py-4 bg-gray-900 text-white rounded-2xl font-black hover:bg-black transition-all active:scale-95 shadow-md">Add</button>
            </div>

            {invitations.length > 0 && (
              <div className="grid grid-cols-1 gap-2 mb-4">
                {invitations.map((inv) => (
                  <div key={inv.email} className="flex items-center justify-between p-4 bg-blue-50 border border-blue-100 rounded-2xl animate-in fade-in slide-in-from-top-2">
                    <span className="text-sm font-bold text-[#0070f3]">{inv.email}</span>
                    <button type="button" onClick={() => removeInvitation(inv.email)} className="text-red-500 hover:bg-red-50 p-1 rounded-lg transition-colors"><X className="w-5 h-5" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="submit" className="w-full py-5 bg-[#0070f3] text-white rounded-[1.5rem] font-black shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all active:scale-95">
            Confirm Reservation
          </button>
        </form>
      </div>
    </div>
  );
}
