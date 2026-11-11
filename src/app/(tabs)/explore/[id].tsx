import { useLocalSearchParams } from 'expo-router';

import { AreaBrowser } from '@/components/area-browser';

export default function ExploreAreaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AreaBrowser areaId={id} />;
}
