// Runs headless (app may be closed) when Android asks the widget to draw or
// when an item on it is tapped. Registered in index.ts.
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { loadSavedServer } from '@/net/ServerContext';
import { shoppingList } from '../shoppingList';
import { buildWidget } from './widgetSync';

export async function shoppingWidgetTask(props: WidgetTaskHandlerProps) {
  // No React tree here, so the API base URL isn't set yet: load the saved
  // server so ticks are sent to the dashboard straight away.
  await loadSavedServer();

  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_RESIZED':
      props.renderWidget(await buildWidget(await shoppingList.getAll()));
      break;

    case 'WIDGET_UPDATE':
      // Periodic refresh (every 30 min): draw what we have, then pick up dashboard edits.
      props.renderWidget(await buildWidget(await shoppingList.getAll()));
      props.renderWidget(await buildWidget(await shoppingList.sync()));
      break;

    case 'WIDGET_CLICK':
      if (props.clickAction === 'TOGGLE_ITEM' && typeof props.clickActionData?.id === 'string') {
        // Draw the tick at once; the PUT to the dashboard happens inside toggleChecked.
        props.renderWidget(await buildWidget(await shoppingList.toggleChecked(props.clickActionData.id)));
      }
      break;

    case 'WIDGET_DELETED':
      break;
  }
}
