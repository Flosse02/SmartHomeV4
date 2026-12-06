import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { fmtMinutes, isPendingSync, Recipe } from './types';

export function RecipeImage({ uri, style, iconSize = 28 }: { uri?: string | null; style?: object; iconSize?: number }) {
  const { colors } = useTheme();
  if (uri) {
    return <Image source={{ uri }} style={[{ backgroundColor: colors.bgElevated }, style]} contentFit="cover" transition={150} cachePolicy="disk" />;
  }
  return (
    <View style={[{ backgroundColor: colors.bgElevated, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Ionicons name="restaurant-outline" size={iconSize} color={colors.textTertiary} />
    </View>
  );
}

export function RecipeCard({ recipe, onPress, onToggleFavourite, width }: {
  recipe: Recipe;
  onPress: () => void;
  onToggleFavourite: () => void;
  width?: number;
}) {
  const { colors } = useTheme();
  const total = (recipe.prepTime ?? 0) + (recipe.cookTime ?? 0);
  const pending = isPendingSync(recipe);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={recipe.title}
      style={({ pressed }) => [
        {
          width,
          borderRadius: radius.card,
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderColor: pressed ? colors.accent : colors.borderDefault,
          backgroundColor: colors.bgSurface,
          overflow: 'hidden',
        },
      ]}
    >
      <View>
        <RecipeImage uri={recipe.image} style={{ width: '100%', aspectRatio: 4 / 3 }} />
        <Pressable
          onPress={onToggleFavourite}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={recipe.favourite ? 'Remove from favourites' : 'Add to favourites'}
          style={{ position: 'absolute', top: 6, right: 6, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name={recipe.favourite ? 'heart' : 'heart-outline'} size={18} color={recipe.favourite ? colors.error : '#fff'} />
        </Pressable>
      </View>
      <View style={{ padding: space.md, gap: 4 }}>
        <T size={14} weight="medium" numberOfLines={2}>{recipe.title}</T>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          {total ? <T mono size={10} tone="secondary">{fmtMinutes(total)}</T> : null}
          {recipe.tags[0] ? <T mono size={10} tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>{recipe.tags[0]}</T> : null}
          {pending ? <T mono size={10} tone="warning">● Sync</T> : null}
        </View>
      </View>
    </Pressable>
  );
}
