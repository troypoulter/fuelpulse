import { spawnSync } from "node:child_process";

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: process.env,
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const isVercelProduction =
  process.env.VERCEL_ENV === "production" && Boolean(process.env.DATABASE_URL);

if (isVercelProduction) {
  console.log("Running Turso migrations before production build...");
  run("npm", ["run", "db:migrate"]);
} else {
  console.log(
    "Skipping live database migrations (not a Vercel production deploy with DATABASE_URL).",
  );
}

run("npm", ["run", "build"]);
