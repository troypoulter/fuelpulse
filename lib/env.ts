function readEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if ((value === undefined || value === "") && !process.env.SKIP_ENV_VALIDATION) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value ?? "";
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
  get NODE_ENV() {
    return process.env.NODE_ENV ?? "development";
  },
  get VERCEL_GIT_COMMIT_SHA() {
    return (
      process.env.VERCEL_GIT_COMMIT_SHA ??
      process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ??
      "local"
    );
  },
};
