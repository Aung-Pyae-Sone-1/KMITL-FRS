import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Reservation from "@/models/Reservation";
import User from "@/models/User";
import { getRoleFromEmail } from "@/lib/user-role";
import { parseSlot } from "@/lib/booking-date";
import { getSessionUser, unauthorized, refuseAdmin } from "@/lib/auth";

type HubId = "HM" | "KLLC";

type SpaceConfig = {
  id: string;
  hub: HubId;
  name: string;
  location: string;
  totalUnits: number;
  unitLabel: string;
};

const spaceConfigs: SpaceConfig[] = [
  { id: "hm-private-room", hub: "HM", name: "Private Room", location: "HM", totalUnits: 2, unitLabel: "Room" },
  { id: "hm-605-table", hub: "HM", name: "Open Tables", location: "HM-605", totalUnits: 12, unitLabel: "Table" },
  { id: "hm-7f-table", hub: "HM", name: "Open Tables", location: "HM 7th Floor", totalUnits: 6, unitLabel: "Table" },
  { id: "kllc-meeting-room", hub: "KLLC", name: "Meeting Room", location: "KLLC", totalUnits: 2, unitLabel: "Room" },
  { id: "kllc-karaoke", hub: "KLLC", name: "Karaoke Room", location: "KLLC", totalUnits: 1, unitLabel: "Room" },
  { id: "kllc-game-room", hub: "KLLC", name: "Game Room", location: "KLLC", totalUnits: 1, unitLabel: "Room" },
];

type CreateCoworkingPayload = {
  hostName?: string;
  hostEmail?: string;
  userName?: string;
  hub?: string;
  spaceId?: string;
  unitNumber?: number;
  date?: string;
  time?: string;
};

function parsePayload(body: unknown): CreateCoworkingPayload {
  if (!body || typeof body !== "object") return {};
  return body as CreateCoworkingPayload;
}

export async function createCoworkingReservation(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();
    const body = parsePayload(await req.json().catch(() => null));

    // The host is always the logged-in user, never taken from the request body.
    const hostName = session.name.trim() || (body.hostName || "").trim() || session.email;
    const hostEmail = session.email;
    const hub = String(body.hub || "").trim().toUpperCase();
    const spaceId = String(body.spaceId || "").trim();
    const unitNumber = Number(body.unitNumber);
    const date = String(body.date || "").trim();
    const time = String(body.time || "").trim();

    if (!hostName || !hostEmail || !hub || !spaceId || !Number.isInteger(unitNumber) || !date || !time) {
      return NextResponse.json({ message: "Missing required fields." }, { status: 400 });
    }

    const user = await User.findById(session.id);
    if (!user) {
      return NextResponse.json({ message: "User not found." }, { status: 404 });
    }

    const config = spaceConfigs.find((space) => space.id === spaceId && space.hub === hub);
    if (!config) {
      return NextResponse.json({ message: "Invalid coworking location/space." }, { status: 400 });
    }

    const role = user.role || getRoleFromEmail(user.email || hostEmail);
    if (user.role !== role) {
      user.role = role;
      await user.save();
    }

    if (config.name === "Private Room" && role !== "student") {
      return NextResponse.json(
        { message: "Only students can book private rooms" },
        { status: 403 },
      );
    }

    if (unitNumber < 1 || unitNumber > config.totalUnits) {
      return NextResponse.json({ message: `Unit must be between 1 and ${config.totalUnits}.` }, { status: 400 });
    }

    const slot = parseSlot(date, time);
    if ("error" in slot) {
      return NextResponse.json({ message: slot.error }, { status: 400 });
    }

    const conflict = await Reservation.findOne({
      type: "coworking",
      hub,
      spaceId,
      unitNumber,
      date,
      timeSlot: { $in: slot.both },
      status: { $ne: "cancelled" },
    }).lean();

    if (conflict) {
      return NextResponse.json({ message: `${config.unitLabel} ${unitNumber} is already booked for this slot.` }, { status: 409 });
    }

    const reservation = await Reservation.create({
      type: "coworking",
      sport: "Co-Working",
      hostName,
      hostEmail,
      userName: hostName,
      date,
      timeSlot: slot.time,
      hub,
      facility: `${config.name} (${config.location})`,
      unit: `${config.unitLabel} ${unitNumber}`,
      spaceId,
      unitNumber,
      participants: [],
      minParticipants: 1,
    });

    return NextResponse.json(reservation, { status: 201 });
  } catch (error: any) {
    // The database's unique index caught a simultaneous double booking.
    if (error?.code === 11000) {
      return NextResponse.json({ message: "That unit is already booked for this slot." }, { status: 409 });
    }
    console.error("CREATE_COWORKSPACE_ERROR:", error);
    return NextResponse.json({ message: "Failed to create coworking reservation." }, { status: 500 });
  }
}

export async function getCoworkingReservations(req: Request) {
  try {
    if (!(await getSessionUser(req))) return unauthorized();

    await connectDB();
    const { searchParams } = new URL(req.url);
    const hub = (searchParams.get("hub") || "").toUpperCase();
    const date = searchParams.get("date");
    const time = searchParams.get("time");
    const spaceId = searchParams.get("spaceId");

    const query: Record<string, unknown> = { type: "coworking", status: { $ne: "cancelled" } };

    if (hub) query.hub = hub;
    if (date) query.date = date;
    if (time) query.timeSlot = time;
    if (spaceId) query.spaceId = spaceId;

    // hostEmail is left out: this list is for availability, not for reading other people's emails.
    const reservations = await Reservation.find(query)
      .select("-hostEmail")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({ reservations }, { status: 200 });
  } catch (error) {
    console.error("GET_COWORKSPACE_ERROR:", error);
    return NextResponse.json({ message: "Failed to fetch coworking reservations." }, { status: 500 });
  }
}
