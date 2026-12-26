import * as Sentry from "@sentry/tanstackstart-react";

const dsn =
  process.env.SENTRY_DSN ??
  process.env.NEXT_PUBLIC_SENTRY_DSN ??
  process.env.VITE_SENTRY_DSN;

if (dsn) {
  const isProduction = process.env.NODE_ENV === "production";

  Sentry.init({
    dsn,
    environment:
      process.env.VERCEL_ENV ??
      process.env.VITE_VERCEL_ENV ??
      process.env.NODE_ENV ??
      "development",
    release:
      process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.SENTRY_RELEASE ?? undefined,
    dataCollection: { userInfo: false },
    tracesSampleRate: isProduction ? 0.1 : 1.0,
  });
}