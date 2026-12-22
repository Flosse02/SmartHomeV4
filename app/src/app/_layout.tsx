import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from '@expo-google-fonts/geist';
import { GeistMono_400Regular, GeistMono_500Medium } from '@expo-google-fonts/geist-mono';
import { ThemeProvider, useTheme } from '@/theme/ThemeContext';
import { ServerProvider } from '@/net/ServerContext';
import { SocketProvider } from '@/net/SocketContext';
import { AlertHost } from '@/components/alert';
import { RecipesProvider } from '@/features/recipes/RecipesContext';
import { ShoppingProvider } from '@/features/shopping/ShoppingContext';
import { PetsProvider } from '@/features/pets/PetsContext';
import { NotesProvider } from '@/features/notes/NotesContext';
import { RemindersProvider } from '@/features/reminders/RemindersContext';
import { TimersProvider } from '@/features/timers/TimersContext';
import { TodosProvider } from '@/features/todos/TodosContext';
import { DevicesProvider } from '@/features/devices/DevicesContext';
import { WeatherProvider } from '@/features/home/weather';
import { fonts } from '@/theme/colors';

// Provider order matters: theme first (needed for first paint), then the
// server address, then the socket that depends on it. Feature providers
// (recipes, shopping, notes, pets, devices) slot in inside SocketProvider.
export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    GeistMono_400Regular,
    GeistMono_500Medium,
  });

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ServerProvider>
          <SocketProvider>
            <RecipesProvider>
              <ShoppingProvider>
                <NotesProvider>
                  <PetsProvider>
                    <DevicesProvider>
                      <WeatherProvider>
                        <TodosProvider>
                          <RemindersProvider>
                            <TimersProvider>{fontsLoaded ? <Navigator /> : <Blank />}</TimersProvider>
                          </RemindersProvider>
                        </TodosProvider>
                      </WeatherProvider>
                    </DevicesProvider>
                  </PetsProvider>
                </NotesProvider>
              </ShoppingProvider>
            </RecipesProvider>
          </SocketProvider>
        </ServerProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Blank() {
  const { colors } = useTheme();
  return <View style={{ flex: 1, backgroundColor: colors.bgBase }} />;
}

function Navigator() {
  const { colors, isDark } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bgBase },
          headerTintColor: colors.accent,
          headerTitleStyle: { fontFamily: fonts.sansSemiBold, color: colors.textPrimary },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bgBase },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="recipe/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="recipe/edit" options={{ title: 'Recipe', presentation: 'modal' }} />
        <Stack.Screen name="recipe/cook/[id]" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="pet/[id]" options={{ title: '' }} />
        <Stack.Screen name="pet/history" options={{ title: 'Care log' }} />
        <Stack.Screen name="pet/edit" options={{ title: 'Pet', presentation: 'modal' }} />
        <Stack.Screen name="pet/care" options={{ title: 'Care item', presentation: 'modal' }} />
        <Stack.Screen name="pet/schedule" options={{ title: 'Schedule', presentation: 'modal' }} />
        <Stack.Screen name="pet/log" options={{ title: 'Log entry', presentation: 'modal' }} />
        <Stack.Screen name="pet/entry/[id]" options={{ title: 'Log entry', presentation: 'modal' }} />
        <Stack.Screen name="slideshow" options={{ title: 'Slideshow' }} />
        <Stack.Screen name="scan" options={{ title: 'Scan QR code', presentation: 'modal' }} />
        <Stack.Screen name="pair" options={{ title: 'Connect', presentation: 'modal' }} />
        <Stack.Screen name="note/[id]" options={{ title: '' }} />
      </Stack>
      <AlertHost />
    </>
  );
}
