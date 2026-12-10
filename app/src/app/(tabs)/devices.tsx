import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { TabHeader } from '@/components/TabHeader';
import { Card, Label, Row, Screen, T } from '@/components/ui';
import { CameraTile, isOff, LightCard, MediaCard, PeopleRow, SolarCard } from '@/features/devices/cards';
import { useDevices } from '@/features/devices/DevicesContext';
import type { HaDevice } from '@/features/devices/types';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

const MEDIA_ORDER: HaDevice['type'][] = ['speaker', 'speaker_group', 'tv', 'tablet', 'receiver'];

export default function DevicesScreen() {
  const { colors } = useTheme();
  const { devices, solar, configured, haConnected, loading, stale, refresh, call } = useDevices();
  const [refreshing, setRefreshing] = useState(false);

  const media = devices
    .filter(d => MEDIA_ORDER.includes(d.type))
    .sort((a, b) => Number(a.state === 'unavailable') - Number(b.state === 'unavailable') || MEDIA_ORDER.indexOf(a.type) - MEDIA_ORDER.indexOf(b.type));
  const lights = devices.filter(d => d.type === 'light');
  const cameras = devices.filter(d => d.type === 'camera');
  const people = devices.filter(d => d.type === 'person');

  const playing = media.filter(d => d.state === 'playing');
  const active = media.filter(d => !isOff(d));
  const anyLightOn = lights.some(l => l.state === 'on');
  const allMuted = active.length > 0 && active.every(d => d.muted);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh().finally(() => setRefreshing(false));
  };

  const lightsOn = lights.filter(l => l.state === 'on').length;
  const sub = [
    playing.length ? `${playing.length} playing` : null,
    lightsOn ? `${lightsOn} light${lightsOn === 1 ? '' : 's'} on` : null,
  ].filter(Boolean).join(' · ') || `${media.length + lights.length + cameras.length} device${media.length + lights.length + cameras.length === 1 ? '' : 's'}`;

  const quick: { icon: keyof typeof Ionicons.glyphMap; label: string; on: boolean; onPress: () => void; show: boolean }[] = [
    {
      icon: anyLightOn ? 'bulb' : 'bulb-outline',
      label: anyLightOn ? 'Lights off' : 'Lights on',
      on: anyLightOn,
      show: lights.length > 0,
      onPress: () => call('light', anyLightOn ? 'turn_off' : 'turn_on', lights.map(l => l.id), undefined, { state: anyLightOn ? 'off' : 'on' }),
    },
    {
      icon: 'pause',
      label: 'Pause all',
      on: playing.length > 0,
      show: media.length > 0,
      onPress: () => { if (playing.length) call('media_player', 'media_pause', playing.map(d => d.id), undefined, { state: 'paused' }); },
    },
    {
      icon: allMuted ? 'volume-mute' : 'volume-high-outline',
      label: allMuted ? 'Unmute all' : 'Mute all',
      on: allMuted,
      show: media.length > 0,
      onPress: () => { if (active.length) call('media_player', 'volume_mute', active.map(d => d.id), { is_volume_muted: !allMuted }, { muted: !allMuted }); },
    },
  ];

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} />}>
      <TabHeader eyebrow="Home" title="Devices" sub={sub} />

      {!configured ? (
        <Card>
          <T size={15} weight="medium">Home Assistant isn’t set up on the dashboard</T>
          <T size={13} tone="secondary">Add NEXT_PUBLIC_HA_URL and NEXT_PUBLIC_HA_TOKEN (or HA_URL / HA_TOKEN) to the dashboard’s .env.local and restart it.</T>
        </Card>
      ) : stale ? (
        <T mono size={11} tone="warning">Can’t reach the dashboard. Showing the last known state; controls won’t work until it’s back.</T>
      ) : !haConnected && !loading ? (
        <T mono size={11} tone="warning">The dashboard can’t reach Home Assistant right now.</T>
      ) : null}

      {configured && !loading && devices.length === 0 && !solar ? (
        <Card><T size={13} tone="secondary">{stale ? 'Pull down to retry.' : 'No lights, speakers, TVs or cameras found in Home Assistant.'}</T></Card>
      ) : null}

      {quick.some(q => q.show) ? (
        <Row gap={space.sm}>
          {quick.filter(q => q.show).map(q => (
            <Pressable
              key={q.label}
              onPress={q.onPress}
              accessibilityRole="button"
              accessibilityLabel={q.label}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 64,
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: q.on ? colors.accent : colors.borderDefault,
                backgroundColor: colors.bgSurface,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Ionicons name={q.icon} size={20} color={q.on ? colors.accent : colors.textSecondary} />
              <T mono size={10} tone={q.on ? 'accent' : 'secondary'}>{q.label}</T>
            </Pressable>
          ))}
        </Row>
      ) : null}

      {solar ? <SolarCard s={solar} /> : null}
      {people.length ? <PeopleRow people={people} /> : null}

      {media.length ? <Label style={{ marginTop: space.sm }}>Speakers and TVs</Label> : null}
      {media.map(d => <MediaCard key={d.id} d={d} all={devices} />)}

      {lights.length ? <Label style={{ marginTop: space.sm }}>Lights</Label> : null}
      {lights.map(d => <LightCard key={d.id} d={d} />)}

      {cameras.length ? (
        <>
          <Label style={{ marginTop: space.sm }}>Cameras</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            {cameras.map(d => <CameraTile key={d.id} d={d} />)}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
