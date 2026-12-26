let initialized = false;

export async function captureException(error: unknown): Promise<void> {
  try {
    const Sentry = await import("@sentry/node");
    if (!initialized) {
      const dsn = process.env.SENTRY_DSN;
      if (dsn) {
        Sentry.init({
          dsn,
          tracesSampleRate: 0,
        });
      }
      initialized = true;
    }
    Sentry.captureException(error);
  } catch (sentryError) {
    console.error("Failed to report error to Sentry", sentryError);
    console.error(error);
  }
}
