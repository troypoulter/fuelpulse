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
      className="fixed inset-x-0 top-0 z-[70] border-b border-border bg-card/95 px-3 pb-1.5 pt-[max(0.4rem,env(safe-area-inset-top))] text-center text-[11px] font-medium text-foreground shadow-sm backdrop-blur"
    >
      {message}
    </div>
  );
}
