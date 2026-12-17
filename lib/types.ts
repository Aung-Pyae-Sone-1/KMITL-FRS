// Shapes of what the API sends to the screens. Types only, so the browser may import this file.

export type UserRole = "student" | "user" | "admin";

export type CurrentUser = {
  _id?: string;
  name: string;
  email: string;
  image?: string;
  role: UserRole;
  dob?: string;
  address?: string;
  phoneNumber?: string;
  gender?: string;
};

export type InviteStatus = "pending" | "accepted" | "declined" | "expired";

export type Booking = {
  _id: string;
  id?: string;
  type?: "sports" | "coworking"; // old bookings have none: they are sports
  sport: string;
  hostName: string;
  date: string;
  timeSlot: string;
  status?: string;
  hub?: string;
  facility?: string;
  unit?: string;
  minParticipants?: number;
  cancelReason?: "host" | "declined" | "admin" | null;
  cancelNote?: string;
  cancelledAt?: string;
  invitationDetails?: { email: string; status: InviteStatus }[];
  role?: "host" | "invitee";
  senderName?: string;
};

// An invitation sent to me: the booking's fields, with the invitation's own status.
export type Invite = Omit<Booking, "status"> & {
  invitationId: string;
  expiresAt: string;
  status: InviteStatus;
  reservationStatus: string;
};
