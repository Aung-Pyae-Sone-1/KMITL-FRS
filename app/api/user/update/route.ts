import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import { getSessionUser, unauthorized, refuseAdmin } from "@/lib/auth";

// Only these profile fields can be changed by the user. Never add role, email or password here.
const EDITABLE_FIELDS = ["name", "dob", "address", "phoneNumber", "gender"] as const;

export async function PATCH(req: Request) {
  try {
    const session = await getSessionUser(req);
    if (!session) return unauthorized();
    const refused = refuseAdmin(session);
    if (refused) return refused;

    await connectDB();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (body[field] !== undefined) updateData[field] = body[field];
    }
    // The form sends "" for an empty date or gender; the schema cannot store that.
    if (updateData.dob === "") delete updateData.dob;
    if (updateData.gender === "") delete updateData.gender;

    const updatedUser = await User.findByIdAndUpdate(
      session.id,
      { $set: updateData },
      { new: true, runValidators: true }
    )
      .select("-password")
      .lean();

    if (!updatedUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, user: updatedUser });
  } catch (error) {
    console.error("USER_UPDATE_ERROR:", error);
    const name = (error as Error).name;
    if (name === "ValidationError" || name === "CastError") {
      return NextResponse.json({ error: "One of the values is not valid." }, { status: 400 });
    }
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
}
