// Home-screen shopping widget (Android). Drawn by react-native-android-widget,
// which turns these primitives into native RemoteViews — no normal RN views here.
// Same colours and fonts as the app (theme/colors.ts, Geist), so it reads as part of it.
import { FlexWidget, ListWidget, TextWidget, type ColorProp } from 'react-native-android-widget';
import { formatAmount } from '@/features/recipes/ingredients';
import type { Colors } from '@/theme/colors';
import type { ShoppingItem } from '../shoppingList';

// Font files copied in by the plugin (app.json); the family is the file name.
const MONO = 'GeistMono_400Regular';
const MONO_MEDIUM = 'GeistMono_500Medium';
const SANS = 'Geist_400Regular';
const SANS_SEMIBOLD = 'Geist_600SemiBold';

export const WIDGET_NAME = 'Shopping';

// Our palette is plain strings; the widget props want `#hex`/`rgba()` literal types.
const c = (v: string) => v as ColorProp;

/** `drawnAt` (set when built) makes the + link unique per draw, so a second tap is still a new request. */
export function ShoppingWidget({ items, colors, drawnAt }: { items: ShoppingItem[]; colors: Colors; drawnAt: number }) {
  const todo = items.filter(i => !i.checked);
  const ticked = items.length - todo.length;

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'smarthome://shopping' }}
      accessibilityLabel={`Shopping list, ${todo.length} to get`}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'column',
        backgroundColor: c(colors.bgSurface),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: c(colors.borderDefault),
        padding: 14,
      }}
    >
      {/* Header: label + title on the left, add button on the right */}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
          <TextWidget text="COOKING" style={{ fontSize: 9, letterSpacing: 0.15, color: c(colors.textSecondary), fontFamily: MONO }} />
          <TextWidget
            text={todo.length ? `Shopping · ${todo.length}` : 'Shopping'}
            style={{ fontSize: 17, color: c(colors.textPrimary), fontFamily: SANS_SEMIBOLD }}
          />
        </FlexWidget>
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: `smarthome://shopping?add=${drawnAt}` }}
          accessibilityLabel="Add an item"
          style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: c(colors.accent), alignItems: 'center', justifyContent: 'center' }}
        >
          <TextWidget text="+" style={{ fontSize: 22, color: '#ffffff', fontFamily: SANS }} />
        </FlexWidget>
      </FlexWidget>

      {todo.length === 0 ? (
        <FlexWidget style={{ width: 'match_parent', height: 'match_parent', alignItems: 'center', justifyContent: 'center' }}>
          <TextWidget text={ticked ? 'All in the basket' : 'The list is empty'} style={{ fontSize: 12, color: c(colors.textSecondary), fontFamily: MONO }} />
        </FlexWidget>
      ) : (
        <ListWidget style={{ width: 'match_parent', height: 'match_parent' }}>
          {todo.map(item => {
            const amount = formatAmount(item.amount, item.unit);
            return (
              <FlexWidget
                key={item.id}
                clickAction="TOGGLE_ITEM"
                clickActionData={{ id: item.id }}
                accessibilityLabel={`Tick off ${[amount, item.name].filter(Boolean).join(' ')}`}
                style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', paddingVertical: 7 }}
              >
                <FlexWidget
                  style={{ width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: c(colors.borderDefault), marginRight: 10 }}
                />
                {amount ? (
                  <TextWidget text={`${amount} `} style={{ fontSize: 13, color: c(colors.accent), fontFamily: MONO_MEDIUM }} maxLines={1} />
                ) : null}
                <TextWidget text={item.name} style={{ fontSize: 14, color: c(colors.textPrimary), fontFamily: SANS }} maxLines={1} truncate="END" />
              </FlexWidget>
            );
          })}
        </ListWidget>
      )}
    </FlexWidget>
  );
}
