import { readCachedState } from "./snapshot-client";
import { AU_STATES } from "./states";

export function formatRelativeAge(iso: string, now = Date.now()): string {
  const stamp = Date.parse(iso);
  if (!Number.isFinite(stamp)) return "recently";
  const deltaMs = Math.max(0, now - stamp);
  const minutes = Math.round(deltaMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function readLatestCachedUpdatedAt(): string | null {
  let latest: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;

  for (const state of AU_STATES) {
    const snapshot = readCachedState(state);
    if (!snapshot?.updatedAt) continue;
    const stamp = Date.parse(snapshot.updatedAt);
    if (!Number.isFinite(stamp) || stamp <= latestMs) continue;
    latestMs = stamp;
    latest = snapshot.updatedAt;
  }

  return latest;
}

export function offlineBannerMessage(
  updatedAt: string | null,
  now = Date.now(),
): string {
  if (!updatedAt) return "Offline — reconnect to load fuel prices";
  return `Offline — showing saved prices from ${formatRelativeAge(updatedAt, now)}`;
}
