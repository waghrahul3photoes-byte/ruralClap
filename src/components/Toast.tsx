import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

/* ---------- lightweight toast notifications ---------- */

type ToastKind = "success" | "error" | "info";
type ToastItem = { id: number; kind: ToastKind; message: string };

const ToastContext = createContext<{ notify: (message: string, kind?: ToastKind) => void } | null>(null);

const KIND_STYLES: Record<ToastKind, { wrap: string; icon: ReactNode }> = {
  success: {
    wrap: "border-emerald-200 bg-white text-emerald-800",
    icon: <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />,
  },
  error: {
    wrap: "border-rose-200 bg-white text-rose-800",
    icon: <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />,
  },
  info: {
    wrap: "border-brand-200 bg-white text-brand-900",
    icon: <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));

  const notify = (message: string, kind: ToastKind = "error") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, message }]);
    window.setTimeout(() => dismiss(id), 4200);
  };

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((t) => {
          const st = KIND_STYLES[t.kind];
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex animate-pop items-start gap-2.5 rounded-xl border p-3.5 shadow-lift ${st.wrap}`}
            >
              {st.icon}
              <p className="flex-1 text-sm font-semibold leading-snug">{t.message}</p>
              <button
                onClick={() => dismiss(t.id)}
                className="rounded-md p-0.5 text-current opacity-50 transition-opacity hover:opacity-100"
                aria-label="Dismiss"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
