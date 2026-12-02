"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatDate } from "@/components/ui";
import { describeObjects, parseNotificationMessage, type BarricadeNotification } from "@/lib/telemetry";
import { useLive } from "@/lib/use-live";

/**
 * Barricade notifications (MQTT `notification`, web.md): sent by the Pi when an
 * object is inside the ROI during a train cycle. Kept in memory for this browser
 * session only; nothing is stored.
 */

/** Keep at most this many in the bell list. */
const MAX_KEPT = 30;
/** Only pop a toast for notifications captured within this window (skips replays of old ones). */
const TOAST_MAX_AGE_MS = 2 * 60_000;
const TOAST_DURATION_MS = 30_000;

type Ctx = {
  /** Newest first. */
  notifications: BarricadeNotification[];
  unseen: number;
  markSeen: () => void;
  open: (n: BarricadeNotification) => void;
};

const NotificationContext = createContext<Ctx | null>(null);

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used inside <NotificationProvider>");
  return ctx;
}

const keyOf = (n: BarricadeNotification) => `${n.device}\u0000${n.time}`;
const titleOf = (n: BarricadeNotification) => `Object in barricade area: ${describeObjects(n.objects)}`;

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<BarricadeNotification[]>([]);
  const [toasts, setToasts] = useState<BarricadeNotification[]>([]);
  const [unseen, setUnseen] = useState(0);
  const [opened, setOpened] = useState<BarricadeNotification | null>(null);
  const seenKeys = useRef(new Set<string>());

  const handleMessage = useCallback((payload: string) => {
    const n = parseNotificationMessage(payload);
    if (!n) return;
    const key = keyOf(n);
    if (seenKeys.current.has(key)) return; // replayed after a reconnect
    seenKeys.current.add(key);

    setNotifications((prev) => [n, ...prev].sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, MAX_KEPT));
    setUnseen((u) => u + 1);
    if (Date.now() - new Date(n.time).getTime() < TOAST_MAX_AGE_MS) {
      setToasts((prev) => [n, ...prev].slice(0, 3));
    }
  }, []);

  useLive("notification", handleMessage);

  const dismiss = useCallback((n: BarricadeNotification) => setToasts((prev) => prev.filter((t) => t !== n)), []);
  const value = useMemo<Ctx>(
    () => ({ notifications, unseen, markSeen: () => setUnseen(0), open: setOpened }),
    [notifications, unseen],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}

      {/* Toasts */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3" aria-live="assertive">
        {toasts.map((n) => (
          <Toast
            key={keyOf(n)}
            n={n}
            onClose={() => dismiss(n)}
            onOpen={() => {
              dismiss(n);
              setOpened(n);
            }}
          />
        ))}
      </div>

      {opened && <NotificationModal n={opened} onClose={() => setOpened(null)} />}
    </NotificationContext.Provider>
  );
}

function WarningBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
      <span aria-hidden="true">⚠</span> Gemini unavailable: automatic description
    </span>
  );
}

function Toast({ n, onClose, onOpen }: { n: BarricadeNotification; onClose: () => void; onOpen: () => void }) {
  // Keep the latest callback without restarting the timer on every parent render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const id = setTimeout(() => onCloseRef.current(), TOAST_DURATION_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <div role="alert" className="pointer-events-auto overflow-hidden rounded-2xl border border-red-200 bg-white shadow-lg">
      <div className="flex items-start gap-2 border-b border-red-100 bg-red-50 px-4 py-2">
        <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
        <p className="flex-1 text-sm font-semibold text-red-800">{titleOf(n)}</p>
        <button type="button" onClick={onClose} className="-mr-1 rounded px-1 text-lg leading-none text-red-700 hover:bg-red-100" aria-label="Dismiss">
          ×
        </button>
      </div>
      <button type="button" onClick={onOpen} className="flex w-full gap-3 p-3 text-left hover:bg-slate-50">
        {n.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- data: URL from MQTT, not optimisable
          <img src={n.imageUrl} alt="Camera frame with the barricade area and detections" className="aspect-video w-32 shrink-0 rounded-lg object-cover" />
        )}
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-sm text-slate-800">{n.description || "No description."}</span>
          {!n.geminiOk && <WarningBadge />}
          <span className="text-xs text-slate-500">{formatDate(n.time)}</span>
        </span>
      </button>
    </div>
  );
}

function NotificationModal({ n, onClose }: { n: BarricadeNotification; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titleOf(n)}
        className="max-h-full w-full max-w-3xl overflow-auto rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-3">
          <div>
            <p className="text-lg font-semibold text-slate-900">{titleOf(n)}</p>
            <p className="text-sm text-slate-500">
              {formatDate(n.time)}
              {n.device && ` · ${n.device}`}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded px-2 text-2xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Close" autoFocus>
            ×
          </button>
        </div>
        {n.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: URL from MQTT, not optimisable
          <img src={n.imageUrl} alt="Camera frame with the barricade area (red) and detections" className="w-full bg-slate-100" />
        ) : (
          <p className="px-5 py-8 text-center text-slate-500">No image in this notification.</p>
        )}
        <div className="flex flex-col gap-2 px-5 py-4">
          <p className="text-base text-slate-800">{n.description || "No description."}</p>
          {!n.geminiOk && (
            <div>
              <WarningBadge />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BellIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

/** Nav button listing this session's notifications. */
export function NotificationBell() {
  const { notifications, unseen, markSeen, open } = useNotifications();
  const [panelOpen, setPanelOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!panelOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setPanelOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanelOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [panelOpen]);

  return (
    <div ref={wrapRef} className="relative ml-auto">
      <button
        type="button"
        onClick={() => {
          setPanelOpen((o) => !o);
          markSeen();
        }}
        aria-expanded={panelOpen}
        aria-label={`Barricade alerts${unseen ? `, ${unseen} new` : ""}`}
        className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100"
      >
        <BellIcon className="h-6 w-6" />
        {unseen > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-semibold text-white">
            {unseen > 9 ? "9+" : unseen}
          </span>
        )}
      </button>

      {panelOpen && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
          <p className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">Barricade alerts (this session)</p>
          {notifications.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">No alerts yet. They appear when something is in the barricade area during a train.</p>
          ) : (
            <ul className="max-h-96 overflow-auto">
              {notifications.map((n) => (
                <li key={keyOf(n)} className="border-b border-slate-100 last:border-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPanelOpen(false);
                      open(n);
                    }}
                    className="flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50"
                  >
                    {n.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- data: URL from MQTT, not optimisable
                      <img src={n.imageUrl} alt="" className="aspect-video w-20 shrink-0 rounded object-cover" />
                    )}
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium text-slate-900">{describeObjects(n.objects)}</span>
                      <span className="line-clamp-2 text-xs text-slate-600">{n.description}</span>
                      <span className="text-xs text-slate-400">
                        {formatDate(n.time)}
                        {!n.geminiOk && " · ⚠ fallback description"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
