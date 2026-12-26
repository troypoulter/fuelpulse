import { createFileRoute } from "@tanstack/react-router";
import { getSnapshotManifest, snapshotResponse } from "@/lib/snapshot";
import { createHash } from "node:crypto";

export const Route = createFileRoute("/api/snapshot/manifest")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const manifest = await getSnapshotManifest();
        const etag = `"${createHash("sha1")
          .update(JSON.stringify(manifest))
          .digest("hex")}"`;
        return snapshotResponse(
          manifest,
          etag,
          request.headers.get("if-none-match"),
          {
            empty: manifest.stationCount === 0,
            version: manifest.updatedAt,
          },
        );
      },
    },
  },
});
