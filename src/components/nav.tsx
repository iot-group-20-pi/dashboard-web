"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NotificationBell } from "@/components/notifications";

const LINKS = [
  { href: "/", label: "Gate" },
  { href: "/sensors", label: "Sensors" },
];

export default function Nav() {
  const pathname = usePathname();
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:px-8">
        <span className="mr-4 text-lg font-semibold text-slate-900">IoT Dashboard</span>
        {LINKS.map((l) => {
          const active = pathname === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`rounded-xl px-4 py-2 text-base transition ${
                active ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {l.label}
            </Link>
          );
        })}
        <NotificationBell />
      </nav>
    </header>
  );
}
