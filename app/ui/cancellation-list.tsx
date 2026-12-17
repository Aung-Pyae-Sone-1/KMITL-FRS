import { bookingName, when, type Cancellation } from "./admin-format";

// The reasons a person typed, newest first.
export function CancellationList({ items }: { items: Cancellation[] }) {
  return (
    <ul className="space-y-2 text-left">
      {items.map((c) => (
        <li key={c._id} className="rounded-xl border border-gray-200 p-3 text-xs">
          <p className="font-black text-gray-900">
            {bookingName(c)} · {c.date} {c.timeSlot}
          </p>
          <p className="mt-1 break-words font-medium text-gray-500">Reason: {c.cancelNote || "No reason recorded"}</p>
          <p className="mt-1 text-[10px] font-medium text-gray-500">Cancelled {when(c.cancelledAt)}</p>
        </li>
      ))}
    </ul>
  );
}
