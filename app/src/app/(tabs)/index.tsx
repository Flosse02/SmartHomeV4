import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { TabHeader } from '@/components/TabHeader';
import { Button, Card, Label, Screen, SearchInput, T } from '@/components/ui';
import { BinsCard, FireDangerCard, NowPlaying, PetsHalf, QuickControls, RecipeRows, ShoppingHalf, useAttention, WeatherCard } from '@/features/home/cards';
import { useServer } from '@/net/ServerContext';
import { space } from '@/theme/colors';

function greeting(h: number) {
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export default function HomeScreen() {
  const { server, loaded } = useServer();
  const [search, setSearch] = useState('');
  const now = useNow(60_000);
  const attention = useAttention(now);

  const runSearch = () => {
    const q = search.trim();
    router.push({ pathname: '/recipes', params: { q } });
    setSearch('');
  };

  return (
    <Screen>
      <TabHeader eyebrow="Home" title={greeting(now.getHours())} sub={server ? attention : 'Not connected yet'} />

      {loaded && !server ? (
        <Card accent>
          <Label tone="accent">Get started</Label>
          <T size={15}>Connect to your SmartHome dashboard to sync recipes, shopping, pets and devices.</T>
          <Button title="Set server address" variant="primary" onPress={() => router.navigate('/settings')} />
        </Card>
      ) : null}

      <WeatherCard />
      <FireDangerCard />
      <BinsCard />

      <View style={{ flexDirection: 'row', gap: space.md }}>
        <PetsHalf />
        <ShoppingHalf />
      </View>

      <NowPlaying />
      <QuickControls />

      <SearchInput
        value={search}
        onChangeText={setSearch}
        onSubmitEditing={runSearch}
        placeholder="Search recipes"
        accessibilityLabel="Search recipes"
        style={{ marginTop: space.sm }}
      />
      <RecipeRows />
    </Screen>
  );
}
