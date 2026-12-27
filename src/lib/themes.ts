export type ThemeId =
  | "editorial"
  | "blueprint"
  | "atelier"
  | "japandi"
  | "coastal";

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  shortName: string;
  tagline: string;
  colorScheme: "light" | "dark";
  /** [page, card, primaryAccent, secondaryAccent] */
  swatches: [string, string, string, string];
}

export const DEFAULT_THEME: ThemeId = "editorial";

export const THEME_STORAGE_KEY = "remodel-theme";

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: "editorial",
    name: "Architectural Editorial",
    shortName: "Editorial",
    tagline: "Warm limestone, brass & serif",
    colorScheme: "light",
    swatches: ["#f5f1ea", "#fffdf9", "#84562c", "#3d5a4e"],
  },
  {
    id: "blueprint",
    name: "Blueprint Drafting",
    shortName: "Blueprint",
    tagline: "High-contrast CAD & Prussian ink",
    colorScheme: "light",
    swatches: ["#f4f7fa", "#ffffff", "#1b4965", "#0f766e"],
  },
  {
    id: "atelier",
    name: "Modern Atelier Dark",
    shortName: "Atelier Dark",
    tagline: "Honed basalt & brushed copper",
    colorScheme: "dark",
    swatches: ["#131416", "#1b1d21", "#d48b4b", "#6ba88d"],
  },
  {
    id: "japandi",
    name: "Japandi Craft",
    shortName: "Japandi",
    tagline: "Warm linen, white oak & matte iron",
    colorScheme: "light",
    swatches: ["#f4f0e8", "#fcfbf8", "#1c1a17", "#8c5e35"],
  },
  {
    id: "coastal",
    name: "Coastal Marble & Spa",
    shortName: "Coastal Spa",
    tagline: "Airy Calacatta & mineral teal",
    colorScheme: "light",
    swatches: ["#f5f8f7", "#ffffff", "#185b60", "#2e6786"],
  },
];

const THEME_ID_SET = new Set<string>(THEMES.map((t) => t.id));

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && THEME_ID_SET.has(value);
}

export function resolveThemeId(value: unknown): ThemeId {
  return isValidThemeId(value) ? value : DEFAULT_THEME;
}

export function getThemeDefinition(id: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/**
 * Synchronous, zero-dependency inline script executed in <head> before paint
 * so saved themes (including dark mode) apply immediately without FOUC.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var v=localStorage.getItem(k);var ok={editorial:1,blueprint:1,atelier:1,japandi:1,coastal:1};var t=v&&ok[v]?v:${JSON.stringify(DEFAULT_THEME)};document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="color-scheme"]');if(m){m.setAttribute("content",t==="atelier"?"dark":"light");}}catch(e){document.documentElement.dataset.theme=${JSON.stringify(DEFAULT_THEME)};}})();`;
