/**
 * Reports an error the app handles on its own (offline, missing photo, server hiccup).
 * Dev builds print it to the Metro terminal; production stays silent until there's a
 * crash reporter to send it to. Warn, not error: these are expected and an error would
 * pop a LogBox notice for every offline request.
 */
export function logError(scope: string, error: unknown, context?: Record<string, unknown>): void {
  if (!__DEV__) return;
  const message = error instanceof Error ? error.message : String(error);
  if (context) console.warn(`[${scope}] ${message}`, context);
  else console.warn(`[${scope}] ${message}`);
}
