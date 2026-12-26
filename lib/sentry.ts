export async function captureException(error: unknown): Promise<void> {
  try {
    const Sentry = await import("@sentry/tanstackstart-react");
    Sentry.captureException(error);
  } catch (sentryError) {
    console.error("Failed to report error to Sentry", sentryError);
    console.error(error);
  }
}
