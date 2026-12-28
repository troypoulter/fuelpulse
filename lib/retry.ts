const TRANSIENT_PATTERN =
  /\b(502|503|504)\b|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|UND_ERR|fetch failed|network|socket hang up|other side closed|SERVER_ERROR/i;

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function isTransientError(error: unknown): boolean {
  if (!error) return false;
  const parts: string[] = [];
  if (error instanceof Error) {
    parts.push(error.message, error.name);
    const extra = error as Error & {
      status?: number;
      statusCode?: number;
      code?: string;
      cause?: unknown;
    };
    if (extra.status != null) parts.push(String(extra.status));
    if (extra.statusCode != null) parts.push(String(extra.statusCode));
    if (extra.code) parts.push(extra.code);
    if (extra.cause) parts.push(errorMessage(extra.cause));
  } else if (typeof error === "object") {
    const extra = error as {
      status?: number;
      statusCode?: number;
      code?: string;
      message?: string;
    };
    if (extra.message) parts.push(extra.message);
    if (extra.status != null) parts.push(String(extra.status));
    if (extra.statusCode != null) parts.push(String(extra.statusCode));
    if (extra.code) parts.push(extra.code);
  } else {
    parts.push(String(error));
  }
  return TRANSIENT_PATTERN.test(parts.join(" "));
}

export async function withTransientRetry<T>(
  work: () => Promise<T>,
  options?: { attempts?: number; baseDelayMs?: number },
): Promise<T> {
  const attempts = options?.attempts ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 250;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      lastError = error;
      if (attempt >= attempts || !isTransientError(error)) {
        throw error;
      }
      const delayMs = baseDelayMs * 2 ** (attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}
