import Ionicons from '@expo/vector-icons/Ionicons';
import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Checkbox, Empty, IconButton, Label, Row, T } from '@/components/ui';
import { scaleAmount } from '@/features/recipes/ingredients';
import { useRecipes } from '@/features/recipes/RecipesContext';
import { StepTimers } from '@/features/timers/TimersCard';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

export default function CookingModeScreen() {
  useKeepAwake(); // screen stays on while cooking
  const { id, servings: servingsParam } = useLocalSearchParams<{ id: string; servings?: string }>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const recipe = useRecipes().getById(id);
  const [step, setStep] = useState(0);
  const [used, setUsed] = useState<Set<number>>(new Set());
  const [showIngredients, setShowIngredients] = useState(true);

  if (!recipe || recipe.steps.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgBase, padding: space.lg, paddingTop: insets.top + 60 }}>
        <Stack.Screen options={{ headerShown: true, title: '' }} />
        <Empty>Nothing to cook here.</Empty>
      </View>
    );
  }

  const servings = Number(servingsParam) || recipe.servings;
  const total = recipe.steps.length;
  const last = step === total - 1;

  const toggle = (i: number) =>
    setUsed(prev => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgBase, paddingTop: insets.top }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />

      <Row style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, justifyContent: 'space-between' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label>Cooking · serves {servings}</Label>
          <T size={16} weight="semibold" numberOfLines={1}>{recipe.title}</T>
        </View>
        <IconButton label="Close cooking mode" onPress={() => router.back()} icon={<Ionicons name="close" size={26} color={colors.textSecondary} />} />
      </Row>

      {/* progress bar */}
      <View style={{ height: 3, marginHorizontal: space.lg, backgroundColor: colors.borderSubtle, borderRadius: 2 }}>
        <View style={{ height: 3, width: `${((step + 1) / total) * 100}%`, backgroundColor: colors.accent, borderRadius: 2 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <Card>
          <Pressable onPress={() => setShowIngredients(s => !s)} accessibilityRole="button">
            <Row style={{ justifyContent: 'space-between' }}>
              <Label>Ingredients · {used.size}/{recipe.ingredients.length} used</Label>
              <Ionicons name={showIngredients ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
            </Row>
          </Pressable>
          {showIngredients
            ? recipe.ingredients.map((ing, i) => {
                const done = used.has(i);
                return (
                  <Pressable key={i} onPress={() => toggle(i)} accessibilityRole="checkbox" accessibilityState={{ checked: done }}>
                    <Row gap={space.md} style={{ minHeight: 36, opacity: done ? 0.45 : 1 }}>
                      <Checkbox checked={done} />
                      <T size={14} style={{ flex: 1, textDecorationLine: done ? 'line-through' : 'none' }}>
                        <T mono size={13} tone="accent">{[scaleAmount(ing.amount, recipe.servings, servings), ing.unit].filter(Boolean).join(' ')} </T>
                        {ing.name}
                      </T>
                    </Row>
                  </Pressable>
                );
              })
            : null}
        </Card>

        <View style={{ gap: space.md, paddingVertical: space.sm }}>
          <Label tone="accent">Step {step + 1} of {total}</Label>
          <T size={22} style={{ lineHeight: 32 }}>{recipe.steps[step].text}</T>
          <StepTimers text={recipe.steps[step].text} recipe={recipe.title} />
        </View>

        <Row style={{ flexWrap: 'wrap', justifyContent: 'center' }} gap={6}>
          {recipe.steps.map((_, i) => (
            <Pressable key={i} onPress={() => setStep(i)} hitSlop={6} accessibilityLabel={`Go to step ${i + 1}`}>
              <View
                style={{
                  width: i === step ? 22 : 8,
                  height: 8,
                  borderRadius: radius.pill,
                  backgroundColor: i === step ? colors.accent : i < step ? colors.accentGlow : colors.borderDefault,
                }}
              />
            </Pressable>
          ))}
        </Row>
      </ScrollView>

      <Row style={{ padding: space.lg, paddingBottom: insets.bottom + space.md }} gap={space.md}>
        <Button title="Back" onPress={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0} style={{ flex: 1, minHeight: 52 }} />
        <Button
          title={last ? 'Done' : 'Next'}
          variant="primary"
          onPress={() => (last ? router.back() : setStep(s => s + 1))}
          style={{ flex: 2, minHeight: 52 }}
        />
      </Row>
    </View>
  );
}
