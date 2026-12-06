import { makeRedirectUri, useAuthRequest } from 'expo-auth-session';
import { useSQLiteContext } from 'expo-sqlite';
import * as WebBrowser from 'expo-web-browser';
import { useState, useSyncExternalStore } from 'react';

import { logError } from '@/log';
import { sendPendingClimbs } from '@/openbeta/submit-queue';

import { AUTH0_AUDIENCE, AUTH0_CLIENT_ID, AUTH0_DISCOVERY, AUTH0_SCOPES } from './config';
import { completeSignIn, getAuthState, subscribeAuth } from './session';

// Closes the sign-in browser if the app was reopened by the redirect.
WebBrowser.maybeCompleteAuthSession();

const REDIRECT_URI = makeRedirectUri({ scheme: 'tickmark', path: 'callback' });

export function useAuthState() {
  return useSyncExternalStore(subscribeAuth, getAuthState);
}

/** Runs the Auth0 sign-in in the system browser, then sends anything queued. */
export function useSignIn() {
  const db = useSQLiteContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [request, , promptAsync] = useAuthRequest(
    {
      clientId: AUTH0_CLIENT_ID,
      redirectUri: REDIRECT_URI,
      scopes: AUTH0_SCOPES,
      // Without the audience Auth0 issues a token the OpenBeta API can't read roles from.
      extraParams: { audience: AUTH0_AUDIENCE },
    },
    AUTH0_DISCOVERY,
  );

  const signIn = async () => {
    if (!request?.codeVerifier) return;
    setBusy(true);
    setError(null);
    try {
      // Ephemeral (iOS): no shared browser cookie, so after signing out the next
      // sign-in asks again instead of silently reusing the old account.
      const result = await promptAsync({ preferEphemeralSession: true });
      if (result.type === 'success') {
        await completeSignIn(result.params.code, request.codeVerifier, REDIRECT_URI);
        void sendPendingClimbs(db).catch(() => {});
      } else if (result.type === 'error') {
        setError(result.error?.description ?? result.params.error_description ?? 'Sign-in failed.');
      }
    } catch (e) {
      logError('auth', e, { step: 'sign in' });
      setError("Couldn't finish signing in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return { ready: request !== null, busy, error, signIn };
}
