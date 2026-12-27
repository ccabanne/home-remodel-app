"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useEffect, useRef } from "react";
import {
  CalendarRange,
  FileText,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  Scale,
} from "lucide-react";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";

interface NavbarProps {
  userEmail: string;
  userName?: string | null;
}

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutGrid },
  { href: "/documents", label: "Documents & RAG", icon: FileText },
  { href: "/compare", label: "Compare", icon: Scale },
  { href: "/timeline", label: "Timeline", icon: CalendarRange },
];

export function Navbar({ userEmail, userName }: NavbarProps) {
  const pathname = usePathname();
  const menuRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      import("@oddbird/popover-polyfill").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const syncPopover = () => {
      const el = menuRef.current;
      if (!el) return;
      if (window.matchMedia("(min-width: 768px)").matches) {
        el.removeAttribute("popover");
      } else {
        el.setAttribute("popover", "auto");
      }
    };
    syncPopover();
    window.addEventListener("resize", syncPopover);
    return () => window.removeEventListener("resize", syncPopover);
  }, []);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="site-header">
      <div className="header-inner mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-ink no-underline hover:opacity-85"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand text-brand-fg">
            <Home className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-display text-base tracking-tight text-ink">
              Renovation Command
            </span>
            <span className="text-[10.5px] uppercase tracking-[0.09em] text-ink-muted">
              Kitchen &amp; Master Bath
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2 md:gap-3">
          <div className="order-1 md:order-2">
            <ThemeSwitcher />
          </div>

          <nav
            className="site-nav order-2 flex items-center gap-3 md:order-1"
            aria-label="Primary"
          >
            <button
              className="menu-button inline-flex items-center gap-1.5 rounded-button border border-hairline bg-card px-3 py-1.5 text-sm font-medium text-ink hover:bg-subtle"
              type="button"
              aria-controls="site-menu"
              {...({
                popovertarget: "site-menu",
                popovertargetaction: "toggle",
              } as Record<string, string>)}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span>Menu</span>
            </button>

            <ul
              id="site-menu"
              ref={menuRef}
              className="site-menu"
              {...({ popover: "auto" } as Record<string, string>)}
            >
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => {
                        const el = menuRef.current as
                          | (HTMLUListElement & { hidePopover?: () => void })
                          | null;
                        if (
                          el &&
                          !window.matchMedia("(min-width: 768px)").matches &&
                          el.matches?.(":popover-open")
                        ) {
                          el.hidePopover?.();
                        }
                      }}
                      className="nav-link flex items-center gap-2 rounded-button px-3 py-2 text-sm text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </Link>
                  </li>
                );
              })}
              <li className="mt-1 border-t border-hairline pt-2 md:mt-0 md:ml-3 md:border-t-0 md:border-l md:pt-0 md:pl-3">
                <div className="flex items-center justify-between gap-2 px-2 py-1 md:px-0 md:py-0">
                  <div className="min-w-0 md:max-w-[140px] lg:max-w-[180px]">
                    <p className="truncate text-xs font-medium text-ink">
                      {userName || userEmail.split("@")[0]}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted">
                      {userEmail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOut({ callbackUrl: "/signin" })}
                    className="inline-flex shrink-0 items-center gap-1 rounded-button border border-hairline bg-card px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
                    title="Sign out"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
