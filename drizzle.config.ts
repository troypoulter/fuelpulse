import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL ?? "file:./fuelpulse_example.db";

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./lib/db/migrations",
  dialect: url.startsWith("file:") ? "sqlite" : "turso",
  dbCredentials: {
    url,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  },
  verbose: true,
  strict: true,
});
