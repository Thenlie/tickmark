import { exchangeCodeAsync, refreshAsync, revokeAsync, TokenError, TokenTypeHint, type TokenResponse } from 'expo-auth-session';

import { logError } from '@/log';

import { isEditor, tokenExpiry, userFromTokens, type AuthUser } from './claims';
import { AUTH0_CLIENT_ID, AUTH0_DISCOVERY, AUTH_CONFIGURED } from './config';
import { clearTokens, loadTokens, saveTokens, type StoredTokens } from './token-store';

/**
 * The signed-in OpenBeta user. Signing in needs a connection; everything else here works
 * offline. Tokens load from secure storage only, and are refreshed just before a send.
 */
export type AuthState = {
  status: 'unconfigured' | 'loading' | 'signed-out' | 'signed-in';
  user: AuthUser | null;
  /** OpenBeta refused a send even after a token refresh. Cleared by the next accepted send or sign-in. */
  rejected: boolean;
};

/** Why queued climbs can't go out right now, or null if nothing on our side is stopping them. */
export type SendBlocker = 'sign-in' | 'editor' | 'rejected';

/** Renew a little early so the token can't expire between the check and the request. */
const EXPIRY_MARGIN_MS = 60_000;
/** auth-session's token requests have no timeout; don't let one hang the send queue. */
const REFRESH_TIMEOUT_MS = 15_000;

let tokens: StoredTokens | null = null;
let state: AuthState = { status: AUTH_CONFIGURED ? 'loading' : 'unconfigured', user: null, rejected: false };
const listeners = new Set<() => void>();

function setState(next: Partial<AuthState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAuthState(): AuthState {
  return state;
}

export function sendBlocker(s: AuthState): SendBlocker | null {
  if (s.status === 'signed-out') return 'sign-in';
  if (s.status !== 'signed-in') return null;
  if (!isEditor(s.user)) return 'editor';
  return s.rejected ? 'rejected' : null;
}

let loading: Promise<void> | null = null;

/** Reads the saved session. Safe to call any time; only the first call does the work. */
export function loadSession(): Promise<void> {
  if (!AUTH_CONFIGURED) return Promise.resolve();
  loading ??= (async () => {
    tokens = await loadTokens();
    setState(
      tokens
        ? { status: 'signed-in', user: userFromTokens(tokens.accessToken, tokens.idToken) }
        : { status: 'signed-out', user: null },
    );
  })();
  return loading;
}

/** Finishes the browser sign-in by trading the authorization code for tokens. */
export async function completeSignIn(code: string, codeVerifier: string, redirectUri: string): Promise<void> {
  if (!AUTH0_DISCOVERY) throw new Error('Sign-in is not configured.');
  const res = await exchangeCodeAsync(
    { clientId: AUTH0_CLIENT_ID, code, redirectUri, extraParams: { code_verifier: codeVerifier } },
    AUTH0_DISCOVERY,
  );
  await adopt(res, null);
}

/**
 * A current access token for a write, refreshing it if needed. Null when signed out
 * (including when the refresh token was revoked). Throws when the refresh couldn't reach
 * Auth0, so the caller can try again later.
 */
export async function getAccessTokenForSend(): Promise<string | null> {
  await loadSession();
  if (!tokens) return null;
  if (tokens.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return tokens.accessToken;
  return refreshSession();
}

let refreshing: Promise<string | null> | null = null;

/**
 * Gets new tokens with the refresh token. Auth0 reruns its login Actions, so this also
 * picks up roles granted since sign-in. Concurrent calls share one request: refresh
 * tokens rotate, so a second request with the old one would fail.
 */
export function refreshSession(): Promise<string | null> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function doRefresh(): Promise<string | null> {
  await loadSession();
  const current = tokens;
  if (!current || !AUTH0_DISCOVERY) return null;
  if (!current.refreshToken) {
    await clearSession();
    return null;
  }
  try {
    const res = await withTimeout(
      refreshAsync({ clientId: AUTH0_CLIENT_ID, refreshToken: current.refreshToken }, AUTH0_DISCOVERY),
      REFRESH_TIMEOUT_MS,
    );
    // Signed out while the request was in flight.
    if (tokens !== current) return tokens?.accessToken ?? null;
    await adopt(res, current);
    return tokens.accessToken;
  } catch (e) {
    // The refresh token was revoked or has expired: the user has to sign in again.
    if (e instanceof TokenError && e.code === 'invalid_grant') {
      if (tokens === current) await clearSession();
      return null;
    }
    throw e;
  }
}

/** Forgets the session on this phone at once, then revokes the refresh token if it can. */
export async function signOut(): Promise<void> {
  const current = tokens;
  await clearSession();
  if (current?.refreshToken && AUTH0_DISCOVERY) {
    revokeAsync(
      { token: current.refreshToken, tokenTypeHint: TokenTypeHint.RefreshToken, clientId: AUTH0_CLIENT_ID },
      AUTH0_DISCOVERY,
    ).catch((e) => logError('auth', e, { step: 'revoke' }));
  }
}

export function setSendRejected(rejected: boolean): void {
  if (state.rejected !== rejected) setState({ rejected });
}

async function adopt(res: TokenResponse, previous: StoredTokens | null): Promise<void> {
  const next: StoredTokens = {
    accessToken: res.accessToken,
    // Auth0 only sends the fields that changed on some refreshes.
    refreshToken: res.refreshToken ?? previous?.refreshToken ?? null,
    idToken: res.idToken ?? previous?.idToken ?? null,
    expiresAt: tokenExpiry(res.accessToken) ?? (res.issuedAt + (res.expiresIn ?? 3600)) * 1000,
  };
  tokens = next;
  setState({ status: 'signed-in', user: userFromTokens(next.accessToken, next.idToken), rejected: false });
  await saveTokens(next);
}

async function clearSession(): Promise<void> {
  tokens = null;
  setState({ status: 'signed-out', user: null, rejected: false });
  await clearTokens();
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Auth0 took too long to respond')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
