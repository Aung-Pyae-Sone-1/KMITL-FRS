"use client";

import { useEffect, useState } from "react";
import { 
  Calendar, Clock, Users, MapPin, Coffee, 
  Dumbbell, Trophy, Trash2, AlertCircle, ChevronLeft, XCircle 
} from "lucide-react";

export function ReservationSummary({ user, reservations, cancelledReservations = [], onBack, onCancelReservation, refreshData }: any) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const reasonOk = reason.trim().length >= 3;

  // Each time the dialog opens or closes, start with an empty box.
  useEffect(() => setReason(""), [cancellingId]);

  const handleCancel = (id: string) => {
    if (!reasonOk) return;
    onCancelReservation(id, reason.trim());
    setCancellingId(null);
  };

  // Esc closes the cancel dialog.
  useEffect(() => {
    if (!cancellingId) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCancellingId(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [cancellingId]);

  const cancellingRes = cancellingId
    ? reservations.find((r: any) => (r._id || r.id) === cancellingId)
    : null;

  // Co-working bookings carry type "coworking" (they also have sport "Co-Working", so test type first).
  const coworkingReservations = reservations.filter((r: any) => r.type === "coworking");
  const sportsReservations = reservations.filter((r: any) => r.type !== "coworking");

  const StatBox = ({ label, count }: { label: string; count: number }) => (
    <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20">
      <p className="text-xs font-bold text-blue-100 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-3xl font-black text-white">{count}</p>
    </div>
  );


  return (
    <div className="aurora-bg min-h-screen pb-20">
      <main className="max-w-5xl mx-auto mt-8 px-4">
        <div className="bg-gradient-to-br from-[#1b120a] to-[#2a1708] rounded-[2.5rem] p-10 mb-10 text-white shadow-2xl shadow-black/50 border border-orange-500/30 relative overflow-hidden">
          <div className="relative z-10">
            <h1 className="text-4xl font-black mb-6 tracking-tight">My Reservations</h1>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatBox label="Total" count={reservations.length} />
              <StatBox label="Sports" count={sportsReservations.length} />
              <StatBox label="Co-Working" count={coworkingReservations.length} />
            </div>
          </div>
        </div>

        {reservations.length === 0 ? (
          <div className="bg-white rounded-[3rem] p-20 text-center border border-gray-100 shadow-sm">
            <div className="w-24 h-24 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Calendar className="w-10 h-10 text-[#0070f3]" />
            </div>
            <h2 className="text-2xl font-black text-gray-900 mb-2">No active bookings</h2>
            <button onClick={onBack} className="mt-4 px-10 py-4 bg-[#0070f3] text-white rounded-2xl font-black shadow-lg">
              Book Now
            </button>
          </div>
        ) : (
          <div className="space-y-12">
            {/* Sports Section */}
            {sportsReservations.length > 0 && (
              <ReservationSection title="Sports Facilities" icon={<Trophy />}>
                {sportsReservations.map((res: any) => (
                  <ReservationCard 
                    key={res._id || res.id} 
                    res={res}
                    title={res.sport} 
                    date={res.date} 
                    time={res.timeSlot || res.time}
                    isCancelling={cancellingId === (res._id || res.id)}
                    onCancelClick={() => setCancellingId(res._id || res.id)}
                    onConfirmCancel={() => handleCancel(res._id || res.id)}
                    onAbortCancel={() => setCancellingId(null)}
                    extra={
                        <>
                        <div className="mt-2 flex gap-4 text-xs font-bold text-gray-400">
                             {res.role === 'host' && (
                               <div className="flex items-center gap-1"><Users size={14}/> {1 + (res.invitationDetails || []).filter((i: any) => i.status === 'accepted').length} confirmed (min {res.minParticipants})</div>
                             )}
                             {res.court && <div className="flex items-center gap-1"><MapPin size={14}/> Court {res.court}</div>}
                        </div>
                        {/* Host Only: Participant status list */}
                        {res.role === 'host' && res.invitationDetails && (
                            <div className="mt-4 flex flex-col gap-2 pt-4 border-t border-gray-50">
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Invited Participants</p>
                                <div className="flex flex-wrap gap-2">
                                  {res.invitationDetails.map((inv: any, i: number) => (
                                      <div key={i} className="px-3 py-1 bg-gray-50 rounded-lg text-[10px] font-bold border border-gray-100 flex items-center gap-2">
                                          <span className="text-gray-600">{inv.email}</span>
                                          <span className={`uppercase text-[9px] ${
                                            inv.status === 'accepted' ? 'text-green-500' : 
                                            inv.status === 'declined' || inv.status === 'expired' ? 'text-red-400' : 'text-orange-400'
                                          }`}>
                                            ● {inv.status === 'pending' ? 'No Response Yet' : inv.status}
                                          </span>
                                      </div>
                                  ))}
                                </div>
                            </div>
                        )}
                        </>
                    }
                  />
                ))}
              </ReservationSection>
            )}

            {/* Co-Working Section */}
            {coworkingReservations.length > 0 && (
              <ReservationSection title="Co-Working Spaces" icon={<Coffee />}>
                {coworkingReservations.map((res: any) => (
                  <ReservationCard 
                    key={res._id || res.id} 
                    res={res}
                    title={res.facility || "Co-Working"} 
                    date={res.date} 
                    time={res.timeSlot || res.time}
                    isCancelling={cancellingId === (res._id || res.id)}
                    onCancelClick={() => setCancellingId(res._id || res.id)}
                    onConfirmCancel={() => handleCancel(res._id || res.id)}
                    onAbortCancel={() => setCancellingId(null)}
                  />
                ))}
              </ReservationSection>
            )}

          </div>
        )}

        {/* CANCELLED / FAILED BOOKINGS: below the active ones */}
        {cancelledReservations.length > 0 && (
          <div className="mt-12">
            <ReservationSection title="Cancelled Reservations" icon={<XCircle />}>
              {cancelledReservations.map((res: any) => (
                <CancelledCard key={res._id || res.id} res={res} />
              ))}
            </ReservationSection>
          </div>
        )}
      </main>

      {/* CANCEL CONFIRMATION: centered dialog */}
      {cancellingId && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setCancellingId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-dialog-title"
            className="w-full max-w-sm rounded-[2rem] border border-gray-100 bg-white p-8 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-500">
              <AlertCircle size={28} />
            </div>
            <h3 id="cancel-dialog-title" className="text-xl font-black text-gray-900">Cancel this booking?</h3>
            {cancellingRes && (
              <p className="mt-2 text-sm font-bold text-gray-500">
                {cancellingRes.sport || cancellingRes.facility || "Booking"} · {cancellingRes.date} · {cancellingRes.timeSlot || cancellingRes.time}
              </p>
            )}
            <p className="mt-2 text-xs font-bold text-gray-400">This cannot be undone.</p>
            <label className="mt-4 block text-left text-xs font-bold text-gray-500">
              Why are you cancelling?
              <textarea
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={300}
                aria-invalid={reason.length > 0 && !reasonOk}
                rows={3}
                placeholder="For example: my class time changed"
                className="mt-1 w-full rounded-xl border border-gray-200 bg-transparent p-3 text-sm font-medium outline-none"
              />
              <span className="mt-1 flex justify-between gap-2 text-[11px] font-medium">
                <span className="text-red-400">{reason.length > 0 && !reasonOk ? "Please write at least 3 characters." : ""}</span>
                <span>{reason.trim().length}/300</span>
              </span>
            </label>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setCancellingId(null)}
                className="flex-1 rounded-2xl border border-gray-200 px-4 py-3 text-sm font-black text-gray-600 hover:bg-white/5"
              >
                Keep booking
              </button>
              <button
                onClick={() => handleCancel(cancellingId)}
                disabled={!reasonOk}
                className="flex-1 rounded-2xl bg-red-500 px-4 py-3 text-sm font-black text-white hover:bg-red-600 disabled:opacity-40"
              >
                Yes, cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CancelledCard({ res }: any) {
    const reasonText =
      res.cancelReason === "declined"
        ? "Failed: too many invitees declined or did not answer in time"
        : res.cancelReason === "host"
        ? "Cancelled by you"
        : res.cancelReason === "admin"
        ? "Removed by admin"
        : "Cancelled";
    const title = res.type === "coworking" ? `${res.hub} · ${res.facility}${res.unit ? ` · ${res.unit}` : ""}` : res.sport;
    const when = res.cancelledAt
      ? new Date(res.cancelledAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      : null;

    return (
        <div className="bg-white rounded-[2rem] p-6 border border-gray-100 opacity-80">
            <div className="flex flex-col md:flex-row justify-between items-start gap-3">
                <div>
                    <span className="inline-block px-3 py-1 rounded-full bg-red-50 text-red-400 text-[10px] font-black uppercase tracking-wider">
                        {res.cancelReason === "declined" ? "Failed" : "Cancelled"}
                    </span>
                    <h3 className="mt-2 text-lg font-black text-gray-900">{title}</h3>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-gray-400">
                        <span className="flex items-center gap-1"><Calendar size={14} /> {res.date}</span>
                        <span className="flex items-center gap-1"><Clock size={14} /> {res.timeSlot || res.time}</span>
                    </div>
                    <p className="mt-2 text-xs font-bold text-gray-500">{reasonText}{when ? ` · ${when}` : ""}</p>
                    {res.cancelReason === "host" && <p className="mt-1 break-words text-xs font-medium text-gray-500">Your reason: {res.cancelNote || "No reason recorded"}</p>}
                </div>
            </div>
            {res.invitationDetails && res.invitationDetails.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 pt-4 border-t border-gray-50">
                    {res.invitationDetails.map((inv: any, i: number) => (
                        <div key={i} className="px-3 py-1 bg-gray-50 rounded-lg text-[10px] font-bold border border-gray-100 flex items-center gap-2">
                            <span className="text-gray-600">{inv.email}</span>
                            <span className={`uppercase text-[9px] ${
                                inv.status === 'accepted' ? 'text-green-500' :
                                inv.status === 'declined' || inv.status === 'expired' ? 'text-red-400' : 'text-orange-400'
                            }`}>
                                ● {inv.status === 'pending' ? 'No Response Yet' : inv.status}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function ReservationSection({ title, icon, children }: any) {
    return (
        <div className="space-y-6">
            <div className="flex items-center gap-3 ml-2">
                <div className="w-10 h-10 bg-[#0070f3] rounded-xl flex items-center justify-center text-white shadow-lg shadow-blue-100">
                    {icon}
                </div>
                <h2 className="text-lg font-black text-gray-900">{title}</h2>
            </div>
            <div className="space-y-4">{children}</div>
        </div>
    );
}

function ReservationCard({ res, title, date, time, extra, isCancelling, onCancelClick, onConfirmCancel, onAbortCancel }: any) {
    const isHost = res.role === 'host';
    const ONE_HOUR = 60 * 60 * 1000;
    const participantCount = Array.isArray(res.participants) ? res.participants.length : res.participants;
    const reservationType = res.type === "coworking" ? "Co-Working" : (res.sport ? "Sports" : "General");
    const details = [
      { label: "Type", value: reservationType },
      { label: "Role", value: isHost ? "Host" : "Invitee" },
      { label: "Status", value: res.status || "active" },
      { label: "Date", value: date || "-" },
      { label: "Time", value: time || "-" },
      { label: "Host", value: res.hostName || "-" },
      ...(res.hub ? [{ label: "Hub", value: res.hub }] : []),
      ...(res.facility ? [{ label: "Facility", value: res.facility }] : []),
      ...(res.unit ? [{ label: "Unit", value: res.unit }] : []),
      ...(participantCount ? [{ label: "Participants", value: String(participantCount) }] : []),
      ...(res.minParticipants ? [{ label: "Min Required", value: String(res.minParticipants) }] : []),
      ...(res.court ? [{ label: "Court", value: String(res.court) }] : []),
    ];

    const isExpiredCancelled =
    res.status === "cancelled" &&
    res.cancelledAt &&
    Date.now() - new Date(res.cancelledAt).getTime() > ONE_HOUR;

    if (isExpiredCancelled) return null;

    return (
        <div className={`bg-white rounded-[2rem] p-6 border transition-all ${isCancelling ? 'border-red-200 ring-2 ring-red-50' : 'border-gray-100 shadow-sm'} ${res.status === 'cancelled' ? 'opacity-40 grayscale pointer-events-none'
  : ''}`}>
            <div className="flex flex-col md:flex-row justify-between items-start gap-4">
                <div className="flex-1 space-y-2.5">
                    <div className="flex items-center gap-3">
                        <h3 className="text-xl font-black text-gray-900">{title}</h3>
                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border ${isHost ? 'bg-green-50 text-green-600 border-green-100' : 'bg-blue-50 text-blue-600 border-blue-100'}`}>
                            {isHost ? (res.status === 'cancelled' ? 'Cancelled' : 'Your Reservation') : `Invite from ${res.senderName}`}
                        </span>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs font-bold text-gray-500">
                        <div className="flex items-center gap-1.5"><Calendar size={16} className="text-[#0070f3]" /> {date}</div>
                        <div className="flex items-center gap-1.5"><Clock size={16} className="text-[#0070f3]" /> {time}</div>
                    </div>
                    <div className="bg-gray-50/70 border border-gray-100 rounded-xl p-3 mt-1">
                        <p className="text-[9px] font-black text-gray-400 uppercase tracking-wider mb-2">Details</p>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                            {details.map((item, idx) => (
                              <div key={`${item.label}-${idx}`} className="bg-white rounded-lg border border-gray-100 px-2.5 py-1.5">
                                  <p className="text-[9px] uppercase tracking-wide text-gray-400 font-black leading-tight">{item.label}</p>
                                  <p className="text-[11px] font-bold text-gray-700 break-words leading-tight mt-0.5">{item.value}</p>
                              </div>
                            ))}
                        </div>
                    </div>
                    {extra}
                </div>

                <div className="w-full md:w-auto">
                    {isHost && (
                        /* HOST INTERFACE: CANCEL BUTTON */
                        <button onClick={onCancelClick} className="w-full md:w-auto flex items-center justify-center gap-2 px-6 py-3 text-red-500 font-bold hover:bg-red-50 rounded-2xl transition-colors">
                                <Trash2 size={18} /> Cancel Booking
                            </button>
                    )}
                </div>
            </div>
        </div>
    );
}
