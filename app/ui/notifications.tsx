"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

export type NotificationType = "success" | "error" | "info";

interface Toast {
  id: number;
  type: NotificationType;
  message: string;
}

type NotifyFn = (message: string, type?: NotificationType) => void;

const NotificationContext = createContext<NotifyFn | null>(null);

// Errors stay a little longer so they can be read.
const DURATION_MS: Record<NotificationType, number> = { success: 4000, info: 4000, error: 6000 };
const MAX_VISIBLE = 4;

const styles: Record<NotificationType, { icon: React.ReactNode; bar: string }> = {
  success: { icon: <CheckCircle2 size={20} />, bar: "text-green-500" },
  error: { icon: <XCircle size={20} />, bar: "text-red-500" },
  info: { icon: <Info size={20} />, bar: "text-[#0070f3]" },
};

// Wrap the app once (see app/layout.tsx). Anything below can call useNotify().
// Messages slide in at the top of the screen and disappear by themselves.
export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback<NotifyFn>((message, type = "info") => {
    const id = nextId.current++;
    setToasts((prev) => [...prev, { id, type, message }].slice(-MAX_VISIBLE));
  }, []);

  const value = useMemo(() => notify, [notify]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <div
        className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex w-[calc(100vw-2rem)] max-w-md flex-col gap-3 pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </NotificationContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), DURATION_MS[toast.type]);
    return () => clearTimeout(timer);
  }, [toast.id, toast.type, onDismiss]);

  const style = styles[toast.type];
  return (
    <div
      role={toast.type === "error" ? "alert" : "status"}
      className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-300"
    >
      <span className={`mt-0.5 shrink-0 ${style.bar}`}>{style.icon}</span>
      <p className="flex-1 min-w-0 text-sm font-bold text-gray-800 break-words">{toast.message}</p>
      <button
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss"
        className="shrink-0 rounded-lg p-1 text-gray-400 hover:text-gray-700 hover:bg-white/10"
      >
        <X size={16} />
      </button>
    </div>
  );
}

// notify("Saved!", "success") | notify("Something failed", "error") | notify("FYI")
export function useNotify(): NotifyFn {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotify must be used inside <NotificationProvider>");
  return ctx;
}
