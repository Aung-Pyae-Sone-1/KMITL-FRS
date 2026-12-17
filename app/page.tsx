"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Login } from "./ui/login";
import { SportsCategory } from "./ui/sport";
import { MembershipCategory } from "./ui/coworkspace";
import { ExerciseCategory } from "./ui/exercise"; 
import { ReservationSummary } from "./ui/reservation_summary"; 
import { LogOut, ChevronLeft } from "lucide-react"; 
import { ProfilePage } from "./ui/profile_page";
import { useNotify } from "./ui/notifications";
import { InvitationsPage } from "./ui/invitations-page";
import { AdminPage } from "./ui/admin-page";
import { hasEnded } from "@/lib/booking-date";
import type { Booking, CurrentUser, Invite } from "@/lib/types";

export default function Home() {
  const notify = useNotify();
  const justLoggedIn = useRef(false);
  const loggingOut = useRef(false); // true while the Logout button is working
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [reservations, setReservations] = useState<Booking[]>([]);
  const [cancelledReservations, setCancelledReservations] = useState<Booking[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]); // every invitation sent to me, any status (shown on the Invitations page)
  const [pendingInviteCount, setPendingInviteCount] = useState(0);
  const [showInvites, setShowInvites] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  // --- Logic & Effects (Kept exactly as you had them) ---
  // On page load, ask the server who we are (the login lives in an httpOnly cookie).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.user) {
          setCurrentUser(data.user);
          setIsLoggedIn(true);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Greet the user right after a real login (not when the session is restored on refresh).
  useEffect(() => {
    if (currentUser && justLoggedIn.current) {
      justLoggedIn.current = false;
      notify(`Welcome back, ${currentUser.name.split(" ")[0]}! You are logged in.`, "success");
    }
  }, [currentUser?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchUserReservations = useCallback(async () => {
    if (!currentUser || currentUser.role === "admin") return; // admins have no bookings
    try {
      const res = await fetch("/api/reservation");
      if (res.status === 401) {
        // The server no longer accepts this login (expired or banned): back to the login screen.
        if (!loggingOut.current) notify("You were logged out. Your account may have been banned.", "error");
        setIsLoggedIn(false);
        setCurrentUser(null);
        return;
      }
      if (!res.ok) return; // keep what is on screen; the next refresh tries again
      const data = await res.json();
      // Bookings I host. Invitations I accepted are added to the list further down.
      // My Reservations = what I host, plus upcoming games whose invitation I accepted.
      const received: Invite[] = data.received || [];
      const joined = received
        .filter((i) => i.status === "accepted" && i.reservationStatus !== "cancelled" && !hasEnded(i.date, i.timeSlot))
        .map((i) => ({ ...i, status: "active", role: "invitee" as const }));
      setReservations([...(data.owned || []).map((r: Booking) => ({ ...r, role: "host" })), ...joined]);
      setInvites(received);
      // Invites still waiting for an answer (the server marks overdue ones "expired" on the next sync).
      setPendingInviteCount(
        received.filter((i) => i.status === "pending" && new Date(i.expiresAt).getTime() > Date.now()).length,
      );
      setCancelledReservations((data.cancelled || []).map((r: Booking) => ({ ...r, role: 'host' })));
    } catch (err) { console.error("Sync failed:", err); }
  }, [currentUser, notify]);

  useEffect(() => {
    if (!isLoggedIn) return;
    loggingOut.current = false;
    // Refresh every 15 seconds, but not while the tab is hidden; catch up when it is shown again.
    const refresh = () => {
      if (!document.hidden) fetchUserReservations();
    };
    const first = setTimeout(fetchUserReservations);
    const interval = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [isLoggedIn, fetchUserReservations]);

  // The login reply has only the basics. Load the full profile before showing the app, or saving
  // the profile form would overwrite the address and phone number with empty text.
  const handleLogin = useCallback(async (data: CurrentUser) => {
    const full = await fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
    justLoggedIn.current = true;
    setCurrentUser(full?.user ?? data);
    setIsLoggedIn(true);
  }, []);

  const handleLogout = async () => {
    loggingOut.current = true; // a refresh that fails during logout is expected, not a ban
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setReservations([]);
    setCancelledReservations([]);
    setInvites([]);
    setPendingInviteCount(0);
    setActiveCategory(null);
    setShowSummary(false);
    setShowInvites(false);
    setShowProfile(false);
    setIsLoggedIn(false);
    setCurrentUser(null);
  };

  const handleCancelReservation = async (id: string, reason: string) => {
    try {
      const res = await fetch(`/api/reservation?id=${id}`, {
        method: 'DELETE',
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.message || "Failed to cancel reservation", "error");
        return;
      }
      notify("Booking cancelled.", "success");
      fetchUserReservations();
    } catch (e) { console.error(e); }
  };

  const handleBookCategory = (category: 'exercise' | 'sports' | 'membership') => {
    setActiveCategory(category);
  };

  const handleBookNowFromSummary = () => {
    setShowSummary(false);
  };

  // --- 1. LOGIN GUARD (This is the only early return allowed) ---
  if (checkingSession) return <div className="aurora-bg min-h-screen" />;
  if (!isLoggedIn) return <Login onLogin={handleLogin} />;

  // --- 2a. ADMIN: a management screen only. No bookings, invitations or profile. ---
  if (currentUser?.role === "admin") {
    return (
      <div className="aurora-bg min-h-screen">
        <nav className="glass-panel sticky top-0 z-50 border-b border-gray-100">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 flex justify-between items-center gap-2">
            <h1 className="text-base sm:text-xl font-black text-gray-900 tracking-tight">
              KMITL<span className="text-[#0070f3]"> FRS</span>
            </h1>
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <span className="truncate text-xs font-bold text-gray-700">{currentUser.name}</span>
              <span className="px-3 py-1.5 rounded-lg text-[11px] font-black border bg-orange-50 text-orange-700 border-orange-200">Admin</span>
              <button onClick={handleLogout} className="p-1.5 sm:p-2 text-red-500 hover:bg-red-50 rounded-xl" title="Logout">
                <LogOut size={20} />
              </button>
            </div>
          </div>
        </nav>
        <main className="animate-in fade-in duration-500">
          <AdminPage />
        </main>
      </div>
    );
  }

  // --- 2b. STUDENTS AND USERS ---
  return (
    <div className="aurora-bg min-h-screen">
      {/* GLOBAL NAVBAR */}
      <nav className="glass-panel sticky top-0 z-50 border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 flex justify-between items-center gap-2">
          
          {/* LEFT SECTION: Back Button & Logo */}
          <div className={`flex items-center relative sm:min-w-37.5 shrink-0 ${(activeCategory || showSummary || showProfile || showInvites) ? "min-w-11" : ""}`}>
            {(activeCategory || showSummary || showProfile || showInvites) && (
              <button
                onClick={() => {
                  setActiveCategory(null);
                  setShowSummary(false);
                  setShowProfile(false);
                  setShowInvites(false);
                }}
                aria-label="Back" className="absolute left-0 inline-flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-2.5 sm:px-3 py-1.5 text-sm font-black text-[#0070f3] shadow-sm transition-all hover:bg-blue-100 hover:scale-105 active:scale-95 z-10"
              >
                <ChevronLeft size={16} /> <span className="hidden sm:inline">Back</span>
              </button>
            )}
            
            <h1 className={`whitespace-nowrap text-base sm:text-xl font-black text-gray-900 tracking-tight transition-all duration-300 ${
              (activeCategory || showSummary || showProfile || showInvites) ? 'opacity-0 md:opacity-100 md:ml-24' : 'ml-0'
            }`}>
              KMITL<span className="text-[#0070f3]"> FRS</span>
            </h1>
          </div>

          {/* RIGHT SECTION: Navigation Actions */}
          <div className="flex items-center gap-1 sm:gap-3 min-w-0">
            {/* Invites: plain orange text link to the Invitations page; the number counts invites still waiting */}
            <button
              onClick={() => { setShowInvites(true); setShowSummary(false); setShowProfile(false); setActiveCategory(null); }}
              className={`whitespace-nowrap px-1 py-1 text-[13px] sm:text-sm font-bold text-orange-500 underline-offset-4 transition-colors hover:text-orange-400 hover:underline ${showInvites ? "underline" : ""}`}
            >
              Invites{pendingInviteCount > 0 ? ` (${pendingInviteCount})` : ""}
            </button>

            {/* Reservations: plain orange text link */}
            <button
              onClick={() => { setShowSummary(true); setShowProfile(false); setShowInvites(false); setActiveCategory(null); }}
              className={`whitespace-nowrap px-1 py-1 text-[13px] sm:text-sm font-bold text-orange-500 underline-offset-4 transition-colors hover:text-orange-400 hover:underline ${showSummary ? "underline" : ""}`}
            >
              Reservations ({reservations.length})
            </button>
            
            {/* Profile Button */}
            <button 
              onClick={() => { setShowProfile(true); setShowSummary(false); setShowInvites(false); setActiveCategory(null); }}
              className={`group flex items-center gap-2 p-1 pr-3 rounded-full border transition-all active:scale-95 ${
                showProfile 
                  ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-100' 
                  : 'border-gray-200 bg-white hover:bg-gray-50 hover:border-blue-300'
              }`}
            >
              <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-100 border border-gray-200">
                {/* eslint-disable-next-line @next/next/no-img-element -- the picture can be any address */}
                <img 
                  src={currentUser?.image || "/default_profile.png"} 
                  alt="User" 
                  className="w-full h-full object-cover" 
                />
              </div>
              <span className="text-xs font-bold text-gray-700 hidden sm:inline">
                {currentUser?.name?.split(' ')[0]}
              </span>
            </button>

            <span
              className={`hidden sm:inline-block px-3 py-1.5 rounded-lg text-[11px] font-black border ${
                currentUser?.role === "student"
                  ? "bg-green-50 text-green-700 border-green-200"
                  : "bg-gray-100 text-gray-600 border-gray-200"
              }`}
            >
              {currentUser?.role === "student" ? "Student" : "User"}
            </span>

            {/* Logout Button */}
            <button 
              onClick={handleLogout} 
              className="p-1.5 sm:p-2 text-red-500 hover:bg-red-50 rounded-xl"
              title="Logout"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </nav>

      {/* DYNAMIC CONTENT SWITCHER */}
      <main className="animate-in fade-in duration-500">
        {showProfile ? (
          <div className="py-8">
            <ProfilePage user={currentUser!} reservationCount={reservations.length} onUpdateUser={setCurrentUser} />
          </div>
        ) : showInvites ? (
          <InvitationsPage invites={invites} onChanged={fetchUserReservations} />
        ) : showSummary ? (
          <ReservationSummary reservations={reservations} cancelledReservations={cancelledReservations} onBack={handleBookNowFromSummary} onCancelReservation={handleCancelReservation} />
        ) : activeCategory ? (
          <div className="max-w-6xl mx-auto p-6">
            {activeCategory === 'sports' && <SportsCategory user={currentUser!} onAddReservation={fetchUserReservations} />}
            {activeCategory === 'membership' && <MembershipCategory user={currentUser!} onAddReservation={fetchUserReservations} />}
            {activeCategory === 'exercise' && <ExerciseCategory />}
          </div>
        ) : (
          /* DASHBOARD VIEW (Only shows if none of the above are active) */
          <div className="max-w-6xl mx-auto py-12 px-6">
            <header className="glass-panel mb-12 rounded-[2.5rem] p-10 text-center">
              <h1 className="text-3xl font-bold text-gray-900 mb-2">KMITL FRS</h1>
              <p className="text-gray-500 font-medium">Facility Reservation System</p>
              <p className="text-gray-500 font-medium">King Mongkut&apos;s Institute of Technology Ladkrabang</p>
              <div className="mt-4 inline-block bg-gray-50 px-4 py-1.5 rounded-full border border-gray-100 text-xs text-gray-400">
                Logged in as: <span className="text-blue-600 font-semibold">{currentUser?.email}</span>
              </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
              <CategoryCard title="Exercise" desc="Fitness Center & Swimming Pool" icon="🏋️‍♂️" bgColor="bg-[#0070f3]" onClick={() => handleBookCategory('exercise')} />
              <CategoryCard title="Sports" desc="Football, Volleyball, Badminton" icon="🏆" bgColor="bg-[#22c55e]" onClick={() => handleBookCategory('sports')} />
              <CategoryCard title="Co-Working Space" desc="Tables and meeting rooms at HM and KLLC" icon="👥" bgColor="bg-[#f97316]" onClick={() => handleBookCategory('membership')} />
            </div>

            <div className="glass-panel rounded-[2.5rem] p-12">
               <h2 className="text-center text-lg font-bold text-gray-900 mb-12 uppercase tracking-wide">How It Works</h2>
               <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
                 <Step num="1" color="bg-blue-50 text-blue-500" title="Select Category" desc="Choose a category" />
                 <Step num="2" color="bg-green-50 text-green-500" title="Choose Facility" desc="Select the facility" />
                 <Step num="3" color="bg-purple-50 text-purple-500" title="Fill Details" desc="Enter details" />
                 <Step num="4" color="bg-orange-50 text-orange-500" title="Confirm" desc="Finalize booking" />
               </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

// Subcomponents (CategoryCard, Step) remain the same at the bottom of your file.

// Subcomponents stay the same...
function CategoryCard({
  title, desc, icon, bgColor, onClick,
}: {
  title: string; desc: string; icon: string; bgColor: string; onClick: () => void;
}) {
  return (
    <div onClick={onClick} className="glass-panel p-8 rounded-4xl hover:shadow-xl hover:-translate-y-1 transition-all cursor-pointer border border-gray-50 group">
      <div className={`${bgColor} w-12 h-12 rounded-2xl flex items-center justify-center text-white text-xl mb-6 shadow-lg group-hover:scale-110 transition-transform`}>
        {icon}
      </div>
      <h3 className="text-lg font-bold text-gray-900 mb-2">{title}</h3>
      <p className="text-gray-500 text-xs leading-relaxed">{desc}</p>
    </div>
  );
}

function Step({
  num, color, title, desc,
}: {
  num: string; color: string; title: string; desc: string;
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className={`${color} w-10 h-10 rounded-full flex items-center justify-center font-bold mb-4 shadow-sm`}>
        {num}
      </div>
      <h4 className="font-bold text-gray-900 text-sm mb-1">{title}</h4>
      <p className="text-[11px] text-gray-400 leading-tight px-4 font-medium">{desc}</p>
    </div>
  );
}
