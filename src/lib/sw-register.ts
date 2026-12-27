export const SW_UPDATE_THROTTLE_MS = 60_000;

/** Reload after a normal SW update (already had a controller). */
export function shouldReloadOnControllerChange(
  hadController: boolean,
  reloading: boolean,
): boolean {
  return hadController && !reloading;
}

/** One gentle reload so the first visit gains a controlling worker before the user taps. */
export function shouldReloadForFirstControl(
  hadController: boolean,
  userInteracted: boolean,
  reloading: boolean,
): boolean {
  return !hadController && !userInteracted && !reloading;
}

export function isUpdateThrottled(lastUpdateAt: number, now: number): boolean {
  return now - lastUpdateAt < SW_UPDATE_THROTTLE_MS;
}

/** Apply a waiting worker after the user returns to the app, not mid-session. */
export function shouldApplyWaitingUpdateOnResume(
  visibilityState: DocumentVisibilityState,
  wasHidden: boolean,
  hasWaitingWorker: boolean,
): boolean {
  return visibilityState === "visible" && wasHidden && hasWaitingWorker;
}

function requestSkipWaiting(registration: ServiceWorkerRegistration): void {
  registration.waiting?.postMessage({ type: "SKIP_WAITING" });
}

function trackUserInteracted(onInteract: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const mark = () => {
    onInteract();
  };
  window.addEventListener("pointerdown", mark, { once: true, capture: true });
  window.addEventListener("keydown", mark, { once: true, capture: true });
  return () => {
    window.removeEventListener("pointerdown", mark, { capture: true });
    window.removeEventListener("keydown", mark, { capture: true });
  };
}

export function registerServiceWorkerAutoUpdate(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  let lastUpdateAt = 0;
  let userInteracted = false;
  let documentWasHidden = document.visibilityState === "hidden";
  let applyingUpdate = false;

  const maybeUpdate = (registration: ServiceWorkerRegistration) => {
    const now = Date.now();
    if (isUpdateThrottled(lastUpdateAt, now)) return;
    lastUpdateAt = now;
    void registration.update().catch(() => undefined);
  };

  const tryApplyWaitingUpdate = (registration: ServiceWorkerRegistration) => {
    if (!registration.waiting || !navigator.serviceWorker.controller) return;
    if (
      !shouldApplyWaitingUpdateOnResume(
        document.visibilityState,
        documentWasHidden,
        Boolean(registration.waiting),
      )
    ) {
      return;
    }
    applyingUpdate = true;
    documentWasHidden = false;
    requestSkipWaiting(registration);
  };

  const start = () => {
    trackUserInteracted(() => {
      userInteracted = true;
    });

    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && registration.waiting) {
              // Defer skipWaiting until the user resumes the app (visibility handler).
            }
          });
        });

        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (
            shouldReloadForFirstControl(hadController, userInteracted, reloading)
          ) {
            reloading = true;
            window.location.reload();
            return;
          }
          if (
            shouldReloadOnControllerChange(hadController, reloading) &&
            applyingUpdate
          ) {
            reloading = true;
            applyingUpdate = false;
            window.location.reload();
          }
        });

        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "hidden") {
            documentWasHidden = true;
            return;
          }
          maybeUpdate(registration);
          tryApplyWaitingUpdate(registration);
        });

        window.addEventListener("pageshow", (event) => {
          if (event.persisted) {
            documentWasHidden = true;
            maybeUpdate(registration);
            tryApplyWaitingUpdate(registration);
          }
        });

        window.addEventListener("focus", () => {
          tryApplyWaitingUpdate(registration);
        });
      })
      .catch(() => undefined);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}