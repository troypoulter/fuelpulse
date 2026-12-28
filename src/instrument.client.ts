import { initAnalytics } from "@/src/lib/analytics";
import * as Sentry from "@sentry/tanstackstart-react";
import {
  getClientSentryDsn,
  getSentryEnvironment,
  getSentryRelease,
  getTracesSampleRate,
} from "@/lib/sentry/config";

initAnalytics();

const dsn = getClientSentryDsn();

if (dsn) {
  Sentry.init({
    dsn,
    environment: getSentryEnvironment(import.meta.env),
    release: getSentryRelease(),
    dataCollection: { userInfo: false },
    tracesSampleRate: getTracesSampleRate(import.meta.env.PROD),
  });
}
