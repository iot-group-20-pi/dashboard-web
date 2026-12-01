"use client";

import type { ConnectionState } from "@/lib/use-live";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function formatDate(iso: string | null | undefined) {
  return iso ? dateFormat.format(new Date(iso)) : "—";
}

export function deviceLabel(device: string) {
  return device || "(no device tag)";
}

export function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function ConnectionBadge({ state, error }: { state: ConnectionState; error: string | null }) {
  const view = {
    connected: { dot: "bg-green-500", text: "Live (MQTT connected)" },
    connecting: { dot: "bg-amber-400 animate-pulse", text: "Connecting to MQTT…" },
    disconnected: { dot: "bg-slate-400", text: "MQTT disconnected" },
    error: { dot: "bg-red-500", text: `MQTT error${error ? `: ${error}` : ""}` },
    "not-configured": { dot: "bg-slate-400", text: "MQTT not configured (see .env)" },
  }[state];

  return (
    <span className="inline-flex items-center gap-2 text-sm text-slate-500" role="status">
      <span className={`h-2.5 w-2.5 rounded-full ${view.dot}`} />
      {view.text}
    </span>
  );
}

/** Styled native <select>. */
export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        aria-label={label}
        className="appearance-none rounded-2xl border border-slate-200 bg-white py-3 pl-5 pr-12 text-base text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-700" />
    </div>
  );
}

/** Device picker, shown only when more than one device has reported data. */
export function DeviceSelect({ devices, value, onChange }: { devices: string[]; value: string; onChange: (d: string) => void }) {
  if (devices.length < 2) return null;
  return <Select label="Device" value={value} onChange={onChange} options={devices.map((d) => ({ value: d, label: deviceLabel(d) }))} />;
}
