import AsyncStorage from '@react-native-async-storage/async-storage';

// Every AsyncStorage key the app uses lives here, so nothing collides and a
// future "reset this phone" can find them all.
export const KEYS = {
  serverHost: 'smarthome_host',
  serverPort: 'smarthome_port',
  themeMode: 'smarthome_theme_mode',
  recipes: 'recipes_cache',
  recipePrefs: 'recipe_prefs',
  shoppingList: 'shopping_list',
  pets: 'pets_cache',
  petsOutbox: 'pets_outbox',
  devices: 'devices_cache',
  deviceFavourites: 'device_favourites',
  weather: 'weather_cache',
  bins: 'bins_cache',
  fireDanger: 'fire_danger_cache',
  notes: 'notes_cache',
  notesOutbox: 'notes_outbox',
  reminderPrefs: 'reminder_prefs',
  fireAlerted: 'fire_alerted',
  weatherWarnings: 'weather_warnings_cache',
  warningsAlerted: 'warnings_alerted',
  timers: 'timers_cache',
  todos: 'todos_cache',
  todosOutbox: 'todos_outbox',
  todoMe: 'todo_me',
  lastSync: 'last_sync',
} as const;

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function setJSON(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export { AsyncStorage };
