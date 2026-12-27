import { createFileRoute } from "@tanstack/react-router";
import {
  getStateSnapshot,
  parseSnapshotState,
  snapshotBadRequestResponse,
  snapshotErrorResponse,
  snapshotResponse,
} from "@/lib/snapshot";
import { captureException } from "@/lib/sentry";
import { getServerSentryDsn } from "@/lib/sentry/config";

async function reportSnapshotFailure(error: unknown): Promise<void> {
  if (getServerSentryDsn()) {
    await captureException(error);
    return;
  }
  console.error("Snapshot request failed", error);
}

export const Route = createFileRoute("/api/snapshot")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const stateParam = url.searchParams.get("state");
          const state = parseSnapshotState(stateParam);
          if (stateParam && !state) {
            return snapshotBadRequestResponse(`Unknown state: ${stateParam}`);
          }
          const snapshot = await getStateSnapshot(state ?? "NSW");
          return snapshotResponse(
            snapshot,
            snapshot.etag,
            request.headers.get("if-none-match"),
            {
              empty: snapshot.stations.length === 0,
              version: snapshot.updatedAt,
            },
          );
        } catch (error) {
          await reportSnapshotFailure(error);
          return snapshotErrorResponse(error);
        }
      },
    },
  },
});