// Keeping the home-screen widget in step with the list. Plain module: used by
// the app (ShoppingProvider) and by the headless widget task alike, so it reads
// the theme from storage instead of a hook.
import { createElement } from 'react';
import { Appearance, Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { AsyncStorage, KEYS } from '@/lib/storage';
import { dark, light } from '@/theme/colors';
import type { ShoppingItem } from '../shoppingList';
import { ShoppingWidget, WIDGET_NAME } from './ShoppingWidget';

/** Same rule as ThemeContext: saved mode, or follow the phone. */
export async function widgetColors() {
  const mode = await AsyncStorage.getItem(KEYS.themeMode);
  const isDark = mode === 'dark' || (mode !== 'light' && Appearance.getColorScheme() !== 'light');
  return isDark ? dark : light;
}

export async function buildWidget(items: ShoppingItem[]) {
  return createElement(ShoppingWidget, { items, colors: await widgetColors(), drawnAt: Date.now() });
}

/**
 * Redraw any placed widgets now. Fire-and-forget: a widget draw failing must
 * never surface as a shopping-list error (and does nothing if none are placed).
 */
export function pushWidgetUpdate(items: ShoppingItem[]) {
  if (Platform.OS !== 'android') return;
  requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => buildWidget(items) }).catch(e =>
    console.warn('[widget] update failed', e),
  );
}
