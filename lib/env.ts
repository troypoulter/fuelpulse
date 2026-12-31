function readEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if ((value === undefined || value === "") && !process.env.SKIP_ENV_VALIDATION) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value ?? "";
}

function readOptionalEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.length > 0 ? value : undefined;
}

export const env = {
  get DATABASE_URL() {
    return readEnv("DATABASE_URL", "file:./fuelpulse_example.db");
  },
  get DATABASE_AUTH_TOKEN() {
    return readEnv("DATABASE_AUTH_TOKEN", "notarealtoken");
  },
  get AUSTRALIA_NSW_FUEL_API_KEY() {
    return readEnv("AUSTRALIA_NSW_FUEL_API_KEY", "notarealtoken");
  },
  get AUSTRALIA_NSW_FUEL_SECRET() {
    return readEnv("AUSTRALIA_NSW_FUEL_SECRET", "notarealtoken");
  },
  get QSTASH_CURRENT_SIGNING_KEY() {
    return readEnv("QSTASH_CURRENT_SIGNING_KEY", "notarealtoken");
  },
  get QSTASH_NEXT_SIGNING_KEY() {
    return readEnv("QSTASH_NEXT_SIGNING_KEY", "notarealtoken");
  },
  get SERVICE_VIC_CONSUMER_ID() {
    return readOptionalEnv("SERVICE_VIC_CONSUMER_ID");
  },
  get FPDAPI_SUBSCRIBER_TOKEN() {
    return readOptionalEnv("FPDAPI_SUBSCRIBER_TOKEN");
  },
  get SAFPIS_SUBSCRIBER_TOKEN() {
    return readOptionalEnv("SAFPIS_SUBSCRIBER_TOKEN");
  },
  get RECONCILE_API_TOKEN() {
    return readOptionalEnv("RECONCILE_API_TOKEN");
  },
  get NODE_ENV() {
    return process.env.NODE_ENV ?? "development";
  },
  get VERCEL_GIT_COMMIT_SHA() {
    return (
      process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? "local"
    );
  },
  get SENTRY_DSN() {
    return (
      readOptionalEnv("SENTRY_DSN") ??
      readOptionalEnv("NEXT_PUBLIC_SENTRY_DSN") ??
      readOptionalEnv("VITE_SENTRY_DSN")
    );
  },
  get SENTRY_ORG() {
    return readOptionalEnv("SENTRY_ORG");
  },
  get SENTRY_PROJECT() {
    return readOptionalEnv("SENTRY_PROJECT");
  },
  get SENTRY_AUTH_TOKEN() {
    return readOptionalEnv("SENTRY_AUTH_TOKEN");
  },
};
