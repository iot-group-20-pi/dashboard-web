"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNotifications } from "@/components/notifications";
import RoiEditor from "@/components/roi-editor";
import { ConnectionBadge, DeviceSelect, Select, formatDate } from "@/components/ui";
import { listDevices, mergePoints, parseStatusMessage, type StatusPoint } from "@/lib/telemetry";
import type { Command } from "@/lib/topics";
import { sendCommand, sendRoi, sendTrain, useLive } from "@/lib/use-live";

type Range = "all" | "today" | "week" | "month";

const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: "all", label: "All Time" },
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
];

type Fetched = {
  range: Range;
  rangeStart: string | null;
  points: StatusPoint[];
  previous: StatusPoint[];
  truncated: boolean;
};

/** A change of gate or buzzer state. */
type StatusEvent = { kind: "gate" | "buzzer"; on: boolean; time: string };

/** Keep at most this many MQTT messages in memory. */
const MAX_LIVE_POINTS = 2000;

/* ---------- Helpers ---------- */

function formatDuration(ms: number) {
  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days) return `${days}d ${hours}h ${minutes}m`;
  return `${hours}h ${minutes}m`;
}

function getRangeStart(range: Range): Date | null {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (range === "today") return d;
  if (range === "week") {
    const daysSinceMonday = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - daysSinceMonday);
    return d;
  }
  if (range === "month") {
    d.setDate(1);
    return d;
  }
  return null;
}

/** Gate/buzzer state changes, oldest first. Rows that repeat the current state are skipped. */
function deriveEvents(previous: StatusPoint | null, points: StatusPoint[]): StatusEvent[] {
  const events: StatusEvent[] = [];
  let gate = previous?.gate_open ?? null;
  let buzzer = previous?.buzzer_on ?? null;
  for (const p of points) {
    if (p.gate_open !== null && p.gate_open !== gate) {
      events.push({ kind: "gate", on: p.gate_open, time: p.time });
      gate = p.gate_open;
    }
    if (p.buzzer_on !== null && p.buzzer_on !== buzzer) {
      events.push({ kind: "buzzer", on: p.buzzer_on, time: p.time });
      buzzer = p.buzzer_on;
    }
  }
  return events;
}

/** Total time the gate was open within the range, up to `now`. `events` oldest first. */
function totalOpenMs(events: StatusEvent[], initial: boolean | null, rangeStart: string | null, now: number) {
  let open = initial;
  let since = rangeStart ? new Date(rangeStart).getTime() : null;
  let total = 0;
  for (const e of events) {
    if (e.kind !== "gate") continue;
    const t = new Date(e.time).getTime();
    if (open && since !== null) total += t - since;
    open = e.on;
    since = t;
  }
  if (open && since !== null) total += Math.max(0, now - since);
  return total;
}

/* ---------- Icons ---------- */

function LockOpenIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M7 10V7a5 5 0 0 1 9.6-1.95 1 1 0 1 1-1.84.78A3 3 0 0 0 9 7v3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Zm5 4a1.5 1.5 0 0 0-1 2.62V18a1 1 0 1 0 2 0v-1.38A1.5 1.5 0 0 0 12 14Z" />
    </svg>
  );
}

function LockClosedIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M7 10V7a5 5 0 0 1 10 0v3a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Zm2 0h6V7a3 3 0 0 0-6 0v3Zm3 4a1.5 1.5 0 0 0-1 2.62V18a1 1 0 1 0 2 0v-1.38A1.5 1.5 0 0 0 12 14Z" />
    </svg>
  );
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M8 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h1a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h1V3a1 1 0 0 1 1-1Zm11 8H5v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9ZM7 12h2v2H7v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Zm-8 4h2v2H7v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Z" />
    </svg>
  );
}

function HistoryIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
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

function BellOffIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M8.7 3A6 6 0 0 1 18 8c0 2.9.5 5 1.1 6.5" />
      <path d="M17 17H3s3-2 3-9c0-.7.1-1.4.4-2" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      <path d="m2 2 20 20" />
    </svg>
  );
}

function TrainIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="5" y="3" width="14" height="14" rx="3" />
      <path d="M5 11h14" />
      <path d="M9 21l-2-4" />
      <path d="M15 21l2-4" />
      <circle cx="9" cy="14" r="0.5" fill="currentColor" />
      <circle cx="15" cy="14" r="0.5" fill="currentColor" />
    </svg>
  );
}

/* ---------- Components ---------- */

function StatCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  tone: "blue" | "green" | "gray";
}) {
  const styles = {
    blue: { card: "bg-blue-50 border-blue-100", icon: "text-blue-600", label: "text-blue-600", value: "text-slate-900 text-3xl font-semibold" },
    green: { card: "bg-green-50 border-green-100", icon: "text-green-600", label: "text-green-700", value: "text-slate-800 text-xl" },
    gray: { card: "bg-slate-100 border-slate-200", icon: "text-slate-500", label: "text-slate-500", value: "text-slate-800 text-xl" },
  }[tone];

  return (
    <div className={`flex items-center gap-6 rounded-2xl border px-8 py-7 ${styles.card}`}>
      <div className={`shrink-0 ${styles.icon}`}>{icon}</div>
      <div className="min-w-0">
        <p className={`text-base ${styles.label}`}>{label}</p>
        <p className={`mt-1 ${styles.value}`}>{value}</p>
      </div>
    </div>
  );
}

const EVENT_VIEW = {
  "gate-true": { badge: "bg-green-100 text-green-700", dot: "bg-green-600", label: "Gate Opened", text: "Gate marked as OPEN" },
  "gate-false": { badge: "bg-red-100 text-red-500", dot: "bg-red-500", label: "Gate Closed", text: "Gate marked as CLOSED" },
  "buzzer-true": { badge: "bg-amber-100 text-amber-700", dot: "bg-amber-500", label: "Buzzer On", text: "Buzzer turned ON" },
  "buzzer-false": { badge: "bg-slate-200 text-slate-600", dot: "bg-slate-500", label: "Buzzer Off", text: "Buzzer turned OFF" },
} as const;

/* ---------- Dashboard ---------- */

export default function Dashboard() {
  const [range, setRange] = useState<Range>("all");
  const [fetched, setFetched] = useState<Fetched | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [live, setLive] = useState<StatusPoint[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  // Set on the client only (after data loads / on each tick) so prerendering stays deterministic.
  const [now, setNow] = useState(0);

  // 1. Load history from InfluxDB whenever the range changes.
  useEffect(() => {
    const controller = new AbortController();
    const start = getRangeStart(range);
    const url = start ? `/api/status?start=${encodeURIComponent(start.toISOString())}` : "/api/status";

    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
        setFetched({
          range,
          rangeStart: start?.toISOString() ?? null,
          points: body.points,
          previous: body.previous,
          truncated: body.truncated,
        });
        setFetchError(null);
        setNow(Date.now());
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setFetchError(err.message);
      });

    return () => controller.abort();
  }, [range]);

  // Tick so "Total Open Duration" keeps counting while the gate is open.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // 2. Live updates from MQTT. Messages that arrive while InfluxDB is still loading
  //    are kept too and merged with the fetched rows below.
  const handleMessage = useCallback((payload: string) => {
    const point = parseStatusMessage(payload);
    if (!point) return;
    setLive((prev) => [...prev.slice(-(MAX_LIVE_POINTS - 1)), point]);
    setNow(Date.now());
  }, []);

  const { connection, error: mqttError } = useLive("status", handleMessage);
  const [commandNote, setCommandNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const run = async (label: string, action: () => Promise<string | null>) => {
    setSending(true);
    const err = await action();
    setSending(false);
    setCommandNote(err ? `Cannot send: ${err}` : `${label} sent`);
    setTimeout(() => setCommandNote(null), 3000);
  };
  const onCommand = (command: Command) => run(`"${command}" command`, () => sendCommand(command));
  const onTrain = () => run("Train signal", sendTrain);

  const { notifications } = useNotifications();

  // 3. Fetched + live = one continuous timeline.
  const rangeStart = fetched?.rangeStart ?? null;
  const points = useMemo(() => {
    const liveInRange = rangeStart ? live.filter((p) => p.time >= rangeStart) : live;
    return mergePoints(fetched?.points ?? [], liveInRange);
  }, [fetched, live, rangeStart]);
  const previousAll = useMemo(() => fetched?.previous ?? [], [fetched]);

  const devices = useMemo(() => listDevices(points, previousAll), [points, previousAll]);
  const device = selectedDevice !== null && devices.includes(selectedDevice) ? selectedDevice : (devices[0] ?? "");

  const view = useMemo(() => {
    const devPoints = points.filter((p) => p.device === device);
    const previous = previousAll.find((p) => p.device === device) ?? null;
    const events = deriveEvents(previous, devPoints);
    const lastOf = <K extends "gate_open" | "buzzer_on" | "gate_closing" | "roi">(key: K): StatusPoint[K] | null => {
      for (let i = devPoints.length - 1; i >= 0; i--) if (devPoints[i][key] !== null) return devPoints[i][key];
      return previous?.[key] ?? null;
    };
    const lastEvent = (kind: StatusEvent["kind"], on?: boolean) =>
      events.findLast((e) => e.kind === kind && (on === undefined || e.on === on));
    return {
      events: [...events].reverse(), // newest first
      gateOpen: lastOf("gate_open"),
      buzzerOn: lastOf("buzzer_on"),
      // Only sent over MQTT (not in InfluxDB), so these appear with the first live status.
      gateClosing: lastOf("gate_closing"),
      roi: lastOf("roi"),
      gateSince: lastEvent("gate")?.time ?? null,
      lastUpdate: devPoints.at(-1)?.time ?? previous?.time ?? null,
      totalOpen: formatDuration(totalOpenMs(events, previous?.gate_open ?? null, rangeStart, now)),
      lastOpened: formatDate(lastEvent("gate", true)?.time),
      lastClosed: formatDate(lastEvent("gate", false)?.time),
    };
  }, [points, previousAll, device, rangeStart, now]);

  const loading = !fetched || fetched.range !== range;
  const hasData = !loading || live.length > 0;
  const { gateOpen, buzzerOn, gateClosing } = view;
  const backdropUrl = notifications.find((n) => n.imageUrl && (!device || n.device === device))?.imageUrl ?? null;
  const canSend = connection === "connected" && !sending;

  return (
    <div className="flex flex-1 justify-center px-4 py-6 font-sans text-slate-900 sm:px-8">
      <main className="flex w-full max-w-6xl flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <ConnectionBadge state={connection} error={mqttError} />
          <DeviceSelect devices={devices} value={device} onChange={setSelectedDevice} />
        </div>

        {/* Current status */}
        <section className="flex flex-col gap-8 rounded-3xl border border-slate-200 bg-slate-50 p-8 shadow-sm lg:flex-row lg:items-center">
          <div className="flex items-center gap-10">
            <div className={`rounded-full p-5 ${gateOpen === null ? "bg-slate-200" : gateOpen ? "bg-green-100" : "bg-red-100"}`}>
              <div
                className={`flex h-36 w-36 items-center justify-center rounded-full text-white ${
                  gateOpen === null ? "bg-slate-400" : gateOpen ? "bg-green-600" : "bg-red-500"
                }`}
              >
                {gateOpen ? <LockOpenIcon className="h-16 w-16" /> : <LockClosedIcon className="h-16 w-16" />}
              </div>
            </div>
            <div>
              <p className="text-2xl text-slate-500">Gate Status</p>
              <p
                className={`text-6xl font-extrabold tracking-tight ${
                  gateOpen === null ? "text-slate-400" : gateOpen ? "text-green-700" : "text-red-500"
                }`}
              >
                {!hasData ? "…" : gateOpen === null ? "UNKNOWN" : gateOpen ? "OPEN" : "CLOSED"}
              </p>
              <p className="mt-2 flex items-center gap-2 text-slate-500">
                <ClockIcon className="h-5 w-5" />
                {gateOpen === null ? "Since" : gateOpen ? "Opened at" : "Closed at"}: {formatDate(view.gateSince)}
              </p>
              <p
                className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${
                  buzzerOn ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-600"
                }`}
              >
                {buzzerOn ? <BellIcon className="h-4 w-4" /> : <BellOffIcon className="h-4 w-4" />}
                Buzzer {buzzerOn === null ? "unknown" : buzzerOn ? "ON" : "OFF"}
              </p>
              {gateClosing && (
                <p className="ml-2 mt-3 inline-flex items-center gap-2 rounded-full bg-red-100 px-3 py-1 text-sm font-medium text-red-800">
                  <TrainIcon className="h-4 w-4" />
                  Train cycle running
                </p>
              )}
              <p className="mt-2 text-sm text-slate-400">Last update: {formatDate(view.lastUpdate)}</p>
            </div>
          </div>

          <div className="hidden h-44 w-px bg-slate-300 lg:block" />

          <div className="flex flex-1 flex-col gap-3">
            <div className="flex flex-col gap-6 sm:flex-row">
              <button
                type="button"
                onClick={() => onCommand("gate_open")}
                disabled={!canSend}
                className="flex h-32 flex-1 items-center justify-center gap-4 rounded-2xl bg-linear-to-b from-blue-500 to-blue-600 text-3xl font-medium text-white shadow-md transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100"
              >
                <LockOpenIcon className="h-12 w-12" />
                Open
              </button>
              <button
                type="button"
                onClick={() => onCommand("gate_close")}
                disabled={!canSend}
                className="flex h-32 flex-1 items-center justify-center gap-4 rounded-2xl bg-red-500 text-3xl font-medium text-white shadow-md transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100"
              >
                <LockClosedIcon className="h-12 w-12" />
                Close
              </button>
            </div>
            <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-3">
              <span className="flex items-center gap-2 text-lg text-slate-600">
                <BellIcon className="h-6 w-6" />
                Buzzer
              </span>
              <div className="ml-auto flex gap-3">
                <button
                  type="button"
                  onClick={() => onCommand("buzzer_on")}
                  disabled={!canSend}
                  className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-lg font-medium text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100"
                >
                  <BellIcon className="h-5 w-5" />
                  On
                </button>
                <button
                  type="button"
                  onClick={() => onCommand("buzzer_off")}
                  disabled={!canSend}
                  className="flex items-center gap-2 rounded-xl bg-slate-600 px-5 py-2.5 text-lg font-medium text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100"
                >
                  <BellOffIcon className="h-5 w-5" />
                  Off
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-3">
              <span className="flex items-center gap-2 text-lg text-slate-600">
                <TrainIcon className="h-6 w-6" />
                Train
              </span>
              <span className="text-sm text-slate-500">
                {gateClosing
                  ? "Cycle running. Manual Open/Close cancels it."
                  : "Closes the gate once the barricade area is clear, re-opens 10 s later."}
              </span>
              <button
                type="button"
                onClick={onTrain}
                disabled={!canSend}
                className="ml-auto flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-lg font-medium text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100"
              >
                <TrainIcon className="h-5 w-5" />
                {gateClosing ? "Train again" : "Train coming"}
              </button>
            </div>
            <p className="h-5 text-center text-sm text-slate-500" aria-live="polite">
              {commandNote}
            </p>
          </div>
        </section>

        {/* Stats */}
        <section className="grid gap-5 md:grid-cols-3">
          <StatCard tone="blue" icon={<ClockIcon className="h-16 w-16" />} label="Total Open Duration" value={loading ? "—" : view.totalOpen} />
          <StatCard tone="green" icon={<CalendarIcon className="h-16 w-16" />} label="Last Opened" value={view.lastOpened} />
          <StatCard tone="gray" icon={<CalendarIcon className="h-16 w-16" />} label="Last Closed" value={view.lastClosed} />
        </section>

        {/* Barricade area */}
        <section className="rounded-3xl border border-slate-200 bg-slate-50 p-8 shadow-sm">
          <h2 className="mb-1 text-2xl font-semibold text-slate-900">Barricade Area (ROI)</h2>
          <p className="mb-5 text-sm text-slate-500">
            During a train, the gate waits until no object covers this area (30% of its box or more), and an alert with a
            camera image is sent if something is inside.
          </p>
          <RoiEditor current={view.roi} backdropUrl={backdropUrl} canSend={connection === "connected"} onSave={sendRoi} />
        </section>

        {/* Activity history */}
        <section className="rounded-3xl border border-slate-200 bg-slate-50 p-8 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <h2 className="flex items-center gap-5 text-3xl font-semibold text-slate-900">
              <HistoryIcon className="h-12 w-12" />
              Activity History
            </h2>
            <Select label="Filter activity by time range" value={range} onChange={setRange} options={RANGE_OPTIONS} />
          </div>

          {fetched?.truncated && !loading && (
            <p className="pb-2 text-sm text-amber-700">Only the most recent rows are shown. Pick a shorter range to see everything.</p>
          )}

          {fetchError ? (
            <p className="py-6 text-lg text-red-500">Could not load history: {fetchError}</p>
          ) : loading ? (
            <p className="py-6 text-lg text-slate-500">Loading history…</p>
          ) : view.events.length === 0 ? (
            <p className="py-6 text-lg text-slate-500">No activity in this period.</p>
          ) : (
            <ul className="relative">
              {/* timeline line */}
              <span className="absolute bottom-8 left-[0.6rem] top-8 w-px bg-slate-200" aria-hidden="true" />
              {view.events.map((e, i) => {
                const v = EVENT_VIEW[`${e.kind}-${e.on}`];
                return (
                  <li
                    key={`${e.time}-${e.kind}`}
                    className="relative grid grid-cols-[1.25rem_auto_1fr] items-center gap-x-10 py-4 md:grid-cols-[1.25rem_auto_minmax(0,1fr)_minmax(0,1.6fr)]"
                  >
                    <span className={`h-4 w-4 justify-self-center rounded-full ${v.dot}`} />
                    <span className={`inline-flex w-32 justify-center rounded-full px-4 py-1.5 text-base ${v.badge}`}>{v.label}</span>
                    <span className="text-xl text-slate-800">{formatDate(e.time)}</span>
                    <span className="col-start-3 text-xl text-slate-800 md:col-start-auto">{v.text}</span>
                    {i < view.events.length - 1 && (
                      <span className="absolute bottom-0 left-14 right-0 h-px bg-slate-200" aria-hidden="true" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
