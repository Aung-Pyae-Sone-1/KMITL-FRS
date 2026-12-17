import { describe, expect, it } from "vitest";
import { isBanActive } from "@/lib/ban";
import { currentBookings, hasEnded, parseSlot } from "@/lib/booking-date";
import { passwordProblem } from "@/lib/password-rules";
import { getRoleFromEmail, resolveRole } from "@/lib/user-role";

const hour = 60 * 60 * 1000;

describe("bans", () => {
  it("lasts until its end date, or for good without one", () => {
    expect(isBanActive({ banned: true })).toBe(true);
    expect(isBanActive({ banned: true, bannedUntil: new Date(Date.now() + hour) })).toBe(true);
    expect(isBanActive({ banned: true, bannedUntil: new Date(Date.now() - hour) })).toBe(false);
    expect(isBanActive({ banned: false })).toBe(false);
  });
});

describe("booking dates", () => {
  it("accepts a future slot and writes it one way", () => {
    expect(parseSlot("2999-01-05", "9:00")).toEqual({ date: "2999-01-05", time: "09:00", both: ["9:00", "09:00"] });
  });
  it.each([
    ["2999-02-30", "09:00"],
    ["tomorrow", "09:00"],
    ["2999-01-05", "05:00"],
    ["2999-01-05", "20:00"],
    ["2999-01-05", "09:30"],
    ["2000-01-05", "09:00"],
  ])("refuses %s %s", (date, time) => {
    expect(parseSlot(date, time)).toHaveProperty("error");
  });
  it("knows what is over", () => {
    expect(hasEnded("2000-01-01", "19:00")).toBe(true);
    expect(hasEnded("2999-01-01", "06:00")).toBe(false);
    expect(currentBookings().date).toEqual({ $gte: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }) });
  });
});

describe("roles and passwords", () => {
  it("follows the email, keeps admin, and waits for proof of a student address", () => {
    expect(getRoleFromEmail("a@kmitl.ac.th")).toBe("student");
    expect(getRoleFromEmail("a@kmitl.ac.th.example.com")).toBe("user");
    expect(resolveRole("admin", "a@example.com")).toBe("admin");
    expect(resolveRole("user", "a@kmitl.ac.th", true)).toBe("user");
    expect(resolveRole("user", "a@kmitl.ac.th")).toBe("student");
  });
  it("limits password length to what bcrypt reads", () => {
    expect(passwordProblem("12345")).not.toBe("");
    expect(passwordProblem("123456")).toBe("");
    expect(passwordProblem("a".repeat(72))).toBe("");
    expect(passwordProblem("a".repeat(73))).not.toBe("");
  });
});
