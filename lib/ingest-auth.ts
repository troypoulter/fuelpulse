import { Receiver } from "@upstash/qstash";
import { env } from "./env";
import { bearerToken, timingSafeEqualString } from "./auth";

export async function authorizeIngestRequest(
  request: Request,
  body: string,
): Promise<Response | null> {
  const expected = env.RECONCILE_API_TOKEN;
  const provided = bearerToken(request);

  if (provided) {
    if (!expected) {
      return Response.json(
        { error: "RECONCILE_API_TOKEN is not configured" },
        { status: 503 },
      );
    }
    if (!timingSafeEqualString(provided, expected)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    return null;
  }

  const signature = request.headers.get("upstash-signature");
  if (signature) {
    if (env.NODE_ENV !== "production") {
      return null;
    }
    const receiver = new Receiver({
      currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
    });
    await receiver.verify({ signature, body });
    return null;
  }

  if (!expected) {
    return Response.json(
      { error: "RECONCILE_API_TOKEN is not configured" },
      { status: 503 },
    );
  }

  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

export function readProviderParam(
  request: Request,
  body: string,
): string | null {
  const url = new URL(request.url);
  const fromQuery = url.searchParams.get("provider");
  if (fromQuery) return fromQuery;
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as { provider?: string };
    return parsed.provider ?? null;
  } catch {
    return null;
  }
}
