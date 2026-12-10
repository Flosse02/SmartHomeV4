import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { TabHeader } from '@/components/TabHeader';
import { Chip, Empty, SearchBar } from '@/components/ui';
import { RecipeCard } from '@/features/recipes/RecipeCard';
import { useRecipes } from '@/features/recipes/RecipesContext';
import { CATEGORIES } from '@/features/recipes/types';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

const FAVOURITES = '__fav';

export default function RecipesScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ q?: string }>();
  const { recipes, loading, refreshing, refresh, toggleFavourite } = useRecipes();
  const [query, setQuery] = useState(params.q ?? '');
  const [filter, setFilter] = useState<string | null>(null);
  const [seenParam, setSeenParam] = useState(params.q);

  // Home's search box navigates here with ?q=. Adopt a new value when it changes.
  if (params.q !== seenParam) {
    setSeenParam(params.q);
    setQuery(params.q ?? '');
  }

  const cardWidth = (width - space.lg * 2 - space.md) / 2;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes.filter(r => {
      if (filter === FAVOURITES && !r.favourite) return false;
      if (filter && filter !== FAVOURITES && !r.tags.some(t => t.toLowerCase() === filter.toLowerCase())) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.tags.some(t => t.toLowerCase().includes(q)) ||
        r.ingredients.some(i => i.name.toLowerCase().includes(q))
      );
    });
  }, [recipes, query, filter]);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <TabHeader
        eyebrow="Cooking"
        title="Recipes"
        sub={`${recipes.length} recipe${recipes.length === 1 ? '' : 's'}`}
      />
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Search name, ingredient or tag"
        accessibilityLabel="Search recipes"
        addLabel="Add recipe"
        onAdd={() => router.push('/recipe/edit')}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        <Chip label="All" active={!filter} onPress={() => setFilter(null)} />
        <Chip
          label="Favourites"
          active={filter === FAVOURITES}
          onPress={() => setFilter(f => (f === FAVOURITES ? null : FAVOURITES))}
          icon={<Ionicons name="heart" size={11} color={filter === FAVOURITES ? '#fff' : colors.error} />}
        />
        {CATEGORIES.map(c => (
          <Chip key={c} label={c} active={filter === c} onPress={() => setFilter(f => (f === c ? null : c))} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.bgBase }}
      contentContainerStyle={{ padding: space.lg, paddingTop: space.md, paddingBottom: space.xl * 2 }}
      data={filtered}
      keyExtractor={r => r.id}
      numColumns={2}
      columnWrapperStyle={{ gap: space.md }}
      ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
      ListEmptyComponent={
        loading ? undefined : (
          <Empty>
            {recipes.length === 0
              ? 'No recipes yet. Tap + to add one, or pull down to sync from the dashboard.'
              : filter === FAVOURITES && !query
                ? 'No favourites yet. Tap the heart on a recipe.'
                : 'Nothing matches that search.'}
          </Empty>
        )
      }
      renderItem={({ item }) => (
        <RecipeCard
          recipe={item}
          width={cardWidth}
          onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: item.id } })}
          onToggleFavourite={() => toggleFavourite(item.id)}
        />
      )}
    />
  );
}
