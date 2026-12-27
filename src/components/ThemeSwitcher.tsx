"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Palette, X } from "lucide-react";
import {
  DEFAULT_THEME,
  THEMES,
  THEME_STORAGE_KEY,
  getThemeDefinition,
  resolveThemeId,
  type ThemeId,
} from "@/lib/themes";

interface ThemeSwitcherProps {
  /** Always display the active theme short name on narrow viewports too. */
  showLabel?: boolean;
}

function applyThemeToDocument(next: ThemeId) {
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", getThemeDefinition(next).colorScheme);
  }
}

export function ThemeSwitcher({ showLabel = false }: ThemeSwitcherProps) {
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const [open, setOpen] = useState(false);

  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const fromDom = document.documentElement.dataset.theme;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      stored = null;
    }
    const initial = resolveThemeId(fromDom || stored);
    setTheme(initial);
    applyThemeToDocument(initial);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const synced = resolveThemeId(event.newValue);
      setTheme(synced);
      applyThemeToDocument(synced);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleSelect = (next: ThemeId) => {
    setTheme(next);
    applyThemeToDocument(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Theme still applies in memory even if storage is blocked.
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = THEMES.length;
    const currentIndex = itemRefs.current.findIndex(
      (el) => el === document.activeElement
    );

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = currentIndex < 0 ? 0 : (currentIndex + 1) % count;
      itemRefs.current[next]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev =
        currentIndex < 0 ? count - 1 : (currentIndex - 1 + count) % count;
      itemRefs.current[prev]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      itemRefs.current[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      itemRefs.current[count - 1]?.focus();
    }
  };

  const activeDef = getThemeDefinition(theme);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Switch color theme"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-button border border-hairline bg-card px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Palette className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
        <span
          className="flex shrink-0 items-center -space-x-1"
          aria-hidden="true"
        >
          <span
            className="h-2.5 w-2.5 rounded-full border border-hairline"
            style={{ backgroundColor: activeDef.swatches[0] }}
          />
          <span
            className="h-2.5 w-2.5 rounded-full border border-hairline"
            style={{ backgroundColor: activeDef.swatches[2] }}
          />
        </span>
        <span className={showLabel ? "inline" : "hidden xl:inline"}>
          {activeDef.shortName}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Color themes"
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-72 max-w-[calc(100vw-2rem)] rounded-card border border-hairline bg-card p-1.5 shadow-[var(--shadow-popover)]"
        >
          <div className="mb-1 flex items-center justify-between border-b border-hairline px-2.5 pt-1.5 pb-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-secondary">
                Theme
              </p>
              <p className="text-[11px] text-ink-muted">Click to preview</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              aria-label="Close theme menu"
              className="rounded-button p-1 text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-0.5">
            {THEMES.map((item, idx) => {
              const active = item.id === theme;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => handleSelect(item.id)}
                  className={`flex w-full items-center gap-3 rounded-control px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                    active
                      ? "bg-accent-soft text-accent-ink"
                      : "text-ink hover:bg-elevated"
                  }`}
                >
                  <span
                    className="grid shrink-0 grid-cols-2 overflow-hidden rounded-sm border border-hairline"
                    aria-hidden="true"
                  >
                    {item.swatches.map((color, swatchIdx) => (
                      <span
                        key={swatchIdx}
                        className="h-3.5 w-3.5"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>

                  <span className="min-w-0 flex-1 whitespace-normal">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold">
                        {item.name}
                      </span>
                      {item.colorScheme === "dark" && (
                        <span className="shrink-0 rounded-full border border-hairline bg-subtle px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-ink-secondary">
                          Dark
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
                      {item.tagline}
                    </span>
                  </span>

                  {active ? (
                    <Check
                      className="h-4 w-4 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                  ) : (
                    <span className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
