import * as Sentry from "@sentry/tanstackstart-react";
import {
  getClientSentryDsn,
  getSentryRelease,
  getTracesSampleRate,
} from "@/lib/sentry/config";

const dsn = getClientSentryDsn();

if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: getSentryRelease(),
    dataCollection: { userInfo: false },
    tracesSampleRate: getTracesSampleRate(import.meta.env.PROD),
  });
}