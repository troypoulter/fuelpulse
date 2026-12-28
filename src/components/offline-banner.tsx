import { useEffect, useState } from "react";
import {
  offlineBannerMessage,
  readLatestCachedUpdatedAt,
} from "@/lib/offline-status";

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState("Offline — reconnect to load fuel prices");

  useEffect(() => {
    if (typeof window === "undefined") return;

    const sync = () => {
      const nextOffline = !navigator.onLine;
      setOffline(nextOffline);
      if (nextOffline) {
        setMessage(offlineBannerMessage(readLatestCachedUpdatedAt()));
      }
    };

    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      data-testid="offline-banner"
      role="status"
      className="pointer-events-auto w-full max-w-[min(100%,22.5rem)] rounded-full border border-border bg-card/95 px-3 py-1.5 text-center text-[11px] font-medium text-foreground shadow-xs backdrop-blur-sm"
    >
      {message}
    </div>
  );
}
