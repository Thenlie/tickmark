import { ScrollView } from 'react-native';

import { DevHeader, DevListItem, useDevNav } from '@/dev-tools/navigation';

export function HomeScreen() {
  const { push } = useDevNav();
  return (
    <>
      <DevHeader title="Dev tools" />
      <ScrollView>
        <DevListItem title="SQLite database" detail="›" onPress={() => push({ name: 'tables' })} />
      </ScrollView>
    </>
  );
}
