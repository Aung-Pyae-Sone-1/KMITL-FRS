// Small helpers shared by the admin tabs.

export type Cancellation = {
  _id: string;
  type?: string;
  sport?: string;
  hub?: string;
  facility?: string;
  unit?: string;
  date: string;
  timeSlot: string;
  cancelledAt?: string;
  cancelNote?: string;
};

export const when = (d?: string) =>
  d ? new Date(d).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";

export const bookingName = (c: Cancellation) =>
  c.type === "coworking" ? [c.hub, c.facility, c.unit].filter(Boolean).join(" · ") : c.sport || "Booking";
