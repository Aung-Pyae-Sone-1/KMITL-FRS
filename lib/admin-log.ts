import AdminAction from "@/models/AdminAction";

// Writes one logbook line. A failure here is only reported in the server terminal: the ban or
// delete has already happened, so telling the admin it failed would be wrong.
export async function logAdminAction(entry: {
  adminEmail: string;
  action: "ban" | "unban" | "delete";
  targetEmail?: string;
  detail?: string;
}) {
  await AdminAction.create(entry).catch((err) => console.error("ADMIN_LOG_ERROR:", err));
}
