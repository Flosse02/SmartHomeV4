// The strip above every tab, fixed under the status bar: the focused tab's
// status line on the left ("Kitchen · 3 to get"), day/date and the current
// temperature in the centre, connection to the dashboard on the right. Tabs set their line through <TabHeader eyebrow>.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { isNight, useWeather, weatherLook } from '@/features/home/weather';
import { useSocket } from '@/net/SocketContext';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { Label, StatusDot, T } from './ui';

const EyebrowContext = createContext<(text: string) => void>(() => {});
const EyebrowValue = createContext('');

export function TopBarProvider({ children }: { children: React.ReactNode }) {
  const [eyebrow, setEyebrow] = useState('');
  return (
    <EyebrowContext.Provider value={setEyebrow}>
      <EyebrowValue.Provider value={eyebrow}>{children}</EyebrowValue.Provider>
    </EyebrowContext.Provider>
  );
}

/**
 * Show `text` in the bar while this screen is focused. Tabs stay mounted in
 * the background, so only the focused one may write (else a hidden tab's
 * update would overwrite the visible tab's line).
 */
export function useEyebrow(text: string) {
  const set = useContext(EyebrowContext);
  useFocusEffect(useCallback(() => set(text), [set, text]));
}

function useToday() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000); // only the date matters
    return () => clearInterval(id);
  }, []);
  return now;
}

export function TopBar() {
  const { colors } = useTheme();
  const eyebrow = useContext(EyebrowValue);
  const { weather: w, temp } = useWeather();
  const { status } = useSocket();
  const now = useToday();
  // Short date: the sides (status line, connection) need the room on narrow phones.
  const date = now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const look = w ? weatherLook(w.weatherCode, isNight(w, now)) : null;

  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: space.lg, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle, backgroundColor: colors.bgBase }}
    >
      {/* Equal-width sides keep the centre truly centred; the left truncates if it's long. */}
      <View style={{ flex: 1, paddingRight: space.sm }}>
        {eyebrow ? <Label numberOfLines={1}>{eyebrow}</Label> : null}
      </View>
      <View
        accessible
        accessibilityLabel={`${date}${w && look ? `, ${temp(w.temperature)} ${look.label}` : ''}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
      >
        <T mono size={12} tone="secondary">{date}</T>
        {w && look ? (
          <>
            <T mono size={12} tone="tertiary">·</T>
            <Ionicons name={look.icon} size={14} color={colors.accent} />
            <T mono size={12} weight="medium">{temp(w.temperature)}</T>
          </>
        ) : null}
      </View>
      <View style={{ flex: 1, alignItems: 'flex-end', paddingLeft: space.sm }}>
        <Pressable onPress={() => router.navigate('/settings')} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Dashboard connection: ${status}. Open settings`}>
          <StatusDot status={status} />
        </Pressable>
      </View>
    </View>
  );
}
