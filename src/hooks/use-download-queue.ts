import { addNetworkStateListener } from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logError } from '@/log';
import { runDownloads } from '@/openbeta/download-queue';
import { expireTransientPhotos } from '@/openbeta/photo-cache';

/**
 * Continues area downloads at launch, when the app comes back to the foreground and when a
 * connection returns. Also expires photos cached while browsing.
 */
export function useDownloadQueue() {
  const db = useSQLiteContext();

  useEffect(() => {
    const run = () => void runDownloads(db).catch((e) => logError('download', e));
    const expire = () => void expireTransientPhotos(db).catch((e) => logError('photo-cache', e));
    run();
    expire();
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      run();
      expire();
    });
    const network = addNetworkStateListener((state) => {
      if (state.isInternetReachable ?? state.isConnected) run();
    });
    return () => {
      appState.remove();
      network.remove();
    };
  }, [db]);
}
