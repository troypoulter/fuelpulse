import { createFileRoute } from "@tanstack/react-router";
import {
  getCachedSnapshotManifest,
  getSnapshotManifest,
  snapshotErrorResponse,
  snapshotResponse,
} from "@/lib/snapshot";
import { captureException } from "@/lib/sentry";
import { getServerSentryDsn } from "@/lib/sentry/config";

async function reportManifestFailure(error: unknown): Promise<void> {
  if (getServerSentryDsn()) {
    await captureException(error);
    return;
  }
  console.error("Snapshot manifest request failed", error);
}

export const Route = createFileRoute("/api/snapshot/manifest")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          let cached = await getCachedSnapshotManifest();
          if (!cached) {
            await getSnapshotManifest();
            cached = await getCachedSnapshotManifest();
          }
          if (!cached) {
            return snapshotErrorResponse(new Error("Manifest unavailable"));
          }
          return snapshotResponse(
            cached.manifest,
            cached.etag,
            request.headers.get("if-none-match"),
            {
              empty: cached.manifest.stationCount === 0,
              version: cached.manifest.updatedAt,
            },
          );
        } catch (error) {
          await reportManifestFailure(error);
          return snapshotErrorResponse(error);
        }
      },
    },
  },
});
