import { useNetworkState } from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isEditor, type AuthUser } from '@/auth/claims';
import { MISSING_AUTH_ENV } from '@/auth/config';
import { refreshSession, signOut } from '@/auth/session';
import { useAuthState, useSignIn } from '@/auth/use-auth';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { usePendingCount } from '@/hooks/use-climb';
import { useTheme } from '@/hooks/use-theme';
import { logError } from '@/log';
import { sendPendingClimbs } from '@/openbeta/submit-queue';

export default function AccountScreen() {
  const auth = useAuthState();
  const pending = usePendingCount() ?? 0;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Account</ThemedText>
          {auth.status === 'unconfigured' && <Unconfigured />}
          {auth.status === 'signed-out' && <SignedOut pending={pending} />}
          {auth.status === 'signed-in' && auth.user && <SignedIn user={auth.user} pending={pending} />}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function useOffline() {
  const network = useNetworkState();
  return network.isInternetReachable === false || network.isConnected === false;
}

function SignedOut({ pending }: { pending: number }) {
  const offline = useOffline();
  const { ready, busy, error, signIn } = useSignIn();

  return (
    <>
      <ThemedText themeColor="textSecondary">
        You can add climbs without an account, even offline. To send them to OpenBeta, sign in with your
        OpenBeta account.
      </ThemedText>
      <PendingLine pending={pending} waitingFor="you sign in" />
      <PrimaryButton
        label={busy ? 'Signing in…' : 'Sign in with OpenBeta'}
        disabled={!ready || busy || offline}
        onPress={signIn}
      />
      {offline && (
        <ThemedText type="small" themeColor="textSecondary">
          Signing in needs a connection.
        </ThemedText>
      )}
      {error && (
        <ThemedText type="small" themeColor="danger">
          {error}
        </ThemedText>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        New to OpenBeta? Choose Sign up on the next screen.
      </ThemedText>
    </>
  );
}

function SignedIn({ user, pending }: { user: AuthUser; pending: number }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const offline = useOffline();
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const editor = isEditor(user);

  // Refreshing reruns OpenBeta's login rules, which grant editor once the email is verified.
  const checkAgain = async () => {
    setChecking(true);
    setCheckError(null);
    try {
      await refreshSession();
      void sendPendingClimbs(db).catch(() => {});
    } catch (e) {
      logError('auth', e, { step: 'check again' });
      setCheckError("Couldn't reach OpenBeta. Try again when you have a connection.");
    } finally {
      setChecking(false);
    }
  };

  const confirmSignOut = () => {
    if (pending === 0) return void signOut();
    Alert.alert(
      'Sign out?',
      `${pending === 1 ? '1 climb is' : `${pending} climbs are`} waiting to send. They stay on this phone and send after you sign in again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
      ],
    );
  };

  return (
    <>
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="smallBold">{user.name ?? user.email ?? 'OpenBeta user'}</ThemedText>
        {user.email && user.name && (
          <ThemedText type="small" themeColor="textSecondary">
            {user.email}
          </ThemedText>
        )}
        <ThemedView type="backgroundSelected" style={styles.badge}>
          <ThemedText type="smallBold" themeColor={editor ? 'text' : 'danger'}>
            {editor ? 'Editor' : 'No editor access'}
          </ThemedText>
        </ThemedView>
      </ThemedView>

      {!editor && (
        <ThemedView style={styles.section}>
          <ThemedText type="small">
            OpenBeta only lets editors add climbs. Accounts become editors once their email is verified: check
            your inbox for OpenBeta&apos;s email, then tap Check again.
          </ThemedText>
          <Pressable
            accessibilityRole="button"
            disabled={checking || offline}
            onPress={checkAgain}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
            <ThemedText type="smallBold" themeColor={checking || offline ? 'textSecondary' : 'primary'}>
              {checking ? 'Checking…' : 'Check again'}
            </ThemedText>
          </Pressable>
          {checkError && (
            <ThemedText type="small" themeColor="danger">
              {checkError}
            </ThemedText>
          )}
        </ThemedView>
      )}

      <PendingLine pending={pending} waitingFor={editor ? 'you have a connection' : 'your account can edit'} />

      <Pressable
        accessibilityRole="button"
        onPress={confirmSignOut}
        style={({ pressed }) => [styles.outline, { borderColor: theme.backgroundSelected }, pressed && styles.pressed]}>
        <ThemedText type="smallBold" themeColor="danger">
          Sign out
        </ThemedText>
      </Pressable>
    </>
  );
}

function Unconfigured() {
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="smallBold">Sign-in isn&apos;t set up in this build</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Set {MISSING_AUTH_ENV.join(' and ')} in .env.local and restart the dev server. Until then, climbs are sent
        without signing in, which only a local server with auth turned off accepts.
      </ThemedText>
    </ThemedView>
  );
}

function PendingLine({ pending, waitingFor }: { pending: number; waitingFor: string }) {
  if (pending === 0) return null;
  return (
    <ThemedText type="small" themeColor="textSecondary">
      {pending === 1 ? '1 climb is' : `${pending} climbs are`} waiting to send until {waitingFor}.
    </ThemedText>
  );
}

function PrimaryButton({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary,
        { backgroundColor: disabled ? theme.backgroundElement : theme.primary },
        pressed && styles.pressed,
      ]}>
      <ThemedText type="smallBold" themeColor={disabled ? 'textSecondary' : 'onPrimary'}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { gap: Spacing.three, padding: Spacing.four },
  card: { gap: Spacing.one, padding: Spacing.three, borderRadius: Spacing.three, alignItems: 'flex-start' },
  badge: {
    marginTop: Spacing.two,
    borderRadius: 999,
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.half,
  },
  section: { gap: Spacing.two },
  primary: { alignItems: 'center', paddingVertical: Spacing.three, borderRadius: Spacing.three },
  secondary: { alignSelf: 'flex-start', paddingVertical: Spacing.two },
  outline: { alignItems: 'center', paddingVertical: Spacing.three, borderRadius: Spacing.three, borderWidth: 1 },
  pressed: { opacity: 0.7 },
});
