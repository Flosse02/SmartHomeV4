// Home screen cards. Each is a summary that taps through to its tab.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Card, IconButton, Label, Row, T } from '@/components/ui';
import { isOff } from '@/features/devices/cards';
import { useDevices } from '@/features/devices/DevicesContext';
import { MP, type HaDevice } from '@/features/devices/types';
import { derive } from '@/features/pets/derive';
import { usePets } from '@/features/pets/PetsContext';
import { relativeDays, SOON_DAYS } from '@/features/pets/types';
import { useShopping } from '@/features/shopping/ShoppingContext';
import { absoluteUrl } from '@/net/api';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { binColor, binLabel, startOfDay, upcomingBinDays, useBins, type Bin } from './bins';
import { banLabel, localDate, ratingColors, useFireDanger, type FireRating } from './fireDanger';
import { isNight, useWeather, weatherLook } from './weather';
import { useWeatherWarnings } from './weatherWarnings';

const has = (d: HaDevice, bit: number) => ((d.features ?? 0) & bit) === bit;

/**
 * One line for under the Home greeting: only the things that need doing soon,
 * e.g. "Bins out tonight · 2 pet tasks due". "All caught up" when nothing is.
 */
export function useAttention(now: Date): string {
  const bins = useBins();
  const { db } = usePets();
  const parts: string[] = [];

  const next = upcomingBinDays(bins, now, 1)[0];
  if (next) {
    const diff = Math.round((next.date.getTime() - startOfDay(now).getTime()) / 86400000);
    if (diff === 0) parts.push('Bins today');
    else if (diff === 1) parts.push('Bins out tonight');
  }

  const due = derive(db).dueItems.filter(t => t.days <= 0); // overdue or due today
  if (due.length) parts.push(`${due.length} pet task${due.length === 1 ? '' : 's'} due`);

  return parts.join(' · ') || 'All caught up';
}

// ── Weather ──────────────────────────────────────────────────────────────────

export function WeatherCard() {
  const { colors } = useTheme();
  const { weather: w, temp } = useWeather();
  if (!w) return null;
  const now = new Date();
  const look = weatherLook(w.weatherCode, isNight(w));
  const hi = w.daily?.temperature_2m_max?.[0];
  const lo = w.daily?.temperature_2m_min?.[0];
  const rain = w.daily?.precipitation_probability_max?.[0];

  // Next 12 hours, every 3 h, from the hour after now.
  const hours = (w.hourly?.time ?? [])
    .map((t, i) => ({ t: new Date(t), temp: w.hourly?.temperature_2m?.[i], code: w.hourly?.weather_code?.[i] ?? 0 }))
    .filter(h => h.t > now)
    .filter((_, i) => i % 3 === 0)
    .slice(0, 4);

  return (
    <Card>
      <Row gap={space.lg}>
        <Ionicons name={look.icon} size={44} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Row gap={space.sm} style={{ alignItems: 'baseline' }}>
            <T mono size={34} weight="medium">{temp(w.temperature)}</T>
            <T size={14} tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>{look.label}</T>
          </Row>
          <T mono size={11} tone="secondary" numberOfLines={1}>
            {[hi != null && lo != null ? `H ${temp(hi)} L ${temp(lo)}` : null, `feels ${temp(w.feelsLike)}`, rain != null ? `${rain}% rain` : null].filter(Boolean).join(' · ')}
          </T>
        </View>
      </Row>
      {hours.length ? (
        <Row style={{ justifyContent: 'space-between' }}>
          {hours.map(h => (
            <View key={h.t.toISOString()} style={{ alignItems: 'center', gap: 2, flex: 1 }}>
              <T mono size={10} tone="secondary">{h.t.toLocaleTimeString([], { hour: 'numeric' })}</T>
              <Ionicons name={weatherLook(h.code, h.t.getHours() >= 19 || h.t.getHours() < 6).icon} size={16} color={colors.textSecondary} />
              <T mono size={12}>{temp(h.temp)}</T>
            </View>
          ))}
        </Row>
      ) : null}
      <T mono size={10} tone="tertiary" numberOfLines={1}>{w.location}{w.stale ? ' · not updated recently' : ''}</T>
    </Card>
  );
}

// ── Fire danger ──────────────────────────────────────────────────────────────

function RatingBadge({ rating }: { rating: FireRating | null }) {
  const { colors } = useTheme();
  const c = ratingColors(rating);
  return (
    <View style={{ paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: 4, backgroundColor: c?.bg ?? colors.bgElevated }}>
      <T mono size={13} weight="semibold" style={{ color: c?.fg ?? colors.textSecondary, letterSpacing: 1, textTransform: 'uppercase' }}>
        {rating ?? 'No rating'}
      </T>
    </View>
  );
}

/**
 * Today's fire danger rating (+ tomorrow's) and any ban in force, for the area
 * chosen in the dashboard's Settings. Hidden until that area is set.
 */
export function FireDangerCard() {
  const { colors } = useTheme();
  const f = useFireDanger();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick(n => n + 1), 60_000); // notice when a cached status goes out of date
    return () => clearInterval(t);
  }, []);

  if (!f?.configured) return null;
  // A status cached from an earlier day (phone offline overnight) mustn't show yesterday's ban as today's.
  const current = f.today.date === localDate();
  const bans = current ? f.bans : [];
  const where = [f.district, f.council.replace(/^(City|Shire|Town) of /, '')].filter(Boolean).join(' · ');

  return (
    <Card style={bans.length ? { borderColor: colors.error } : undefined}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: space.sm }}>
        <Row gap={space.sm}>
          <Label>Fire danger</Label>
          {current ? (
            <RatingBadge rating={f.today.rating} />
          ) : (
            <T mono size={11} tone="secondary">Waiting for today&apos;s rating</T>
          )}
        </Row>
        {current && f.tomorrow.rating ? (
          <Row gap={space.sm}>
            <Label>Tomorrow</Label>
            <RatingBadge rating={f.tomorrow.rating} />
          </Row>
        ) : null}
      </Row>
      {bans.length ? (
        bans.map((b, i) => (
          <T key={`${b.kind}-${i}`} size={16} weight="semibold" tone="error" style={{ textTransform: 'uppercase', letterSpacing: 0.5, alignSelf: 'center' }}>
            {banLabel(b.kind)}
            {b.kind !== 'catastrophic' && b.detail && b.detail.toLowerCase() !== 'all day' ? ` · ${b.detail}` : ''}
          </T>
        ))
      ) : current ? (
        <T mono size={12} tone="secondary">No bans</T>
      ) : null}
      {current && f.upcomingBans.length ? (
        <T mono size={12} tone="error" weight="semibold">Total Fire Ban tomorrow</T>
      ) : null}
      <T mono size={10} tone="tertiary" numberOfLines={1} style={{ alignSelf: 'center' }}>
        {where}{f.error ? ' · feed unavailable' : ''}
      </T>
    </Card>
  );
}

// ── Pets + Shopping ──────────────────────────────────────────────────────────

export function PetsHalf() {
  const { db, day } = usePets();
  void day; // re-render at midnight
  const d = derive(db);
  const overdue = d.dueItems.filter(t => t.days < 0);
  const soon = d.dueItems.filter(t => t.days >= 0 && t.days <= SOON_DAYS);
  const first = d.dueItems[0];
  return (
    <Card style={{ flex: 1 }} onPress={() => router.push('/pets')}>
      <Label>Pets</Label>
      {db.pets.length === 0 ? (
        <T mono size={12} tone="secondary">No pets yet</T>
      ) : overdue.length ? (
        <>
          <T size={22} weight="semibold" tone="error">{overdue.length}</T>
          <T mono size={11} tone="secondary">overdue</T>
        </>
      ) : (
        <>
          <T size={22} weight="semibold" tone={soon.length ? 'warning' : 'success'}>{soon.length}</T>
          <T mono size={11} tone="secondary">due in {SOON_DAYS} days</T>
        </>
      )}
      {first ? <T mono size={10} tone="secondary" numberOfLines={2}>{first.pet.name} · {first.item.label}, {relativeDays(first.days)}</T> : null}
    </Card>
  );
}

export function ShoppingHalf() {
  const { remaining, items } = useShopping();
  const next = items.filter(i => !i.checked).slice(0, 2).map(i => i.name).join(', ');
  return (
    <Card style={{ flex: 1 }} onPress={() => router.push('/shopping')}>
      <Label>Shopping</Label>
      <T size={22} weight="semibold">{remaining}</T>
      <T mono size={11} tone="secondary">{remaining === 1 ? 'item to get' : 'items to get'}</T>
      {next ? <T mono size={10} tone="secondary" numberOfLines={2}>{next}{remaining > 2 ? '…' : ''}</T> : null}
    </Card>
  );
}

// ── Bins ─────────────────────────────────────────────────────────────────────

function BinDot({ bin, size = 10 }: { bin: Bin; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: binColor(bin) }} />;
}

/** The next bin day and which bins go out. Hidden until bins are set up on the dashboard. */
export function BinsCard() {
  const { colors } = useTheme();
  const bins = useBins();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick(n => n + 1), 60_000); // roll over at midnight
    return () => clearInterval(t);
  }, []);

  const next = upcomingBinDays(bins, new Date(), 1)[0];
  if (!next) return null;
  const diff = Math.round((next.date.getTime() - startOfDay(new Date()).getTime()) / 86400000);
  const weekday = (d: Date) => d.toLocaleDateString([], { weekday: 'long' });
  const short = (d: Date) => d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  // Same wording as the dashboard's sleep screen.
  const when = diff === 0 ? 'Bins today' : diff === 1 ? 'Bins out tonight' : `Next bins · ${weekday(next.date)}`;
  const soon = diff <= 1;

  return (
    <Card accent={soon}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label tone={soon ? 'accent' : 'secondary'}>{when}</Label>
        <T mono size={11} tone="secondary">{diff > 1 ? `in ${diff} days` : short(next.date)}</T>
      </Row>
      <Row gap={space.md} style={{ flexWrap: 'wrap' }}>
        {next.bins.map(b => (
          <Row key={b.id} gap={space.sm} style={{ paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderSubtle }}>
            <BinDot bin={b} size={12} />
            <T size={15} weight="medium">{binLabel(b)}</T>
          </Row>
        ))}
      </Row>
    </Card>
  );
}

// ── Now playing ──────────────────────────────────────────────────────────────

export function NowPlaying() {
  const { colors } = useTheme();
  const { devices, call } = useDevices();
  // Something actually playing beats something paused.
  const d = devices.find(x => x.state === 'playing' && (x.title || x.artist)) ?? devices.find(x => x.state === 'paused' && (x.title || x.artist));
  if (!d) return null;
  const playing = d.state === 'playing';
  const art = absoluteUrl(d.art);
  const svc = (s: string, optimistic?: Partial<HaDevice>) => call('media_player', s, d.id, undefined, optimistic);
  return (
    <Card onPress={() => router.push('/devices')}>
      <Label>Now playing · {d.name}</Label>
      <Row gap={space.md}>
        {art ? <Image source={{ uri: art }} style={{ width: 56, height: 56, borderRadius: radius.control, backgroundColor: colors.bgElevated }} contentFit="cover" transition={150} /> : null}
        <View style={{ flex: 1 }}>
          <T size={15} weight="medium" numberOfLines={1}>{d.title ?? d.app ?? 'Playing'}</T>
          {d.artist ? <T mono size={11} tone="secondary" numberOfLines={1}>{d.artist}</T> : null}
        </View>
        {has(d, MP.PREVIOUS_TRACK) ? <IconButton label="Previous" onPress={() => svc('media_previous_track')} icon={<Ionicons name="play-skip-back" size={18} color={colors.textPrimary} />} /> : null}
        <IconButton
          label={playing ? 'Pause' : 'Play'}
          filled
          onPress={() => (playing ? svc('media_pause', { state: 'paused' }) : svc('media_play', { state: 'playing' }))}
          icon={<Ionicons name={playing ? 'pause' : 'play'} size={20} color={colors.accent} />}
        />
        {has(d, MP.NEXT_TRACK) ? <IconButton label="Next" onPress={() => svc('media_next_track')} icon={<Ionicons name="play-skip-forward" size={18} color={colors.textPrimary} />} /> : null}
      </Row>
    </Card>
  );
}

// ── Quick controls ───────────────────────────────────────────────────────────

const MEDIA = ['speaker', 'speaker_group', 'tv', 'tablet', 'receiver'];

export function QuickControls() {
  const { colors } = useTheme();
  const { devices, favourites, call, configured } = useDevices();
  if (!configured) return null;
  const starred = favourites.map(id => devices.find(d => d.id === id)).filter((d): d is HaDevice => !!d);
  // Until something is starred: lights first, then speakers/TVs that are reachable.
  const tiles = starred.length
    ? starred
    : [...devices.filter(d => d.type === 'light'), ...devices.filter(d => MEDIA.includes(d.type) && d.state !== 'unavailable')].slice(0, 4);
  if (!tiles.length) return null;

  const tap = (d: HaDevice) => {
    if (d.type === 'light') {
      const on = d.state === 'on';
      call('light', on ? 'turn_off' : 'turn_on', d.id, undefined, { state: on ? 'off' : 'on' });
    } else if (isOff(d)) {
      if (has(d, MP.TURN_ON)) call('media_player', 'turn_on', d.id, undefined, { state: 'on' });
    } else if (d.state === 'playing') {
      call('media_player', 'media_pause', d.id, undefined, { state: 'paused' });
    } else if (has(d, MP.PLAY)) {
      call('media_player', 'media_play', d.id, undefined, { state: 'playing' });
    } else if (has(d, MP.TURN_OFF)) {
      call('media_player', 'turn_off', d.id, undefined, { state: 'off' });
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label>Quick controls</Label>
        <Pressable onPress={() => router.push('/devices')} hitSlop={8}><T mono size={11} tone="accent">All devices</T></Pressable>
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {tiles.map(d => {
          const light = d.type === 'light';
          const active = light ? d.state === 'on' : d.state === 'playing';
          const lit = light ? active : !isOff(d);
          const icon: keyof typeof Ionicons.glyphMap = light
            ? (active ? 'bulb' : 'bulb-outline')
            : isOff(d) ? 'power' : active ? 'pause' : 'play';
          const status = d.state === 'unavailable' ? 'Unavailable' : light ? (active ? 'On' : 'Off') : isOff(d) ? 'Off' : d.title ?? d.state;
          return (
            <Pressable
              key={d.id}
              onPress={() => tap(d)}
              onLongPress={() => router.push('/devices')}
              disabled={d.state === 'unavailable'}
              accessibilityRole="button"
              accessibilityLabel={`${d.name}, ${status}`}
              accessibilityHint="Long press to open Devices"
              style={({ pressed }) => ({
                width: '48.5%',
                minHeight: 64,
                padding: space.md,
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: lit ? (light ? colors.warning : colors.accent) : colors.borderDefault,
                backgroundColor: colors.bgSurface,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                opacity: d.state === 'unavailable' ? 0.4 : pressed ? 0.7 : 1,
              })}
            >
              <Ionicons name={icon} size={20} color={lit ? (light ? colors.warning : colors.accent) : colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <T size={13} weight="medium" numberOfLines={1}>{d.name}</T>
                <T mono size={10} tone="secondary" numberOfLines={1}>{status}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
      {!starred.length ? <T mono size={10} tone="tertiary">Tap ☆ on a device in Devices to pin it here.</T> : null}
    </View>
  );
}

// ── Weather warnings ─────────────────────────────────────────────────────────

/** Bureau of Meteorology warnings near the home (the dashboard decides what's near). Hidden when there are none. */
export function WarningsCard() {
  const { colors } = useTheme();
  const w = useWeatherWarnings();
  const near = w?.configured ? w.warnings.filter(x => x.near) : [];
  if (!near.length) return null;
  const alert = near.some(x => x.alert);
  return (
    <Card style={{ borderColor: alert ? colors.error : colors.warning }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label>Weather warnings</Label>
        <T mono size={10} tone="tertiary">Bureau of Meteorology</T>
      </Row>
      {near.slice(0, 4).map(x => (
        <Pressable key={x.id} disabled={!x.url} onPress={() => x.url && void Linking.openURL(x.url)} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', minHeight: 44, paddingVertical: 4 }}>
          <View style={{ flex: 1 }}>
            <T size={14} weight="semibold" tone={x.alert ? 'error' : 'primary'}>{x.title}</T>
            {x.issued ? <T mono size={10} tone="secondary">{new Date(x.issued).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}{x.url ? ' · tap for details' : ''}</T> : null}
          </View>
        </Pressable>
      ))}
      {near.length > 4 ? <T mono size={11} tone="secondary">+{near.length - 4} more on the dashboard</T> : null}
    </Card>
  );
}
