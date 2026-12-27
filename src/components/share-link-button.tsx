import { useCallback, useState } from "react";
import { Share2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function ShareLinkButton({
  title = "Fuel Pulse",
  text,
  className,
  testId = "share-link",
  resolveShareUrl,
}: {
  title?: string;
  text?: string;
  className?: string;
  testId?: string;
  resolveShareUrl?: () => string | Promise<string>;
}) {
  const [feedback, setFeedback] = useState<string | null>(null);

  const onShare = useCallback(async () => {
    setFeedback(null);
    const url = resolveShareUrl
      ? await resolveShareUrl()
      : window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("Link copied");
      window.setTimeout(() => setFeedback(null), 2000);
    } catch {
      setFeedback("Could not copy link");
      window.setTimeout(() => setFeedback(null), 2500);
    }
  }, [resolveShareUrl, text, title]);

  return (
    <div className="relative inline-flex flex-col items-center">
      <button
        type="button"
        data-testid={testId}
        className={cn(
          "inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium",
          className,
        )}
        onClick={() => void onShare()}
        aria-label="Share link to this view"
      >
        <Share2 className="h-4 w-4" />
        Share
      </button>
      {feedback ? (
        <p
          role="status"
          className="pointer-events-none absolute -top-7 whitespace-nowrap text-[11px] text-muted-foreground"
        >
          {feedback}
        </p>
      ) : null}
    </div>
  );
}