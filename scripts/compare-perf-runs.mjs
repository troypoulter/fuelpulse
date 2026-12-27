import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "/tmp/perf-runs";
const med = (nums) => {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const groups = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const prefix = file.split("-")[0];
  const data = JSON.parse(readFileSync(join(dir, file), "utf8"));
  if (!groups[prefix]) groups[prefix] = [];
  groups[prefix].push(data);
}

for (const [prefix, runs] of Object.entries(groups)) {
  const longTask = runs.map((r) => r.longTaskMs);
  const boot = runs.map(
    (r) => r.steps.find((s) => s.step === "boot")?.msToMarkers ?? 0,
  );
  const pans = runs.flatMap((r) =>
    r.steps.filter((s) => s.step.startsWith("pan")).map((s) => s.wallMs),
  );
  const reps = runs
    .map((r) => r.repeatVisit?.msToMarkers)
    .filter((n) => typeof n === "number");
  console.log(
    JSON.stringify({
      prefix,
      runs: runs.length,
      medianLongTaskMs: Math.round(med(longTask)),
      medianBootMs: Math.round(med(boot)),
      medianPanWallMs: Math.round(med(pans)),
      medianRepeatBootMs: reps.length ? Math.round(med(reps)) : null,
      longTask,
      boot,
    }),
  );
}