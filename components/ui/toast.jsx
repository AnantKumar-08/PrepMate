"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

const ToastContext = createContext(null);

const VARIANT = {
  success: {
    icon: Check,
    tone: "border-ok/30 bg-ok/10 text-ok",
  },
  error: {
    icon: CircleAlert,
    tone: "border-bad/35 bg-bad/10 text-bad",
  },
  info: {
    icon: Info,
    tone: "border-accent/30 bg-accent/10 text-accent",
  },
  default: {
    icon: Info,
    tone: "border-line-strong bg-panel-2 text-ink-muted",
  },
};

let toastCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((list) => list.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (variant) =>
      (title, description, options = {}) => {
        const id = `toast-${++toastCounter}`;
        const duration = options.duration ?? 4500;
        setToasts((list) => [...list.slice(-3), { id, title, description, variant }]);
        if (duration > 0) {
          timers.current.set(
            id,
            setTimeout(() => dismiss(id), duration),
          );
        }
        return id;
      },
    [dismiss],
  );

  const toast = useMemo(() => {
    const fn = push("default");
    fn.success = push("success");
    fn.error = push("error");
    fn.info = push("info");
    return fn;
  }, [push]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {toasts.map((item) => {
          const config = VARIANT[item.variant] ?? VARIANT.default;
          const Icon = config.icon;
          return (
            <div
              key={item.id}
              role={item.variant === "error" ? "alert" : "status"}
              className="pointer-events-auto flex w-full max-w-sm animate-toast-in items-start gap-3 rounded-xl border border-line bg-panel/95 p-3.5 shadow-xl shadow-black/40 backdrop-blur"
            >
              <span
                className={cn(
                  "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
                  config.tone,
                )}
                aria-hidden="true"
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-ink-muted">
                    {item.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-1 text-ink-faint transition-colors hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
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
  if (!ctx) throw new Error("useToast must be used inside a ToastProvider.");
  return ctx;
}
