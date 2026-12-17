import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import Reservation from "@/models/Reservation";
import Invitation from "@/models/Invitation";
import { createSessionToken } from "@/lib/auth";
import { cancelIfTooManyNo } from "@/lib/invitations";
import { DELETE, GET, POST } from "@/app/api/reservation/route";
import { GET as coworkingGet, POST as coworkingPost } from "@/app/api/coworkspace/route";
import { POST as register } from "@/app/api/register/route";
import { GET as verifyEmail } from "@/app/api/verify-email/route";
import { GET as me } from "@/app/api/auth/me/route";

const URL_BASE = "http://test.local";
type Account = { _id: mongoose.Types.ObjectId; email: string; cookie: string };
let people: Account[];

async function account(n: number): Promise<Account> {
  const user = await User.create({ name: `P${n}`, email: `p${n}@kmitl.ac.th`, role: "student" });
  return { _id: user._id, email: user.email, cookie: `session=${createSessionToken(user)}` };
}

const req = (path: string, who?: { cookie: string }, method = "GET", body?: unknown) =>
  new Request(URL_BASE + path, {
    method,
    headers: who ? { cookie: who.cookie } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const book = (host: Account, invitees: string[], extra = {}) =>
  POST(req("/api/reservation", host, "POST", { sport: "Badminton", date: "2999-01-05", timeSlot: "09:00", invitees, ...extra }));

const emails = (from: number, to: number) => people.slice(from, to).map((p) => p.email);

beforeAll(async () => {
  await connectDB();
  if (mongoose.connection.name !== "kmitl-frs-test") throw new Error("Refusing to run outside the test database");
  await mongoose.connection.dropDatabase();
  await Promise.all([Reservation.init(), Invitation.init(), User.init()]);
});
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Reservation.deleteMany({}), Invitation.deleteMany({})]);
  people = await Promise.all([1, 2, 3, 4, 5].map(account));
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe("sports booking", () => {
  it("needs a login and enough real players", async () => {
    expect((await GET(req("/api/reservation"))).status).toBe(401);
    expect((await book(people[0], emails(1, 2))).status).toBe(400);
    expect(await Reservation.countDocuments()).toBe(0);
  });

  it("creates the booking with its invitations and refuses the same slot", async () => {
    expect((await book(people[0], emails(1, 4))).status).toBe(201);
    expect(await Invitation.countDocuments()).toBe(3);
    expect((await book(people[4], emails(1, 4))).status).toBe(409);
  });

  it("refuses a past date", async () => {
    expect((await book(people[0], emails(1, 4), { date: "2000-01-01" })).status).toBe(400);
  });

  it("lets only the host cancel, with a reason", async () => {
    const id = (await (await book(people[0], emails(1, 4))).json())._id;
    const cancel = (who: Account, reason: string) => DELETE(req(`/api/reservation?id=${id}`, who, "DELETE", { reason }));
    expect((await cancel(people[1], "Not mine")).status).toBe(403);
    expect((await cancel(people[0], "")).status).toBe(400);
    expect((await cancel(people[0], "Rain today")).status).toBe(200);
  });

  it("cancels only when more than half said no", async () => {
    const id = (await (await book(people[0], emails(1, 5))).json())._id;
    const decline = (n: number) => Invitation.updateOne({ reservation: id, receiver: people[n]._id }, { status: "declined" });
    await decline(1);
    await decline(2);
    expect(await cancelIfTooManyNo(id)).toBe(false); // exactly half
    await decline(3);
    expect(await cancelIfTooManyNo(id)).toBe(true);
    expect(await Invitation.countDocuments({ status: "pending" })).toBe(0);
  });

  it("shows an accepted invitation to the invitee", async () => {
    await book(people[0], emails(1, 4));
    await Invitation.updateOne({ receiver: people[1]._id }, { status: "accepted" });
    const data = await (await GET(req("/api/reservation", people[1]))).json();
    expect(data.received).toMatchObject([{ status: "accepted", reservationStatus: "active", sport: "Badminton" }]);
  });
});

describe("co-working", () => {
  it("tells which units are taken without saying who took them", async () => {
    const booking = { hub: "HM", spaceId: "hm-private-room", unitNumber: 1, date: "2999-01-05", time: "10:00" };
    expect((await coworkingPost(req("/api/coworkspace", people[0], "POST", booking))).status).toBe(201);
    const res = await coworkingGet(req("/api/coworkspace?spaceId=hm-private-room&date=2999-01-05&time=10:00", people[1]));
    const { reservations } = await res.json();
    expect(reservations).toHaveLength(1);
    expect(reservations[0]).toMatchObject({ unitNumber: 1, hub: "HM" });
    expect(reservations[0]).not.toHaveProperty("hostName");
    expect(reservations[0]).not.toHaveProperty("hostEmail");
  });
});

describe("accounts", () => {
  it("gives student rights only after the emailed link is opened, once", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await register(req("/api/register", undefined, "POST", { name: "New", email: "new@kmitl.ac.th", password: "secret1", confirmPassword: "secret1" }));
    expect(res.status).toBe(201);
    expect((await User.findOne({ email: "new@kmitl.ac.th" }))?.role).toBe("user");
    const link = String(log.mock.calls.flat().join(" ")).match(/http\S+verify-email\S+/)![0];
    log.mockRestore();
    expect((await verifyEmail(new Request(link))).status).toBe(307);
    expect((await User.findOne({ email: "new@kmitl.ac.th" }))?.role).toBe("student");
    expect((await verifyEmail(new Request(link))).status).toBe(400);
  });

  it("ends older logins after a password reset", async () => {
    expect((await me(req("/api/auth/me", people[0]))).status).toBe(200);
    await User.updateOne({ _id: people[0]._id }, { passwordChangedAt: new Date(Date.now() + 5000) });
    expect((await me(req("/api/auth/me", people[0]))).status).toBe(401);
  });
});
