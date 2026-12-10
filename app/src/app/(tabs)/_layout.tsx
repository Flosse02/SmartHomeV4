import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TopBar, TopBarProvider } from '@/components/TopBar';
import { fonts } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

type IconName = keyof typeof Ionicons.glyphMap;

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'grid-outline', iconActive: 'grid' },
  { name: 'devices', title: 'Devices', icon: 'bulb-outline', iconActive: 'bulb' },
  { name: 'recipes', title: 'Recipes', icon: 'restaurant-outline', iconActive: 'restaurant' },
  { name: 'shopping', title: 'Lists', icon: 'list-outline', iconActive: 'list' },
  { name: 'pets', title: 'Pets', icon: 'paw-outline', iconActive: 'paw' },
  { name: 'settings', title: 'Settings', icon: 'settings-outline', iconActive: 'settings' },
];

export default function TabLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <TopBarProvider>
      {/* Status-bar gap + the shared bar sit outside the tabs, so they never scroll. */}
      <View style={{ flex: 1, backgroundColor: colors.bgBase, paddingTop: insets.top }}>
        <TopBar />
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: colors.accent,
            tabBarInactiveTintColor: colors.textSecondary,
            tabBarStyle: {
              backgroundColor: colors.bgSurface,
              borderTopColor: colors.borderSubtle,
              borderTopWidth: StyleSheet.hairlineWidth,
            },
            tabBarLabelStyle: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 0.5 },
            sceneStyle: { backgroundColor: colors.bgBase },
          }}
        >
          {TABS.map(t => (
            <Tabs.Screen
              key={t.name}
              name={t.name}
              options={{
                title: t.title,
                tabBarIcon: ({ color, focused, size }) => (
                  <Ionicons name={focused ? t.iconActive : t.icon} size={size - 2} color={color as string} />
                ),
              }}
            />
          ))}
        </Tabs>
      </View>
    </TopBarProvider>
  );
}
