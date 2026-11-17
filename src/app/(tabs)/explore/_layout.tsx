import { Stack } from 'expo-router';

export default function ExploreLayout() {
  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ title: 'Explore', headerLargeTitle: true }} />
      <Stack.Screen name="[id]" />
      <Stack.Screen name="climb/[id]" />
      <Stack.Screen name="downloads" options={{ title: 'Downloaded' }} />
    </Stack>
  );
}
