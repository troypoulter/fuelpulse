import { readPrefs, writePrefs, type ThemePreference } from "./prefs";

export function resolveTheme(preference: ThemePreference = "system"): "light" | "dark" {
  if (preference === "light" || preference === "dark") return preference;
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function themeColorMeta(): HTMLMetaElement | null {
  if (typeof document === "undefined") return null;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  return meta;
}

export function applyTheme(preference: ThemePreference = readPrefs().theme ?? "system") {
  if (typeof document === "undefined") return resolveTheme(preference);
  const resolved = resolveTheme(preference);
  document.documentElement.classList.toggle("dark", resolved === "dark");
  const themeColor = resolved === "dark" ? "#0a0a0a" : "#fafafa";
  themeColorMeta()?.setAttribute("content", themeColor);
  return resolved;
}

export function cycleTheme(): ThemePreference {
  const current = readPrefs().theme ?? "system";
  const next: ThemePreference =
    current === "system" ? "light" : current === "light" ? "dark" : "system";
  writePrefs({ theme: next });
  applyTheme(next);
  return next;
}

export const THEME_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem("fuelpulse:prefs")||"{}");var t=p.theme||"system";var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement("meta");m.setAttribute("name","theme-color");document.head.appendChild(m);}m.setAttribute("content",d?"#0a0a0a":"#fafafa");}catch(e){}})();`;
