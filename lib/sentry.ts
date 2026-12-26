export function sentryIsInitialized(
  sentry: { isInitialized?: () => boolean } | null | undefined,
): boolean {
  if (!sentry) return false;
  if (typeof sentry.isInitialized === "function") {
    return sentry.isInitialized();
  }
  return true;
}

export async function captureException(error: unknown): Promise<void> {
  try {
    const Sentry = await import("@sentry/tanstackstart-react");
    if (!sentryIsInitialized(Sentry)) return;
    Sentry.captureException(error);
  } catch (sentryError) {
    console.error("Failed to report error to Sentry", sentryError);
    console.error(error);
  }
}
