// Reads (explore) hit the live API. Writes (contribute) go to a local openbeta-graphql
// server set in .env.local, with no production fallback so dev builds can't write to the
// live API. TODO before release: point writes at https://api.openbeta.io.
import { isEditor } from '@/auth/claims';
import { AUTH_CONFIGURED } from '@/auth/config';
import { getAccessTokenForSend, getAuthState, refreshSession, setSendRejected } from '@/auth/session';

const READ_ENDPOINT = process.env.EXPO_PUBLIC_OPENBETA_READ_ENDPOINT ?? 'https://api.openbeta.io';
const WRITE_ENDPOINT = process.env.EXPO_PUBLIC_OPENBETA_WRITE_ENDPOINT;
const TIMEOUT_MS = 8000;

export class OpenBetaError extends Error {
  constructor(
    message: string,
    readonly kind: 'network' | 'http' | 'graphql' | 'auth',
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * The write needs a signed-in editor. `rejected` means OpenBeta refused the token we
 * sent. These are never the climb's fault, so the climb stays queued.
 */
export class OpenBetaAuthError extends OpenBetaError {
  constructor(
    message: string,
    readonly reason: 'signed-out' | 'not-editor' | 'rejected',
  ) {
    super(message, 'auth');
  }
}

/** Runs a query. Callers run it in the background and fall back to the cache on failure. */
export function gqlRead<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  return post<T>(READ_ENDPOINT, query, variables);
}

/**
 * Runs a mutation against the write endpoint as the signed-in user. If OpenBeta refuses
 * the token (revoked, or roles changed since it was issued) it refreshes once and
 * retries; mutations sent here must be safe to repeat.
 */
export async function gqlWrite<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const endpoint = WRITE_ENDPOINT;
  if (!endpoint) throw new OpenBetaError('EXPO_PUBLIC_OPENBETA_WRITE_ENDPOINT is not set', 'network');
  const send = async () => post<T>(endpoint, query, variables, await authHeaders());

  try {
    const data = await send();
    setSendRejected(false);
    return data;
  } catch (e) {
    if (!AUTH_CONFIGURED || !(e instanceof OpenBetaAuthError) || e.reason !== 'rejected') throw e;
  }
  await refreshForWrite();
  try {
    const data = await send();
    setSendRejected(false);
    return data;
  } catch (e) {
    if (e instanceof OpenBetaAuthError && e.reason === 'rejected') setSendRejected(true);
    throw e;
  }
}

/** Without Auth0 settings (local auth-bypass server) writes go out anonymously. */
async function authHeaders(): Promise<Record<string, string>> {
  if (!AUTH_CONFIGURED) return {};
  let token: string | null;
  try {
    token = await getAccessTokenForSend();
  } catch (e) {
    throw new OpenBetaError(e instanceof Error ? e.message : 'Could not refresh sign-in', 'network');
  }
  if (!token) throw new OpenBetaAuthError('Sign in to OpenBeta to send climbs.', 'signed-out');
  // The API would refuse it; don't send a request we know will fail.
  if (!isEditor(getAuthState().user)) throw new OpenBetaAuthError('Your OpenBeta account needs the editor role.', 'not-editor');
  return { Authorization: `Bearer ${token}` };
}

async function refreshForWrite(): Promise<void> {
  try {
    await refreshSession();
  } catch (e) {
    throw new OpenBetaError(e instanceof Error ? e.message : 'Could not refresh sign-in', 'network');
  }
}

/** Minimal GraphQL POST. */
async function post<T>(
  endpoint: string,
  query: string,
  variables: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
  } catch (e) {
    throw new OpenBetaError(e instanceof Error ? e.message : 'Request failed', 'network');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) throw new OpenBetaAuthError('OpenBeta did not accept your sign-in.', 'rejected');
  if (!res.ok) throw new OpenBetaError(`OpenBeta responded ${res.status}`, 'http', res.status);

  const body = (await res.json()) as {
    data?: T;
    errors?: { message: string; extensions?: { code?: string } }[];
  };
  const error = body.errors?.[0];
  if (error) {
    // graphql-shield answers a missing or invalid token with FORBIDDEN.
    const code = error.extensions?.code;
    if (code === 'FORBIDDEN' || code === 'UNAUTHENTICATED') {
      throw new OpenBetaAuthError('OpenBeta did not accept your sign-in.', 'rejected');
    }
    throw new OpenBetaError(error.message, 'graphql');
  }
  if (!body.data) throw new OpenBetaError('Empty response', 'graphql');
  return body.data;
}

/** True for errors worth retrying later: no connection, or the server having a bad moment. */
export function isRetryable(e: unknown): boolean {
  if (!(e instanceof OpenBetaError)) return true;
  // Waits for the user to sign in, or for a connection to refresh the token.
  if (e.kind === 'network' || e.kind === 'auth') return true;
  // 4xx means the request itself is wrong.
  if (e.kind === 'http') return e.status === undefined || e.status >= 500 || e.status === 408 || e.status === 429;
  return false;
}
