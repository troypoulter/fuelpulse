import { createFileRoute } from "@tanstack/react-router";
import {
  getStateSnapshot,
  parseSnapshotState,
  snapshotResponse,
} from "@/lib/snapshot";

export const Route = createFileRoute("/api/snapshot")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const state = parseSnapshotState(url.searchParams.get("state")) ?? "NSW";
        const snapshot = await getStateSnapshot(state);
        return snapshotResponse(
          snapshot,
          snapshot.etag,
          request.headers.get("if-none-match"),
          {
            empty: snapshot.stations.length === 0,
            version: snapshot.updatedAt,
          },
        );
      },
    },
  },
});
