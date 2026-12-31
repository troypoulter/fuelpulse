import { spawnSync } from "node:child_process";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: process.env,
    timeout: options.timeout,
  });

  if (result.error?.code === "ETIMEDOUT" || result.signal === "SIGTERM") {
    if (options.continueOnTimeout) {
      console.warn(`${command} ${args.join(" ")} timed out; continuing the production build.`);
      return;
    }
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const isVercelProduction =
  process.env.VERCEL_ENV === "production" && Boolean(process.env.DATABASE_URL);

if (isVercelProduction) {
  console.log("Running Turso migrations before production build...");
  run("npm", ["run", "db:migrate"], { timeout: 20_000, continueOnTimeout: true });
} else {
  console.log(
    "Skipping live database migrations (not a Vercel production deploy with DATABASE_URL).",
  );
}

run("npm", ["run", "build"]);
