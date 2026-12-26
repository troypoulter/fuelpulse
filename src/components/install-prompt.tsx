import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  IOS_INSTALL_HINT,
  isInstallPromptDismissed,
  isStandaloneDisplay,
  persistInstallDismissal,
  shouldShowIosInstallHint,
  type BeforeInstallPromptEventLike,
} from "@/lib/pwa-install";

type PromptMode = "hidden" | "chromium" | "ios";

export function InstallPrompt() {
  const [mode, setMode] = useState<PromptMode>("hidden");
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEventLike | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncVisibility = (nextPrompt: BeforeInstallPromptEventLike | null) => {
      if (isStandaloneDisplay() || isInstallPromptDismissed()) {
        setMode("hidden");
        return;
      }
      if (nextPrompt) {
        setMode("chromium");
        return;
      }
      setMode(shouldShowIosInstallHint() ? "ios" : "hidden");
    };

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEventLike;
      setDeferredPrompt(promptEvent);
      syncVisibility(promptEvent);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setMode("hidden");
    };

    syncVisibility(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;

  const dismiss = () => {
    persistInstallDismissal();
    setDeferredPrompt(null);
    setMode("hidden");
  };

  const install = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {
      // Some browsers resolve prompt() without exposing userChoice.
    }
    setDeferredPrompt(null);
    setMode("hidden");
  };

  return (
    <div
      data-testid="install-prompt"
      className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-3"
      style={{
        top: "max(4.85rem, calc(env(safe-area-inset-top) + 4.35rem))",
      }}
    >
      <div className="pointer-events-auto flex w-full max-w-[min(100%,22.5rem)] items-center gap-2 rounded-full border border-border bg-card/95 px-3 py-1.5 text-card-foreground shadow-sm backdrop-blur">
        {mode === "chromium" ? (
          <>
            <p className="min-w-0 flex-1 truncate text-xs font-medium">
              Install Fuel Pulse
            </p>
            <Button
              type="button"
              size="sm"
              className="h-7 shrink-0 rounded-full px-3 text-xs"
              onClick={() => {
                void install();
              }}
            >
              Install
            </Button>
          </>
        ) : (
          <p className="min-w-0 flex-1 text-[11px] leading-4 text-muted-foreground">
            {IOS_INSTALL_HINT}
          </p>
        )}
        <button
          type="button"
          aria-label="Dismiss install prompt"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={dismiss}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
