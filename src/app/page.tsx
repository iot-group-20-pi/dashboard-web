import type { ReactNode } from "react";

type ActivityType = "opened" | "closed";

type Activity = {
  type: ActivityType;
  timestamp: string;
  message: string;
};

// Static data (to be replaced with live data later)
const currentStatus = {
  isOpen: true,
  openedAt: "18 Nov 2025, 20:15:32",
  totalOpenDuration: "2h 37m",
  lastOpened: "18 Nov 2025, 20:15:32",
  lastClosed: "18 Nov 2025, 17:38:20",
};

const activities: Activity[] = [
  { type: "opened", timestamp: "18 Nov 2025, 20:15:32", message: "System marked as OPEN" },
  { type: "closed", timestamp: "18 Nov 2025, 17:38:20", message: "System marked as CLOSED" },
  { type: "opened", timestamp: "17 Nov 2025, 14:22:17", message: "System marked as OPEN" },
  { type: "closed", timestamp: "16 Nov 2025, 19:10:05", message: "System marked as CLOSED" },
  { type: "opened", timestamp: "15 Nov 2025, 09:12:33", message: "System marked as OPEN" },
];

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

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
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

function ActivityBadge({ type }: { type: ActivityType }) {
  return type === "opened" ? (
    <span className="inline-flex w-28 justify-center rounded-full bg-green-100 px-4 py-1.5 text-base text-green-700">
      Opened
    </span>
  ) : (
    <span className="inline-flex w-28 justify-center rounded-full bg-red-100 px-4 py-1.5 text-base text-red-500">
      Closed
    </span>
  );
}

export default function Home() {
  const { isOpen } = currentStatus;

  return (
    <div className="flex flex-1 justify-center bg-slate-100 px-4 py-6 font-sans text-slate-900 sm:px-8">
      <main className="flex w-full max-w-6xl flex-col gap-8">
        {/* Current status */}
        <section className="flex flex-col gap-8 rounded-3xl border border-slate-200 bg-slate-50 p-8 shadow-sm lg:flex-row lg:items-center">
          <div className="flex items-center gap-10">
            <div className={`rounded-full p-5 ${isOpen ? "bg-green-100" : "bg-red-100"}`}>
              <div
                className={`flex h-36 w-36 items-center justify-center rounded-full text-white ${
                  isOpen ? "bg-green-600" : "bg-red-500"
                }`}
              >
                {isOpen ? <LockOpenIcon className="h-16 w-16" /> : <LockClosedIcon className="h-16 w-16" />}
              </div>
            </div>
            <div>
              <p className="text-2xl text-slate-500">Current Status</p>
              <p className={`text-6xl font-extrabold tracking-tight ${isOpen ? "text-green-700" : "text-red-500"}`}>
                {isOpen ? "OPEN" : "CLOSED"}
              </p>
              <p className="mt-2 flex items-center gap-2 text-slate-500">
                <ClockIcon className="h-5 w-5" />
                {isOpen ? "Opened" : "Closed"} at: {currentStatus.openedAt}
              </p>
            </div>
          </div>

          <div className="hidden h-44 w-px bg-slate-300 lg:block" />

          <div className="flex flex-1 flex-col gap-6 sm:flex-row">
            <button
              type="button"
              className="flex h-32 flex-1 items-center justify-center gap-4 rounded-2xl bg-linear-to-b from-blue-500 to-blue-600 text-3xl font-medium text-white shadow-md transition hover:brightness-110"
            >
              <LockOpenIcon className="h-12 w-12" />
              Open
            </button>
            <button
              type="button"
              className="flex h-32 flex-1 items-center justify-center gap-4 rounded-2xl bg-red-500 text-3xl font-medium text-white shadow-md transition hover:brightness-110"
            >
              <LockClosedIcon className="h-12 w-12" />
              Close
            </button>
          </div>
        </section>

        {/* Stats */}
        <section className="grid gap-5 md:grid-cols-3">
          <StatCard
            tone="blue"
            icon={<ClockIcon className="h-16 w-16" />}
            label="Total Open Duration"
            value={currentStatus.totalOpenDuration}
          />
          <StatCard
            tone="green"
            icon={<CalendarIcon className="h-16 w-16" />}
            label="Last Opened"
            value={currentStatus.lastOpened}
          />
          <StatCard
            tone="gray"
            icon={<CalendarIcon className="h-16 w-16" />}
            label="Last Closed"
            value={currentStatus.lastClosed}
          />
        </section>

        {/* Activity history */}
        <section className="rounded-3xl border border-slate-200 bg-slate-50 p-8 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="flex items-center gap-5 text-3xl font-semibold text-slate-900">
              <HistoryIcon className="h-12 w-12" />
              Activity History
            </h2>
            <div className="relative">
              <select
                defaultValue="all"
                aria-label="Filter activity by time range"
                className="appearance-none rounded-2xl border border-slate-200 bg-white py-4 pl-7 pr-14 text-lg text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
              </select>
              <ChevronDownIcon className="pointer-events-none absolute right-5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-700" />
            </div>
          </div>

          <ul className="relative">
            {/* timeline line */}
            <span className="absolute bottom-8 left-[0.6rem] top-8 w-px bg-slate-200" aria-hidden="true" />
            {activities.map((a, i) => (
              <li
                key={i}
                className="relative grid grid-cols-[1.25rem_auto_1fr] items-center gap-x-10 py-4 md:grid-cols-[1.25rem_auto_minmax(0,1fr)_minmax(0,1.6fr)]"
              >
                <span
                  className={`h-4 w-4 justify-self-center rounded-full ${
                    a.type === "opened" ? "bg-green-600" : "bg-red-500"
                  }`}
                />
                <ActivityBadge type={a.type} />
                <span className="text-xl text-slate-800">{a.timestamp}</span>
                <span className="col-start-3 text-xl text-slate-800 md:col-start-auto">{a.message}</span>
                {i < activities.length - 1 && (
                  <span className="absolute bottom-0 left-14 right-0 h-px bg-slate-200" aria-hidden="true" />
                )}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
