import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirm } from '@/components/alert';
import { Button, Card, Chip, Divider, Empty, IconButton, Label, Row, Stepper, T } from '@/components/ui';
import { scaleAmount } from '@/features/recipes/ingredients';
import { RecipeImage } from '@/features/recipes/RecipeCard';
import { useRecipes } from '@/features/recipes/RecipesContext';
import { fmtMinutes, isPendingSync } from '@/features/recipes/types';
import { AddToListSheet } from '@/features/shopping/AddToListSheet';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { getById, toggleFavourite, remove } = useRecipes();
  const recipe = getById(id);
  const [servings, setServings] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);

  if (!recipe) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgBase, padding: space.lg, paddingTop: insets.top + 60 }}>
        <Stack.Screen options={{ headerShown: true, title: '' }} />
        <Empty>This recipe isn&apos;t here any more. It may have been deleted on the dashboard.</Empty>
      </View>
    );
  }

  const serves = servings ?? recipe.servings;

  const onDelete = async () => {
    if (await confirm('Delete recipe?', `"${recipe.title}" will be removed from the phone and the dashboard.`, 'Delete', true)) {
      router.back();
      await remove(recipe);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgBase }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
        <View>
          <RecipeImage uri={recipe.image} style={{ width: '100%', aspectRatio: 4 / 3 }} iconSize={48} />
          <Row style={{ position: 'absolute', top: insets.top + space.xs, left: space.sm, right: space.sm, justifyContent: 'space-between' }}>
            <IconButton label="Back" filled onPress={() => router.back()} icon={<Ionicons name="chevron-back" size={24} color="#fff" />} />
            <Row gap={space.xs}>
              <IconButton
                label={recipe.favourite ? 'Remove from favourites' : 'Add to favourites'}
                filled
                onPress={() => toggleFavourite(recipe.id)}
                icon={<Ionicons name={recipe.favourite ? 'heart' : 'heart-outline'} size={22} color={recipe.favourite ? colors.error : '#fff'} />}
              />
              <IconButton
                label="Edit"
                filled
                onPress={() => router.push({ pathname: '/recipe/edit', params: { id: recipe.id } })}
                icon={<Ionicons name="create-outline" size={22} color="#fff" />}
              />
              <IconButton label="Delete" filled onPress={onDelete} icon={<Ionicons name="trash-outline" size={21} color="#fff" />} />
            </Row>
          </Row>
        </View>

        <View style={{ padding: space.lg, gap: space.lg }}>
          <View style={{ gap: space.sm }}>
            <T size={24} weight="semibold">{recipe.title}</T>
            {recipe.description ? <T size={14} tone="secondary">{recipe.description}</T> : null}
            <Row style={{ flexWrap: 'wrap' }}>
              {isPendingSync(recipe) ? <Chip label="● Waiting to sync" /> : null}
              {fmtMinutes(recipe.prepTime) ? <Chip label={`Prep ${fmtMinutes(recipe.prepTime)}`} /> : null}
              {fmtMinutes(recipe.cookTime) ? <Chip label={`Cook ${fmtMinutes(recipe.cookTime)}`} /> : null}
              {recipe.tags.map(t => <Chip key={t} label={t} />)}
            </Row>
            {recipe.url ? (
              <T mono size={11} tone="accent" onPress={() => Linking.openURL(recipe.url!)} accessibilityRole="link">
                View original ↗
              </T>
            ) : null}
          </View>

          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Label>Ingredients</Label>
              <Row>
                <T mono size={11} tone="secondary">Serves</T>
                <Stepper value={serves} onChange={setServings} label="servings" />
              </Row>
            </Row>
            {recipe.ingredients.length === 0 ? <Empty>No ingredients listed.</Empty> : null}
            {recipe.ingredients.map((ing, i) => (
              <View key={i} style={{ gap: space.sm }}>
                {i > 0 ? <Divider /> : null}
                <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <T mono size={13} tone="accent" style={{ minWidth: 64 }}>
                    {[scaleAmount(ing.amount, recipe.servings, serves), ing.unit].filter(Boolean).join(' ') || '·'}
                  </T>
                  <T size={14} style={{ flex: 1 }}>{ing.name}</T>
                </Row>
              </View>
            ))}
            {recipe.ingredients.length ? (
              <Button
                title="Add to shopping list"
                icon={<Ionicons name="cart-outline" size={16} color={colors.accent} />}
                onPress={() => {
                  setSheetKey(k => k + 1);
                  setSheetOpen(true);
                }}
              />
            ) : null}
          </Card>

          {recipe.steps.length ? (
            <View style={{ gap: space.md }}>
              <Label>Method</Label>
              {recipe.steps.map((s, i) => (
                <Row key={i} gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <T mono size={12} tone="accent" style={{ width: 22, paddingTop: 2 }}>{String(i + 1).padStart(2, '0')}</T>
                  <T size={15} style={{ flex: 1, lineHeight: 22 }}>{s.text}</T>
                </Row>
              ))}
            </View>
          ) : null}

          {recipe.notes.length ? (
            <Card>
              <Label>Notes</Label>
              {recipe.notes.map((n, i) => (
                <T key={i} size={14} tone="secondary" style={{ lineHeight: 20 }}>{n.text}</T>
              ))}
            </Card>
          ) : null}
        </View>
      </ScrollView>

      {recipe.steps.length ? (
        <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + space.md }}>
          <Button
            title="Start cooking"
            variant="primary"
            icon={<Ionicons name="flame-outline" size={18} color="#fff" />}
            onPress={() => router.push({ pathname: '/recipe/cook/[id]', params: { id: recipe.id, servings: String(serves) } })}
            style={{ minHeight: 52 }}
          />
        </View>
      ) : null}

      <AddToListSheet key={sheetKey} recipe={recipe} servings={serves} visible={sheetOpen} onClose={() => setSheetOpen(false)} />
    </View>
  );
}
