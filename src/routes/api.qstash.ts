import { createFileRoute } from "@tanstack/react-router";
import { Receiver } from "@upstash/qstash";
import { env } from "@/lib/env";
import { ingestFuelPrices } from "@/lib/fuelApi/ingest";

async function verifyQstash(request: Request, body: string) {
  if (env.NODE_ENV !== "production") {
    return;
  }

  const receiver = new Receiver({
    currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
    nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
  });

  await receiver.verify({
    signature: request.headers.get("upstash-signature") ?? "",
    body,
  });
}

export const Route = createFileRoute("/api/qstash")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.text();
        await verifyQstash(request, body);
        const result = await ingestFuelPrices({
          incremental: true,
          provider: "nsw_tas",
        });
        return Response.json(result, { status: result.success ? 200 : 500 });
      },
    },
  },
});
