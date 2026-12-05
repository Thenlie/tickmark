// Reads (explore) hit the live API. Writes (contribute) go to a local openbeta-graphql
// server set in .env.local, with no production fallback so dev builds can't write to the
// live API. TODO before release: point writes at https://api.openbeta.io.
const READ_ENDPOINT = process.env.EXPO_PUBLIC_OPENBETA_READ_ENDPOINT ?? 'https://api.openbeta.io';
const WRITE_ENDPOINT = process.env.EXPO_PUBLIC_OPENBETA_WRITE_ENDPOINT;
const TIMEOUT_MS = 8000;

export class OpenBetaError extends Error {
  constructor(
    message: string,
    readonly kind: 'network' | 'http' | 'graphql',
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Runs a query. Callers run it in the background and fall back to the cache on failure. */
export function gqlRead<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  return post<T>(READ_ENDPOINT, query, variables);
}

/** Runs a mutation against the write endpoint. */
export async function gqlWrite<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (!WRITE_ENDPOINT) throw new OpenBetaError('EXPO_PUBLIC_OPENBETA_WRITE_ENDPOINT is not set', 'network');
  return post<T>(WRITE_ENDPOINT, query, variables);
}

/** Minimal GraphQL POST. */
async function post<T>(endpoint: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
  } catch (e) {
    throw new OpenBetaError(e instanceof Error ? e.message : 'Request failed', 'network');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new OpenBetaError(`OpenBeta responded ${res.status}`, 'http', res.status);

  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length) throw new OpenBetaError(body.errors[0].message, 'graphql');
  if (!body.data) throw new OpenBetaError('Empty response', 'graphql');
  return body.data;
}

/** True for errors worth retrying later: no connection, or the server having a bad moment. */
export function isRetryable(e: unknown): boolean {
  if (!(e instanceof OpenBetaError)) return true;
  if (e.kind === 'network') return true;
  // 4xx means the request itself is wrong.
  if (e.kind === 'http') return e.status === undefined || e.status >= 500 || e.status === 408 || e.status === 429;
  return false;
}
