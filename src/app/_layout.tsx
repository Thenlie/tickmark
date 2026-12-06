import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { loadSession } from '@/auth/session';
import { flushAll } from '@/db/autosave';
import { migrateDbIfNeeded } from '@/db/migrations';
import { useDownloadQueue } from '@/hooks/use-download-queue';
import { useSubmissionQueue } from '@/hooks/use-submission-queue';

// Check the literal `__DEV__` here: Metro folds it to `false` in production and drops the
// `require`, so no dev tools code ships. Don't move it behind a variable or helper.
const DevTools = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/dev-tools') as typeof import('@/dev-tools')).DevTools
  : null;

export default function RootLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    void loadSession();
  }, []);

  // Write any debounced edits before the OS can suspend or kill the app.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void flushAll();
    });
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider
        databaseName="tickmark.db"
        onInit={migrateDbIfNeeded}
        options={{ enableChangeListener: true }}>
        <SubmissionQueue />
        <DownloadQueue />
        <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
          <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="climb/[id]/setup" options={{ title: 'Add a climb' }} />
            <Stack.Screen name="climb/[id]/area" options={{ title: 'Where is it?' }} />
            <Stack.Screen name="climb/[id]/index" options={{ title: 'Climb' }} />
            <Stack.Screen name="climb/[id]/pitch/[n]" options={{ title: 'Pitch' }} />
            <Stack.Screen name="climb/[id]/review" options={{ title: 'Check and send' }} />
          </Stack>
        </ThemeProvider>
        {DevTools && <DevTools />}
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

/** These need the database, so they live inside `SQLiteProvider`. */
function SubmissionQueue() {
  useSubmissionQueue();
  return null;
}

function DownloadQueue() {
  useDownloadQueue();
  return null;
}
