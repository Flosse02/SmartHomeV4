// Cards for the Devices tab: media players, lights, cameras, solar, people.
// Look follows the dashboard's Home tab (src/pages/SmartHome.tsx): one card per
// device, mono state line, power pill on the right, controls underneath.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sheet } from '@/components/Sheet';
import { Slider } from '@/components/Slider';
import { Button, Card, Checkbox, Chip, IconButton, Label, Row, T } from '@/components/ui';
import { absoluteUrl } from '@/net/api';
import { radius, space, touch } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { useDevices } from './DevicesContext';
import { MP, type HaDevice, type SolarReading } from './types';

type IconName = keyof typeof Ionicons.glyphMap;

export const isOff = (d: HaDevice) => d.state === 'off' || d.state === 'unavailable' || d.state === 'standby';
const has = (d: HaDevice, bit: number) => ((d.features ?? 0) & bit) === bit;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

const MEDIA_ICON: Record<string, IconName> = {
  speaker: 'volume-medium-outline',
  speaker_group: 'albums-outline',
  tv: 'tv-outline',
  tablet: 'tablet-portrait-outline',
  receiver: 'game-controller-outline',
};

/** Star: pin this device to the Home screen's quick controls. */
function FavStar({ d }: { d: HaDevice }) {
  const { colors } = useTheme();
  const { favourites, toggleFavourite } = useDevices();
  const on = favourites.includes(d.id);
  return (
    <IconButton
      label={on ? `Unpin ${d.name} from Home` : `Pin ${d.name} to Home`}
      onPress={() => toggleFavourite(d.id)}
      icon={<Ionicons name={on ? 'star' : 'star-outline'} size={18} color={on ? colors.warning : colors.textTertiary} />}
    />
  );
}

/** On/off pill like the dashboard's .home-power-btn. */
function PowerPill({ on, onPress, disabled, label }: { on: boolean; onPress: () => void; disabled?: boolean; label: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled }}
      hitSlop={6}
      style={({ pressed }) => ({
        minHeight: 34,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: on ? colors.success : colors.borderDefault,
        backgroundColor: on ? `${colors.success}22` : 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name="power" size={14} color={on ? colors.success : colors.textSecondary} />
      <T mono size={11} style={{ color: on ? colors.success : colors.textSecondary }}>{on ? 'on' : 'off'}</T>
    </Pressable>
  );
}

function stateLabel(d: HaDevice) {
  if (d.state === 'unavailable') return 'Unavailable';
  if (isOff(d)) return 'Off';
  return cap(d.state) + (d.app && d.state !== 'idle' ? ` · ${d.app}` : '');
}

// ── Media players ────────────────────────────────────────────────────────────

export function MediaCard({ d, all }: { d: HaDevice; all: HaDevice[] }) {
  const { colors } = useTheme();
  const { call } = useDevices();
  const [vol, setVol] = useState<number | null>(null); // live value while dragging
  const [sheet, setSheet] = useState<'group' | 'source' | null>(null);
  const off = isOff(d);
  const unavailable = d.state === 'unavailable';
  const playing = d.state === 'playing';
  const volume = vol ?? d.volume ?? 0;
  const svc = (service: string, data?: Record<string, unknown>, optimistic?: Partial<HaDevice>) => call('media_player', service, d.id, data, optimistic);
  const art = absoluteUrl(d.art);
  const grouped = (d.members?.length ?? 0) > 1;
  const canGroup = has(d, MP.GROUPING) && d.type === 'speaker';

  return (
    <Card style={unavailable ? { opacity: 0.5 } : undefined}>
      <Row gap={space.md}>
        <Ionicons name={MEDIA_ICON[d.type] ?? 'radio-outline'} size={22} color={playing ? colors.accent : colors.textSecondary} />
        <View style={{ flex: 1 }}>
          <T size={15} weight="medium" numberOfLines={1}>{d.name}</T>
          <T mono size={11} tone={playing ? 'accent' : 'secondary'} numberOfLines={1}>{stateLabel(d)}</T>
        </View>
        <FavStar d={d} />
        {has(d, MP.TURN_ON) || has(d, MP.TURN_OFF) ? (
          <PowerPill
            on={!off}
            label={`${d.name} power`}
            disabled={unavailable}
            onPress={() => (off ? svc('turn_on', undefined, { state: 'on' }) : svc('turn_off', undefined, { state: 'off' }))}
          />
        ) : null}
      </Row>

      {!off && (d.title || d.artist) ? (
        <Row gap={space.md}>
          {art ? <Image source={{ uri: art }} style={{ width: 52, height: 52, borderRadius: radius.control, backgroundColor: colors.bgElevated }} contentFit="cover" transition={150} /> : null}
          <View style={{ flex: 1 }}>
            {d.title ? <T size={14} weight="medium" numberOfLines={1}>{d.title}</T> : null}
            {d.artist || d.album ? <T mono size={11} tone="secondary" numberOfLines={1}>{[d.artist, d.album].filter(Boolean).join(' · ')}</T> : null}
          </View>
        </Row>
      ) : null}

      {!off ? (
        <>
          <Row gap={space.xs} style={{ justifyContent: 'center' }}>
            {has(d, MP.PREVIOUS_TRACK) ? <IconButton label="Previous" onPress={() => svc('media_previous_track')} icon={<Ionicons name="play-skip-back" size={20} color={colors.textPrimary} />} /> : null}
            {has(d, MP.PAUSE) || has(d, MP.PLAY) ? (
              <Pressable
                onPress={() => (playing ? svc('media_pause', undefined, { state: 'paused' }) : svc('media_play', undefined, { state: 'playing' }))}
                accessibilityRole="button"
                accessibilityLabel={playing ? 'Pause' : 'Play'}
                style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1 })}
              >
                <Ionicons name={playing ? 'pause' : 'play'} size={24} color="#fff" />
              </Pressable>
            ) : null}
            {has(d, MP.NEXT_TRACK) ? <IconButton label="Next" onPress={() => svc('media_next_track')} icon={<Ionicons name="play-skip-forward" size={20} color={colors.textPrimary} />} /> : null}
          </Row>
          {has(d, MP.VOLUME_SET) ? (
            <Row gap={space.sm}>
              {has(d, MP.VOLUME_MUTE) ? (
                <IconButton
                  label={d.muted ? 'Unmute' : 'Mute'}
                  onPress={() => svc('volume_mute', { is_volume_muted: !d.muted }, { muted: !d.muted })}
                  icon={<Ionicons name={d.muted || volume === 0 ? 'volume-mute' : volume < 0.5 ? 'volume-low' : 'volume-high'} size={20} color={d.muted ? colors.error : colors.textSecondary} />}
                />
              ) : null}
              <View style={{ flex: 1 }}>
                <Slider
                  label={`${d.name} volume`}
                  value={d.muted ? 0 : volume}
                  onChange={setVol}
                  onCommit={v => { setVol(null); svc('volume_set', { volume_level: v }, { volume: v }); }}
                />
              </View>
              <T mono size={11} tone="secondary" style={{ width: 36, textAlign: 'right' }}>{Math.round(volume * 100)}%</T>
            </Row>
          ) : null}
        </>
      ) : null}

      {canGroup || (has(d, MP.SELECT_SOURCE) && d.sources?.length) ? (
        <Row>
          {canGroup ? (
            <Button
              title={grouped ? `Grouped (${d.members!.length})` : 'Group speakers'}
              icon={<Ionicons name="git-merge-outline" size={14} color={colors.accent} />}
              onPress={() => setSheet('group')}
              disabled={unavailable}
              style={{ minHeight: 34, paddingHorizontal: space.md }}
            />
          ) : null}
          {has(d, MP.SELECT_SOURCE) && d.sources?.length ? (
            <Button
              title={d.source ? `Source: ${d.source}` : 'Source'}
              onPress={() => setSheet('source')}
              disabled={off}
              style={{ minHeight: 34, paddingHorizontal: space.md, flexShrink: 1 }}
            />
          ) : null}
        </Row>
      ) : null}

      {sheet === 'group' ? <GroupSheet d={d} all={all} onClose={() => setSheet(null)} /> : null}
      {sheet === 'source' ? (
        <Sheet visible onClose={() => setSheet(null)} title={`${d.name} source`}>
          <Row style={{ flexWrap: 'wrap' }}>
            {d.sources!.map(s => (
              <Chip key={s} label={s} active={s === d.source} onPress={() => { svc('select_source', { source: s }, { source: s }); setSheet(null); }} />
            ))}
          </Row>
        </Sheet>
      ) : null}
    </Card>
  );
}

/** Pick which other speakers play along with this one (HA media_player.join / unjoin). */
function GroupSheet({ d, all, onClose }: { d: HaDevice; all: HaDevice[]; onClose: () => void }) {
  const { call } = useDevices();
  const others = all.filter(x => x.id !== d.id && x.type === 'speaker' && has(x, MP.GROUPING) && x.state !== 'unavailable');
  const [picked, setPicked] = useState<string[]>((d.members ?? []).filter(m => m !== d.id));
  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const current = (d.members ?? []).filter(m => m !== d.id);

  const apply = async () => {
    const leave = current.filter(m => !picked.includes(m));
    if (leave.length) await call('media_player', 'unjoin', leave);
    if (picked.length) await call('media_player', 'join', d.id, { group_members: picked });
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={`Play along with ${d.name}`} footer={<Button title="Apply" variant="primary" onPress={apply} />}>
      {others.length === 0 ? <T size={13} tone="secondary">No other speakers that support grouping.</T> : null}
      {others.map(o => (
        <Pressable key={o.id} onPress={() => toggle(o.id)} accessibilityRole="checkbox" accessibilityState={{ checked: picked.includes(o.id) }} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch }}>
          <Checkbox checked={picked.includes(o.id)} />
          <T size={14}>{o.name}</T>
        </Pressable>
      ))}
      <T mono size={11} tone="secondary">For Google Cast speakers, your Home Assistant speaker groups (like “All speakers”) are listed as their own cards.</T>
    </Sheet>
  );
}

// ── Lights ───────────────────────────────────────────────────────────────────

const COLORS: { name: string; rgb: [number, number, number] }[] = [
  { name: 'Red', rgb: [255, 60, 40] },
  { name: 'Orange', rgb: [255, 140, 20] },
  { name: 'Yellow', rgb: [255, 220, 60] },
  { name: 'Green', rgb: [60, 220, 90] },
  { name: 'Blue', rgb: [50, 110, 255] },
  { name: 'Purple', rgb: [170, 70, 255] },
  { name: 'Pink', rgb: [255, 90, 180] },
];

export function LightCard({ d }: { d: HaDevice }) {
  const { colors } = useTheme();
  const { call } = useDevices();
  const on = d.state === 'on';
  const unavailable = d.state === 'unavailable';
  const pct = d.brightness != null ? Math.max(1, Math.round((d.brightness / 255) * 100)) : 100;
  const [live, setLive] = useState<number | null>(null);
  const [liveK, setLiveK] = useState<number | null>(null);
  const minK = d.minK ?? 2000;
  const maxK = d.maxK ?? 6500;
  const lightOn = (data?: Record<string, unknown>, optimistic?: Partial<HaDevice>) => call('light', 'turn_on', d.id, data, { state: 'on', ...optimistic });

  return (
    <Card style={unavailable ? { opacity: 0.5 } : undefined}>
      <Row gap={space.md}>
        <Ionicons name={on ? 'bulb' : 'bulb-outline'} size={22} color={on ? colors.warning : colors.textSecondary} />
        <View style={{ flex: 1 }}>
          <T size={15} weight="medium" numberOfLines={1}>{d.name}</T>
          <T mono size={11} tone="secondary">{unavailable ? 'Unavailable' : on ? (d.dimmable ? `On · ${live ?? pct}%` : 'On') : 'Off'}</T>
        </View>
        <FavStar d={d} />
        <PowerPill on={on} label={`${d.name}`} disabled={unavailable} onPress={() => (on ? call('light', 'turn_off', d.id, undefined, { state: 'off' }) : lightOn())} />
      </Row>
      {on && d.dimmable ? (
        <Row gap={space.sm}>
          <Ionicons name="sunny-outline" size={16} color={colors.textSecondary} />
          <View style={{ flex: 1 }}>
            <Slider label={`${d.name} brightness`} min={1} max={100} step={1} value={pct} onChange={setLive} format={v => `${Math.round(v)}%`}
              onCommit={v => { setLive(null); lightOn({ brightness_pct: v }, { brightness: Math.round((v / 100) * 255) }); }} />
          </View>
        </Row>
      ) : null}
      {on && d.colorTemp ? (
        <View style={{ gap: 2 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T mono size={10} tone="secondary">Warm</T>
            <T mono size={10} tone="secondary">{liveK ?? d.colorTempK ? `${Math.round((liveK ?? d.colorTempK)! / 100) * 100} K` : ''}</T>
            <T mono size={10} tone="secondary">Cool</T>
          </Row>
          <Slider label={`${d.name} colour temperature`} min={minK} max={maxK} step={50} value={d.colorTempK ?? Math.round((minK + maxK) / 2)} onChange={setLiveK} format={v => `${Math.round(v)} kelvin`}
            onCommit={v => { setLiveK(null); lightOn({ color_temp_kelvin: v }, { colorTempK: v }); }} />
        </View>
      ) : null}
      {on && d.color ? (
        <Row style={{ flexWrap: 'wrap' }} gap={space.sm}>
          {COLORS.map(c => (
            <Pressable
              key={c.name}
              onPress={() => lightOn({ rgb_color: c.rgb }, { rgb: c.rgb })}
              accessibilityRole="button"
              accessibilityLabel={`${d.name} ${c.name}`}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: `rgb(${c.rgb.join(',')})`, borderWidth: 2, borderColor: d.rgb?.join() === c.rgb.join() ? colors.textPrimary : 'transparent' }}
            />
          ))}
        </Row>
      ) : null}
    </Card>
  );
}

// ── Cameras ──────────────────────────────────────────────────────────────────

/** A ticking number while the screen is focused (and `ms` > 0): append it to snapshot URLs. */
function useTick(ms: number) {
  const [tick, setTick] = useState(() => Date.now());
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => {
    if (!focused || !ms) return;
    const t = setInterval(() => setTick(Date.now()), ms);
    return () => clearInterval(t);
  }, [focused, ms]);
  return tick;
}

function Snapshot({ id, every, style }: { id: string; every: number; style: object }) {
  const { colors } = useTheme();
  const tick = useTick(every);
  const [shown, setShown] = useState<string | undefined>(undefined);
  const uri = absoluteUrl(`/api/ha/camera/${id}?t=${tick}`);
  // Keep the last good frame on screen while the next one loads, so it doesn't flash.
  return (
    <View style={[{ backgroundColor: colors.bgElevated, overflow: 'hidden' }, style]}>
      {shown ? <Image source={{ uri: shown }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="none" /> : null}
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="none" transition={0} onLoad={() => setShown(uri)} />
    </View>
  );
}

export function CameraTile({ d }: { d: HaDevice }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, minWidth: 150, gap: 4 }}>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={`${d.name}, open full screen`}>
        <Snapshot id={d.id} every={4000} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radius.control }} />
      </Pressable>
      <T mono size={11} tone="secondary" numberOfLines={1}>{d.name}{d.state === 'unavailable' ? ' · unavailable' : ''}</T>
      <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top, paddingBottom: insets.bottom, justifyContent: 'center' }}>
          {open ? <Snapshot id={d.id} every={1000} style={{ width: '100%', aspectRatio: 16 / 9 }} /> : null}
          <Row style={{ position: 'absolute', top: insets.top + space.sm, left: space.md, right: space.md, justifyContent: 'space-between' }}>
            <T size={15} weight="medium" style={{ color: '#fff' }}>{d.name}</T>
            <IconButton label="Close" onPress={() => setOpen(false)} icon={<Ionicons name="close" size={24} color="#fff" />} />
          </Row>
        </View>
      </Modal>
    </View>
  );
}

// ── Solar ────────────────────────────────────────────────────────────────────

const kw = (w: number) => (Math.abs(w) >= 1000 ? `${(w / 1000).toFixed(1)} kW` : `${Math.round(w)} W`);

export function SolarCard({ s }: { s: SolarReading }) {
  const exporting = s.gridExport > s.gridImport;
  const stat = (icon: IconName, label: string, value: string, sub?: string, tone?: 'success' | 'warning' | 'accent' | 'secondary') => (
    <View style={{ width: '50%', paddingVertical: space.sm, gap: 2 }}>
      <Row gap={6}><Ionicons name={icon} size={14} color="#999" /><Label>{label}</Label></Row>
      <T mono size={20} weight="medium" tone={tone ?? 'primary'}>{value}</T>
      {sub ? <T mono size={10} tone="secondary">{sub}</T> : null}
    </View>
  );
  return (
    <Card style={{ gap: 0 }}>
      <Label style={{ paddingBottom: space.xs }}>Solar</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {stat('sunny-outline', 'Solar', kw(s.pvPower), undefined, s.pvPower > 0 ? 'warning' : undefined)}
        {stat('home-outline', 'Home', kw(s.consumedPower))}
        {stat('battery-half-outline', 'Battery', `${Math.round(s.batterySoc)}%`, s.batteryCharging ? 'charging' : s.batteryDischarging ? 'discharging' : 'idle', s.batteryCharging ? 'success' : undefined)}
        {stat('flash-outline', exporting ? 'Exporting' : 'Grid', kw(exporting ? s.gridExport : s.gridImport), exporting ? 'to grid' : 'from grid', exporting ? 'success' : undefined)}
      </View>
    </Card>
  );
}

// ── People ───────────────────────────────────────────────────────────────────

export function PeopleRow({ people }: { people: HaDevice[] }) {
  const { colors } = useTheme();
  return (
    <Card style={{ gap: space.sm }}>
      <Label>Who’s home</Label>
      <Row style={{ flexWrap: 'wrap' }} gap={space.lg}>
        {people.map(p => {
          const home = p.state === 'home';
          const unknown = p.state === 'unknown' || p.state === 'unavailable';
          return (
            <Row key={p.id} gap={6}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: home ? colors.success : unknown ? colors.textTertiary : colors.warning }} />
              <T size={14}>{p.name}</T>
              <T mono size={11} tone="secondary">{unknown ? 'unknown' : home ? 'home' : p.state === 'not_home' ? 'away' : p.state}</T>
            </Row>
          );
        })}
      </Row>
    </Card>
  );
}
