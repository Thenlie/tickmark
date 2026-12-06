/**
 * Reads the claims OpenBeta's Auth0 Actions add to its tokens. Signatures aren't checked:
 * the API does that. These are only for showing the user and for not sending a write
 * we already know the API will refuse.
 */
const NS = 'https://tacos.openbeta.io/';

export type AuthUser = {
  /** OpenBeta user id, from the access token. */
  uuid: string | null;
  /** From the access token; the API checks these. `editor` is needed to add or edit climbs. */
  roles: string[];
  name: string | null;
  email: string | null;
  emailVerified: boolean;
};

export const EDITOR_ROLE = 'editor';

export function isEditor(user: AuthUser | null): boolean {
  return user?.roles.includes(EDITOR_ROLE) ?? false;
}

/** Decodes a JWT payload. Returns `{}` for anything that isn't one. */
export function decodeJwt(token: string | null | undefined): Record<string, unknown> {
  const part = token?.split('.')[1];
  if (!part) return {};
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    // atob gives one char per byte; percent-encode them so multi-byte UTF-8 (names) survives.
    const bytes = atob(base64);
    let encoded = '';
    for (let i = 0; i < bytes.length; i++) encoded += `%${bytes.charCodeAt(i).toString(16).padStart(2, '0')}`;
    const payload: unknown = JSON.parse(decodeURIComponent(encoded));
    return payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** When the token expires, in ms, or null if it doesn't say. */
export function tokenExpiry(token: string | null | undefined): number | null {
  const exp = decodeJwt(token).exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

export function userFromTokens(accessToken: string, idToken: string | null): AuthUser {
  const access = decodeJwt(accessToken);
  const id = decodeJwt(idToken);
  const meta = (id[`${NS}user_metadata`] ?? {}) as Record<string, unknown>;
  const roles = access[`${NS}roles`];
  return {
    uuid: str(access[`${NS}uuid`]) ?? str(meta.uuid),
    roles: Array.isArray(roles) ? roles.filter((r): r is string => typeof r === 'string') : [],
    name: str(meta.name) ?? str(meta.nick) ?? str(id.name) ?? str(id.nickname),
    email: str(id.email),
    emailVerified: id.email_verified === true,
  };
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}
