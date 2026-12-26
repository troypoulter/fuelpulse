export function getServerSentryDsn(): string | undefined {
  const dsn =
    process.env.SENTRY_DSN ??
    process.env.NEXT_PUBLIC_SENTRY_DSN ??
    process.env.VITE_SENTRY_DSN;

  return dsn && dsn.length > 0 ? dsn : undefined;
}

export function getClientSentryDsn(
  env: Record<string, string | boolean | undefined> = import.meta.env,
): string | undefined {
  const dsn =
    (typeof env.NEXT_PUBLIC_SENTRY_DSN === "string"
      ? env.NEXT_PUBLIC_SENTRY_DSN
      : undefined) ??
    (typeof env.VITE_SENTRY_DSN === "string" ? env.VITE_SENTRY_DSN : undefined);

  return dsn && dsn.length > 0 ? dsn : undefined;
}

export function getSentryRelease(
  env: Record<string, string | boolean | undefined> = import.meta.env,
): string | undefined {
  const fromProcess =
    process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.SENTRY_RELEASE;
  if (fromProcess) {
    return fromProcess;
  }

  if (typeof env.VERCEL_GIT_COMMIT_SHA === "string") {
    const fromEnv = env.VERCEL_GIT_COMMIT_SHA.trim();
    if (fromEnv.length > 0) {
      return fromEnv;
    }
  }

  return undefined;
}

export function getTracesSampleRate(isProduction: boolean): number {
  return isProduction ? 0.1 : 1.0;
}