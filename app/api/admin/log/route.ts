export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import AdminAction from "@/models/AdminAction";

// The latest 100 logbook lines, newest first. Read only: nothing can edit or remove a line.
export async function GET(req: Request) {
  try {
    const gate = await requireAdmin(req);
    if (!gate.ok) return gate.response;

    const actions = await AdminAction.find().sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({ actions });
  } catch (error) {
    console.error("ADMIN_LOG_READ_ERROR:", error);
    return NextResponse.json({ message: "Could not load the activity." }, { status: 500 });
  }
}
