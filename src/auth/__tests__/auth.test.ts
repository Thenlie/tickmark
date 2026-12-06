import { describe, expect, it } from '@jest/globals';

import { decodeJwt, isEditor, tokenExpiry, userFromTokens } from '../claims';
import { sendBlocker, type AuthState } from '../session';

function jwt(payload: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  const body = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `eyJhbGciOiJSUzI1NiJ9.${body}.sig`;
}

const NS = 'https://tacos.openbeta.io/';

describe('claims', () => {
  it('decodes base64url payloads with multi-byte characters', () => {
    expect(decodeJwt(jwt({ name: 'Zoë Ångström ?>' }))).toEqual({ name: 'Zoë Ångström ?>' });
  });

  it('returns {} for things that are not JWTs', () => {
    expect(decodeJwt(null)).toEqual({});
    expect(decodeJwt('nope')).toEqual({});
    expect(decodeJwt('a.%%%.c')).toEqual({});
  });

  it('reads expiry in ms', () => {
    expect(tokenExpiry(jwt({ exp: 1700000000 }))).toBe(1700000000000);
    expect(tokenExpiry(jwt({}))).toBeNull();
  });

  it('reads roles and uuid from the access token and the profile from the id token', () => {
    const access = jwt({ [`${NS}roles`]: ['editor', 7], [`${NS}uuid`]: 'u-1' });
    const id = jwt({
      email: 'a@b.c',
      email_verified: true,
      nickname: 'nick-claim',
      [`${NS}user_metadata`]: { nick: 'crimper', uuid: 'u-1' },
    });
    const user = userFromTokens(access, id);
    expect(user).toEqual({ uuid: 'u-1', roles: ['editor'], name: 'crimper', email: 'a@b.c', emailVerified: true });
    expect(isEditor(user)).toBe(true);
  });

  it('handles tokens without OpenBeta claims', () => {
    const user = userFromTokens(jwt({}), null);
    expect(user.roles).toEqual([]);
    expect(isEditor(user)).toBe(false);
    expect(isEditor(null)).toBe(false);
  });
});

describe('sendBlocker', () => {
  const editor = { uuid: 'u', roles: ['editor'], name: null, email: null, emailVerified: true };
  const state = (s: Partial<AuthState>): AuthState => ({ status: 'signed-in', user: editor, rejected: false, ...s });

  it('blocks only on our side', () => {
    expect(sendBlocker(state({ status: 'unconfigured', user: null }))).toBeNull();
    expect(sendBlocker(state({ status: 'loading', user: null }))).toBeNull();
    expect(sendBlocker(state({ status: 'signed-out', user: null }))).toBe('sign-in');
    expect(sendBlocker(state({ user: { ...editor, roles: [] } }))).toBe('editor');
    expect(sendBlocker(state({ rejected: true }))).toBe('rejected');
    expect(sendBlocker(state({}))).toBeNull();
  });
});
