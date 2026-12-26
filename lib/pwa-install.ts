export const INSTALL_DISMISS_KEY = "fuelpulse:install-prompt-dismissed-at";
export const INSTALL_DISMISS_MS = 14 * 24 * 60 * 60 * 1000;
export const IOS_INSTALL_HINT =
  "Add to Home Screen: tap Share then Add to Home Screen";

export type BeforeInstallPromptEventLike = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type NavigatorWithStandalone = Navigator & { standalone?: boolean };

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function isStandaloneDisplay(
  media: Pick<Window, "matchMedia"> | null = typeof window === "undefined"
    ? null
    : window,
  nav: NavigatorWithStandalone | null = typeof navigator === "undefined"
    ? null
    : (navigator as NavigatorWithStandalone),
): boolean {
  if (media?.matchMedia?.("(display-mode: standalone)").matches) return true;
  return nav?.standalone === true;
}

export function isIosSafari(
  nav: Navigator | null = typeof navigator === "undefined" ? null : navigator,
): boolean {
  if (!nav) return false;
  const ua = nav.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return nav.platform === "MacIntel" && nav.maxTouchPoints > 1;
}

export function readInstallDismissedAt(
  store: Storage | null = storage(),
): number | null {
  if (!store) return null;
  const raw = store.getItem(INSTALL_DISMISS_KEY);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function isInstallPromptDismissed(
  now = Date.now(),
  store: Storage | null = storage(),
): boolean {
  const dismissedAt = readInstallDismissedAt(store);
  if (dismissedAt == null) return false;
  return now - dismissedAt < INSTALL_DISMISS_MS;
}

export function persistInstallDismissal(
  now = Date.now(),
  store: Storage | null = storage(),
) {
  store?.setItem(INSTALL_DISMISS_KEY, String(now));
}

export function shouldShowIosInstallHint(options?: {
  standalone?: boolean;
  ios?: boolean;
  dismissed?: boolean;
}): boolean {
  const standalone = options?.standalone ?? isStandaloneDisplay();
  const ios = options?.ios ?? isIosSafari();
  const dismissed = options?.dismissed ?? isInstallPromptDismissed();
  return ios && !standalone && !dismissed;
}

export function shouldShowChromiumInstallPrompt(options?: {
  standalone?: boolean;
  dismissed?: boolean;
  hasDeferredPrompt?: boolean;
}): boolean {
  const standalone = options?.standalone ?? isStandaloneDisplay();
  const dismissed = options?.dismissed ?? isInstallPromptDismissed();
  return Boolean(options?.hasDeferredPrompt) && !standalone && !dismissed;
}
