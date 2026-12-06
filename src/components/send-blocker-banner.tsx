import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { sendBlocker, type SendBlocker } from '@/auth/session';
import { useAuthState } from '@/auth/use-auth';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { usePendingCount } from '@/hooks/use-climb';

const ACTION: Record<SendBlocker, string> = {
  'sign-in': 'Sign in',
  editor: 'Account',
  rejected: 'Account',
};

/**
 * Explains why queued climbs aren't going out (signed out, no editor role) and links to
 * the Account tab. Climbs stay queued either way. With `forClimb` it shows even when
 * nothing is queued yet, worded for the climb about to be sent.
 */
export function SendBlockerBanner({ forClimb = false }: { forClimb?: boolean }) {
  const auth = useAuthState();
  const pending = usePendingCount() ?? 0;
  const blocker = sendBlocker(auth);
  if (!blocker || (!forClimb && pending === 0)) return null;

  return (
    <ThemedView type="backgroundElement" style={styles.banner}>
      <ThemedView type="backgroundElement" style={styles.text}>
        <ThemedText type="smallBold">{title(blocker, forClimb, pending)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {detail(blocker, forClimb)}
        </ThemedText>
      </ThemedView>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.navigate('/account')}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
        <ThemedText type="smallBold" themeColor="primary">
          {ACTION[blocker]}
        </ThemedText>
      </Pressable>
    </ThemedView>
  );
}

function title(blocker: SendBlocker, forClimb: boolean, pending: number): string {
  const what = forClimb ? 'this climb' : pending === 1 ? '1 climb' : `${pending} climbs`;
  switch (blocker) {
    case 'sign-in':
      return `Sign in to send ${what}`;
    case 'editor':
      return 'Verify your OpenBeta email to send climbs';
    case 'rejected':
      return "OpenBeta didn't accept your sign-in";
  }
}

function detail(blocker: SendBlocker, forClimb: boolean): string {
  const kept = forClimb ? 'You can still send it now; it waits on this phone.' : 'They wait on this phone until then.';
  switch (blocker) {
    case 'sign-in':
      return `Climbs go to OpenBeta under your account. ${kept}`;
    case 'editor':
      return `Your account can't add climbs yet. ${kept}`;
    case 'rejected':
      return `Try signing out and back in. ${kept}`;
  }
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  text: { flex: 1, gap: Spacing.half },
  action: { paddingVertical: Spacing.two },
  pressed: { opacity: 0.7 },
});
