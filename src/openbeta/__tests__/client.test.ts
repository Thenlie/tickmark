import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const session = {
  token: 'tok-1' as string | null,
  roles: ['editor'],
  rejected: [] as boolean[],
  refreshes: 0,
};

jest.mock('../../auth/config', () => ({ AUTH_CONFIGURED: true }));
jest.mock('../../auth/session', () => ({
  getAccessTokenForSend: async () => session.token,
  getAuthState: () => ({ status: 'signed-in', user: { roles: session.roles }, rejected: false }),
  refreshSession: async () => {
    session.refreshes++;
    session.token = 'tok-2';
    return session.token;
  },
  setSendRejected: (r: boolean) => session.rejected.push(r),
}));

process.env.EXPO_PUBLIC_OPENBETA_WRITE_ENDPOINT = 'http://write.test/';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { gqlWrite, isRetryable, OpenBetaAuthError } = require('../client') as typeof import('../client');

type Reply = { status?: number; body?: unknown };
let replies: Reply[] = [];
let sent: { headers: Record<string, string> }[] = [];

globalThis.fetch = (async (_url: string, init: { headers: Record<string, string> }) => {
  sent.push({ headers: init.headers });
  const reply = replies.shift() ?? { body: { data: { ok: true } } };
  const status = reply.status ?? 200;
  return { ok: status < 400, status, json: async () => reply.body } as Response;
}) as unknown as typeof fetch;

const forbidden = { body: { errors: [{ message: 'Not Authorised!', extensions: { code: 'FORBIDDEN' } }] } };

async function reason(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e instanceof OpenBetaAuthError ? e.reason : 'other';
  }
  return 'ok';
}

beforeEach(() => {
  Object.assign(session, { token: 'tok-1', roles: ['editor'], rejected: [], refreshes: 0 });
  replies = [];
  sent = [];
});

describe('gqlWrite', () => {
  it('sends the bearer token', async () => {
    await gqlWrite('mutation');
    expect(sent[0].headers.Authorization).toBe('Bearer tok-1');
    expect(session.rejected).toEqual([false]);
  });

  it("doesn't send when signed out or not an editor", async () => {
    session.token = null;
    expect(await reason(gqlWrite('mutation'))).toBe('signed-out');
    session.token = 'tok-1';
    session.roles = [];
    expect(await reason(gqlWrite('mutation'))).toBe('not-editor');
    expect(sent).toHaveLength(0);
  });

  it('refreshes and retries once when the token is refused', async () => {
    replies = [forbidden];
    expect(await reason(gqlWrite('mutation'))).toBe('ok');
    expect(session.refreshes).toBe(1);
    expect(sent.map((s) => s.headers.Authorization)).toEqual(['Bearer tok-1', 'Bearer tok-2']);
  });

  it('flags the session when the retry is refused too', async () => {
    replies = [{ status: 401 }, forbidden];
    const p = gqlWrite('mutation');
    expect(await reason(p)).toBe('rejected');
    expect(session.rejected).toEqual([true]);
    expect(sent).toHaveLength(2);
  });

  it('keeps climbs queued on auth errors but not on bad input', async () => {
    replies = [{ body: { errors: [{ message: 'Bad grade', extensions: { code: 'BAD_USER_INPUT' } }] } }];
    const err = await gqlWrite('mutation').catch((e: unknown) => e);
    expect(isRetryable(err)).toBe(false);
    expect(isRetryable(new OpenBetaAuthError('x', 'signed-out'))).toBe(true);
  });
});
