"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  DoorOpen,
  Gamepad2,
  LayoutGrid,
  Mic2,
  Users,
} from "lucide-react";
import { useNotify } from "./notifications";
import { DatePicker, todayKey } from "./date-picker";
import type { CurrentUser } from "@/lib/types";

type HubId = "hm" | "kllc";

interface CoworkingSpace {
  id: string;
  hub: HubId;
  name: string;
  location: string;
  totalUnits: number;
  unitLabel: string;
  icon: "room" | "table" | "meeting" | "karaoke" | "game";
}

const hubs: Record<HubId, { name: string; location: string }> = {
  hm: { name: "HM", location: "HM Building" },
  kllc: { name: "KLLC", location: "KLLC Building" },
};

const coworkingSpaces: CoworkingSpace[] = [
  {
    id: "hm-private-room",
    hub: "hm",
    name: "Private Room",
    location: "HM-605",
    totalUnits: 2,
    unitLabel: "Room",
    icon: "room",
  },
  {
    id: "hm-605-table",
    hub: "hm",
    name: "Open Tables",
    location: "HM-605",
    totalUnits: 12,
    unitLabel: "Table",
    icon: "table",
  },
  {
    id: "hm-7f-table",
    hub: "hm",
    name: "Open Tables",
    location: "HM 7th Floor",
    totalUnits: 6,
    unitLabel: "Table",
    icon: "table",
  },
  {
    id: "kllc-meeting-room",
    hub: "kllc",
    name: "Meeting Room",
    location: "KLLC",
    totalUnits: 2,
    unitLabel: "Room",
    icon: "meeting",
  },
  {
    id: "kllc-karaoke",
    hub: "kllc",
    name: "Karaoke Room",
    location: "KLLC",
    totalUnits: 1,
    unitLabel: "Room",
    icon: "karaoke",
  },
  {
    id: "kllc-game-room",
    hub: "kllc",
    name: "Game Room",
    location: "KLLC",
    totalUnits: 1,
    unitLabel: "Room",
    icon: "game",
  },
];

function SpaceIcon({ type }: { type: CoworkingSpace["icon"] }) {
  if (type === "table") return <LayoutGrid size={24} />;
  if (type === "meeting") return <Users size={24} />;
  if (type === "karaoke") return <Mic2 size={24} />;
  if (type === "game") return <Gamepad2 size={24} />;
  return <DoorOpen size={24} />;
}

function isPrivateRoom(space: CoworkingSpace | null) {
  return space?.name === "Private Room";
}

export function MembershipCategory({ user, onAddReservation }: { user: CurrentUser; onAddReservation: () => void }) {
  const notify = useNotify();
  const [selectedHub, setSelectedHub] = useState<HubId>("hm");
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    date: todayKey(),
    time: "",
  });

  const spacesInHub = useMemo(
    () => coworkingSpaces.filter((space) => space.hub === selectedHub),
    [selectedHub],
  );

  const selectedSpace = useMemo(
    () => coworkingSpaces.find((space) => space.id === selectedSpaceId) || null,
    [selectedSpaceId],
  );

  // Which units of this space are already booked at the chosen date and time.
  const slotKey = selectedSpaceId && formData.time ? `${selectedSpaceId}&date=${formData.date}&time=${formData.time}` : "";
  const [booked, setBooked] = useState<{ key: string; units: number[] }>({ key: "", units: [] });
  const [refresh, setRefresh] = useState(0); // bumped after a booking attempt
  const taken = booked.key === slotKey ? booked.units : [];

  useEffect(() => {
    if (!slotKey) return;
    let stale = false;
    fetch(`/api/coworkspace?spaceId=${slotKey}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (stale || !data) return;
        setBooked({ key: slotKey, units: data.reservations.map((r: { unitNumber: number }) => r.unitNumber) });
      })
      .catch(() => {}); // the server still refuses a double booking
    return () => {
      stale = true;
    };
  }, [slotKey, refresh]);

  const handleConfirmBooking = async () => {
    if (!selectedHub || !selectedSpace || !selectedUnit || !formData.time) {
      notify("Please choose space, unit, date and time before confirming.", "error");
      return;
    }

    if (taken.includes(selectedUnit)) {
      notify(`${selectedSpace.unitLabel} ${selectedUnit} is already booked for this time.`, "error");
      return;
    }

    if (isPrivateRoom(selectedSpace) && user.role !== "student") {
      notify("Private rooms are only available for student users.", "error");
      return;
    }

    const reservationData = {
      hub: hubs[selectedHub].name,
      spaceId: selectedSpace.id,
      unitNumber: selectedUnit,
      date: formData.date,
      time: formData.time,
    };

    try {
      const response = await fetch("/api/coworkspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reservationData),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to create reservation");
      }

      onAddReservation();
      notify(`Reservation confirmed: ${selectedSpace.name} (${selectedSpace.location}), ${selectedSpace.unitLabel} ${selectedUnit}.`, "success");

      setSelectedUnit(null);
      setSelectedSpaceId(null);
      setFormData({
        date: todayKey(),
        time: "",
      });
    } catch (error) {
      console.error(error);
      notify(error instanceof Error ? error.message : "Could not save reservation. Please try again.", "error");
    } finally {
      setRefresh((n) => n + 1);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 pb-20">
      <div className="mb-6 flex gap-3" role="tablist" aria-label="Co-working location">
        {(Object.keys(hubs) as HubId[]).map((hubId) => (
          <button
            key={hubId}
            role="tab"
            aria-selected={selectedHub === hubId}
            onClick={() => {
              setSelectedHub(hubId);
              setSelectedSpaceId(null);
              setSelectedUnit(null);
            }}
            className={`px-8 py-3 rounded-2xl text-sm font-black transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 ${
              selectedHub === hubId
                ? "bg-[#0070f3] text-white shadow-lg"
                : "bg-blue-50 border border-blue-100 text-[#0070f3] hover:bg-blue-100"
            }`}
          >
            {hubs[hubId].name}
          </button>
        ))}
      </div>

      <div className="bg-white p-8 rounded-[2.5rem] border border-gray-100 shadow-sm mb-10">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-8">
          <div>
            <h2 className="text-3xl font-black text-gray-900 tracking-tight">
              {hubs[selectedHub].name} Co-Working Spaces
            </h2>
          </div>

          <div className="flex flex-wrap items-end gap-6">
            <div className="space-y-1">
              <label className="text-[10px] font-black text-gray-400 uppercase flex items-center gap-1">
                <Calendar size={12} /> Date
              </label>
              <DatePicker
                value={formData.date}
                onChange={(date) => setFormData({ ...formData, date })}
                className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-2 font-bold text-sm w-40 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black text-gray-400 uppercase flex items-center gap-1">
                <Clock size={12} /> Booking Time
              </label>
              <select
                value={formData.time}
                onChange={(event) => setFormData({ ...formData, time: event.target.value })}
                className="bg-blue-50 border border-blue-100 text-[#0070f3] rounded-xl px-4 py-2 font-black text-sm outline-none"
              >
                <option value="">Select Time</option>
                {Array.from({ length: 14 }, (_, index) => index + 6).map((hour) => (
                  <option key={hour} value={`${hour.toString().padStart(2, "0")}:00`}>
                    {hour.toString().padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={handleConfirmBooking}
              disabled={isPrivateRoom(selectedSpace) && user.role !== "student"}
              className={`px-8 py-3 rounded-2xl font-black shadow-lg transition-all flex items-center gap-2 active:scale-95 ${
                selectedSpace && selectedUnit && formData.time && !(isPrivateRoom(selectedSpace) && user.role !== "student")
                  ? "bg-[#0070f3] text-white shadow-blue-100 hover:bg-blue-700"
                  : "bg-gray-100 text-gray-400 cursor-not-allowed"
              }`}
            >
              <CheckCircle2 size={18} /> Confirm Booking
            </button>
            {isPrivateRoom(selectedSpace) && user.role !== "student" && (
              <p className="text-xs font-bold text-gray-500">
                Private rooms are only available for student users.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-8 mb-10">
        {spacesInHub.map((space) => {
          const isSelected = selectedSpaceId === space.id;
          const isRestricted = isPrivateRoom(space) && user.role !== "student";

          return (
            <button
              key={space.id}
              disabled={isRestricted}
              onClick={() => {
                setSelectedSpaceId(space.id);
                setSelectedUnit(null);
              }}
              className={`rounded-4xl p-7 border text-left transition-all ${
                isRestricted
                  ? "bg-gray-50 border-gray-200 cursor-not-allowed opacity-70"
                  : isSelected
                  ? "bg-blue-50 border-blue-200 shadow-md"
                  : "bg-white border-gray-100 hover:shadow-lg"
              }`}
            >
              <div className="flex items-center gap-4 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-white border border-gray-100 flex items-center justify-center text-[#0070f3]">
                  <SpaceIcon type={space.icon} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900">{space.name}</h3>
                  <p className="text-sm text-gray-500 font-bold">{space.location}</p>
                </div>
              </div>
              <p className="text-xs font-black uppercase text-blue-600 bg-blue-100 inline-flex px-3 py-1 rounded-full">
                {space.totalUnits} {space.unitLabel}{space.totalUnits > 1 ? "s" : ""} Available
              </p>
              {isRestricted && (
                <p className="mt-3 text-xs font-bold text-gray-500">
                  Private rooms are only available for student users.
                </p>
              )}
            </button>
          );
        })}
      </div>

      {selectedSpace && (
        <div className="bg-white border border-gray-100 rounded-[2.5rem] p-8 shadow-sm">
          <h3 className="text-2xl font-black text-gray-900 mb-2">Select {selectedSpace.unitLabel}</h3>
          <p className="text-sm font-bold text-gray-500 mb-6">
            {selectedSpace.name} • {selectedSpace.location}
          </p>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {Array.from({ length: selectedSpace.totalUnits }, (_, index) => index + 1).map((unitNo) => (
              <button
                key={unitNo}
                onClick={() => setSelectedUnit(unitNo)}
                disabled={taken.includes(unitNo)}
                className={`px-4 py-4 rounded-2xl border font-black text-sm transition-all disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                  selectedUnit === unitNo
                    ? "bg-[#0070f3] border-[#0070f3] text-white shadow-lg"
                    : "bg-gray-50 border-gray-100 text-gray-600 hover:border-blue-300"
                }`}
              >
                {selectedSpace.unitLabel} {unitNo}
              </button>
            ))}
          </div>

          <div className="mt-6 p-4 bg-gray-50 rounded-2xl border border-gray-100 text-sm font-bold text-gray-600">
            {selectedUnit
              ? `Selected: ${selectedSpace.unitLabel} ${selectedUnit}`
              : `Choose one ${selectedSpace.unitLabel.toLowerCase()} to continue.`}
          </div>
        </div>
      )}
    </div>
  );
}
