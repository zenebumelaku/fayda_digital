"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", am: "መነሻ", en: "Home" },
  { href: "/login", am: "ግባ", en: "Sign in" },
  { href: "/profile", am: "መገለጫ", en: "Profile" },
  { href: "/assist", am: "አስተዳደሪ ረዳት", en: "Guide" },
  { href: "/admin", am: "ስብሰባ", en: "Back office" },
];

export function Chrome() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/92 backdrop-blur-[2px]">
      <div className="mx-auto flex max-w-6xl items-stretch gap-4 px-5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 py-3 pr-4">
          {/* Fayda-mark: a stamped octagonal seal drawn as vector, not an emoji */}
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
            <path
              d="M10.4 2.5h11.2l7.9 7.9v11.2l-7.9 7.9H10.4l-7.9-7.9V10.4z"
              fill="none"
              stroke="#0F5132"
              strokeWidth="2.1"
            />
            <path d="M16 8.6v14.8M9.4 16h13.2" stroke="#0F5132" strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="16" cy="16" r="3.4" fill="#B3261E" />
          </svg>
          <span className="leading-none">
            <span className="block font-serif text-[15px] font-semibold tracking-tight text-green-900">
              ፋይዳ ማረጋገጫ
            </span>
            <span className="caption mt-1 block">Fayda Verify · Demo RP</span>
          </span>
        </Link>

        <nav className="thin-scroll -mb-px flex flex-1 items-stretch gap-0 overflow-x-auto">
          {ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`group relative flex shrink-0 flex-col justify-center border-l border-rule px-4 py-3 transition-colors ${
                  active ? "bg-green-100/60" : "hover:bg-panel"
                }`}
              >
                <span
                  className={`am text-[13px] leading-tight ${active ? "text-green-900" : "text-ink"}`}
                >
                  {item.am}
                </span>
                <span className="caption mt-1 group-hover:text-green-700">{item.en}</span>
                {active && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-green-700" />}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
