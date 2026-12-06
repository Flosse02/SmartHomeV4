import { useState } from 'react';
import { Pressable } from 'react-native';
import { alert } from '@/components/alert';
import { Sheet } from '@/components/Sheet';
import { Button, Checkbox, Row, T } from '@/components/ui';
import { scaleAmount } from '@/features/recipes/ingredients';
import type { Recipe } from '@/features/recipes/types';
import { space } from '@/theme/colors';
import { useShopping } from './ShoppingContext';

/** Pick which of a recipe's ingredients go on the shopping list, scaled to `servings`. */
export function AddToListSheet({ recipe, servings, visible, onClose }: {
  recipe: Recipe;
  servings: number;
  visible: boolean;
  onClose: () => void;
}) {
  const { addIngredients } = useShopping();
  // Everything starts ticked; the sheet is remounted per open (see key below).
  const [selected, setSelected] = useState<Set<number>>(() => new Set(recipe.ingredients.map((_, i) => i)));

  const toggle = (i: number) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  const confirm = async () => {
    const items = recipe.ingredients
      .filter((ing, i) => selected.has(i) && ing.name.trim())
      .map(ing => ({
        name: ing.name,
        unit: ing.unit,
        amount: ing.amount != null ? (ing.amount * servings) / (recipe.servings || 1) : null,
      }));
    onClose();
    if (!items.length) return;
    await addIngredients(items, recipe.title);
    alert('Added to shopping list', `${items.length} ingredient${items.length === 1 ? '' : 's'} added.`);
  };

  const all = selected.size === recipe.ingredients.length;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Add to shopping list"
      footer={
        <Row>
          <Button title={all ? 'Select none' : 'Select all'} variant="ghost" onPress={() => setSelected(all ? new Set() : new Set(recipe.ingredients.map((_, i) => i)))} />
          <Button title={`Add ${selected.size}`} variant="primary" onPress={confirm} disabled={!selected.size} style={{ flex: 1 }} />
        </Row>
      }
    >
      <T mono size={11} tone="secondary">For {servings} serving{servings === 1 ? '' : 's'}</T>
      {recipe.ingredients.map((ing, i) => (
        <Pressable key={i} onPress={() => toggle(i)} accessibilityRole="checkbox" accessibilityState={{ checked: selected.has(i) }}>
          <Row gap={space.md} style={{ minHeight: 40 }}>
            <Checkbox checked={selected.has(i)} />
            <T size={14} style={{ flex: 1 }}>
              <T mono size={13} tone="accent">{[scaleAmount(ing.amount, recipe.servings, servings), ing.unit].filter(Boolean).join(' ')} </T>
              {ing.name}
            </T>
          </Row>
        </Pressable>
      ))}
    </Sheet>
  );
}
