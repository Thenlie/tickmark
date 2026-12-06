import * as SecureStore from 'expo-secure-store';

import { logError } from '@/log';

/**
 * Keeps the Auth0 tokens in the iOS Keychain / Android Keystore. One entry per token,
 * because some iOS versions reject large values. Readable after the first unlock so a
 * send can run as soon as the app wakes.
 */
export type StoredTokens = {
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  /** ms since epoch. */
  expiresAt: number;
};

const KEYS = {
  access: 'auth.access',
  refresh: 'auth.refresh',
  id: 'auth.id',
  expiresAt: 'auth.expiresAt',
} as const;

const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export async function loadTokens(): Promise<StoredTokens | null> {
  try {
    const [accessToken, refreshToken, idToken, expiresAt] = await Promise.all([
      SecureStore.getItemAsync(KEYS.access, OPTIONS),
      SecureStore.getItemAsync(KEYS.refresh, OPTIONS),
      SecureStore.getItemAsync(KEYS.id, OPTIONS),
      SecureStore.getItemAsync(KEYS.expiresAt, OPTIONS),
    ]);
    if (!accessToken) return null;
    return { accessToken, refreshToken, idToken, expiresAt: Number(expiresAt) || 0 };
  } catch (e) {
    logError('auth', e, { step: 'load tokens' });
    return null;
  }
}

export async function saveTokens(tokens: StoredTokens): Promise<void> {
  try {
    await Promise.all([
      SecureStore.setItemAsync(KEYS.access, tokens.accessToken, OPTIONS),
      setOrDelete(KEYS.refresh, tokens.refreshToken),
      setOrDelete(KEYS.id, tokens.idToken),
      SecureStore.setItemAsync(KEYS.expiresAt, String(tokens.expiresAt), OPTIONS),
    ]);
  } catch (e) {
    // The session still works until the app restarts.
    logError('auth', e, { step: 'save tokens' });
  }
}

export async function clearTokens(): Promise<void> {
  try {
    await Promise.all(Object.values(KEYS).map((key) => SecureStore.deleteItemAsync(key, OPTIONS)));
  } catch (e) {
    logError('auth', e, { step: 'clear tokens' });
  }
}

function setOrDelete(key: string, value: string | null) {
  return value === null ? SecureStore.deleteItemAsync(key, OPTIONS) : SecureStore.setItemAsync(key, value, OPTIONS);
}
