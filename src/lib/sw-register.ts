export const SW_UPDATE_THROTTLE_MS = 60_000;

export function shouldReloadOnControllerChange(
  hadController: boolean,
  reloading: boolean,
): boolean {
  return hadController && !reloading;
}

export function isUpdateThrottled(lastUpdateAt: number, now: number): boolean {
  return now - lastUpdateAt < SW_UPDATE_THROTTLE_MS;
}

function requestSkipWaiting(registration: ServiceWorkerRegistration): void {
  registration.waiting?.postMessage({ type: "SKIP_WAITING" });
}

export function registerServiceWorkerAutoUpdate(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  let lastUpdateAt = 0;

  const maybeUpdate = (registration: ServiceWorkerRegistration) => {
    const now = Date.now();
    if (isUpdateThrottled(lastUpdateAt, now)) return;
    lastUpdateAt = now;
    void registration.update().catch(() => undefined);
  };

  const start = () => {
    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        if (registration.waiting && hadController) {
          requestSkipWaiting(registration);
        }

        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && hadController) {
              requestSkipWaiting(registration);
            }
          });
        });

        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (!shouldReloadOnControllerChange(hadController, reloading)) return;
          reloading = true;
          window.location.reload();
        });

        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            maybeUpdate(registration);
          }
        });

        window.addEventListener("pageshow", (event) => {
          if (event.persisted) {
            maybeUpdate(registration);
          }
        });
      })
      .catch(() => undefined);
  };

  if (document.readyState === "complete") {
    start();
  } else {
    window.addEventListener("load", start, { once: true });
  }
}