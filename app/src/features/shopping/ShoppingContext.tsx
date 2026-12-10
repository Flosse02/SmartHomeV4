import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useSocket } from '@/net/SocketContext';
import { useTheme } from '@/theme/ThemeContext';
import { pushWidgetUpdate } from './widget/widgetSync';
import { IngredientInput, MANUAL_SOURCE, ShoppingItem, ShoppingNote, shoppingList } from './shoppingList';

type ShoppingContextType = {
  items: ShoppingItem[];
  loading: boolean;
  remaining: number;
  addIngredients: (ingredients: IngredientInput[], source: string) => Promise<void>;
  addItem: (item: IngredientInput) => Promise<void>;
  toggleChecked: (id: string) => Promise<void>;
  updateItem: (id: string, patch: Partial<Pick<ShoppingItem, 'name' | 'amount' | 'unit'>>) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  clearChecked: () => Promise<void>;
  clearAll: () => Promise<void>;
  refresh: () => Promise<void>;
};

const ShoppingContext = createContext<ShoppingContextType | null>(null);

export function ShoppingProvider({ children }: { children: React.ReactNode }) {
  const { subscribe, onConnect } = useSocket();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setItems(await shoppingList.getAll());
      setLoading(false);
      setItems(await shoppingList.sync());
    })();
  }, []);

  useEffect(() => onConnect(() => void shoppingList.sync().then(setItems)), [onConnect]);

  useEffect(
    () => subscribe('shopping_note_updated', (msg: { note: ShoppingNote }) => void shoppingList.applyRemote(msg.note).then(setItems)),
    [subscribe],
  );

  // Any change (here, from the dashboard, or a theme switch) redraws the home-screen widget.
  const { isDark } = useTheme();
  useEffect(() => {
    if (!loading) pushWidgetUpdate(items);
  }, [items, loading, isDark]);

  // Ticks on the widget write storage while the app is in the background;
  // re-read it when the app comes back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') shoppingList.getAll().then(setItems);
    });
    return () => sub.remove();
  }, []);

  const wrap = useCallback(
    <A extends unknown[]>(fn: (...a: A) => Promise<ShoppingItem[]>) =>
      async (...a: A) => setItems(await fn(...a)),
    [],
  );

  const value = useMemo<ShoppingContextType>(
    () => ({
      items,
      loading,
      remaining: items.filter(i => !i.checked).length,
      addIngredients: wrap(shoppingList.addIngredients),
      addItem: wrap((item: IngredientInput) => shoppingList.addIngredients([item], MANUAL_SOURCE)),
      toggleChecked: wrap(shoppingList.toggleChecked),
      updateItem: wrap(shoppingList.updateItem),
      removeItem: wrap(shoppingList.removeItem),
      clearChecked: wrap(shoppingList.clearChecked),
      clearAll: wrap(shoppingList.clearAll),
      refresh: wrap(shoppingList.sync),
    }),
    [items, loading, wrap],
  );

  return <ShoppingContext.Provider value={value}>{children}</ShoppingContext.Provider>;
}

export function useShopping() {
  const ctx = useContext(ShoppingContext);
  if (!ctx) throw new Error('useShopping must be used inside ShoppingProvider');
  return ctx;
}
