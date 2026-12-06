import type { DiscoveryDocument } from 'expo-auth-session';

/**
 * Auth0 settings for OpenBeta's tenant, from .env.local (or EAS environment variables).
 * Tickmark needs its own Native application there; see the
 * `request-openbeta-auth0-client` task. Without these, sign-in is off and writes go out
 * with no `Authorization` header, which only a local server in auth-bypass mode accepts.
 */
const DOMAIN = process.env.EXPO_PUBLIC_AUTH0_DOMAIN?.replace(/^https?:\/\//, '').replace(/\/+$/, '');
export const AUTH0_CLIENT_ID = process.env.EXPO_PUBLIC_AUTH0_CLIENT_ID ?? '';
export const AUTH0_AUDIENCE = process.env.EXPO_PUBLIC_AUTH0_AUDIENCE ?? 'https://api.openbeta.io';

/** `offline_access` gets a refresh token, so sends can renew an expired session without a browser. */
export const AUTH0_SCOPES = ['openid', 'profile', 'email', 'offline_access'];

export const AUTH_CONFIGURED = Boolean(DOMAIN && AUTH0_CLIENT_ID);

/** The env vars still missing, for the Account tab's setup message. */
export const MISSING_AUTH_ENV = [
  !DOMAIN && 'EXPO_PUBLIC_AUTH0_DOMAIN',
  !AUTH0_CLIENT_ID && 'EXPO_PUBLIC_AUTH0_CLIENT_ID',
].filter((v): v is string => Boolean(v));

/**
 * Auth0's endpoints are fixed, so this is static rather than fetched with
 * `useAutoDiscovery`: refreshing a token before a send shouldn't need an extra request.
 */
export const AUTH0_DISCOVERY: DiscoveryDocument | null = DOMAIN
  ? {
      authorizationEndpoint: `https://${DOMAIN}/authorize`,
      tokenEndpoint: `https://${DOMAIN}/oauth/token`,
      revocationEndpoint: `https://${DOMAIN}/oauth/revoke`,
      userInfoEndpoint: `https://${DOMAIN}/userinfo`,
    }
  : null;
