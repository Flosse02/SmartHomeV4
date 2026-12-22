// App entry. Expo Router's usual entry, plus the Android home-screen widget's
// task handler, which must be registered at startup because Android can start
// the JS for the widget alone (app closed) to draw it or handle a tap.
import 'expo-router/entry';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { shoppingWidgetTask } from '@/features/shopping/widget/widgetTask';

// Defines the background fire danger check (expo-task-manager wants it at startup).
import '@/features/fire/fireTask';

registerWidgetTaskHandler(shoppingWidgetTask);
