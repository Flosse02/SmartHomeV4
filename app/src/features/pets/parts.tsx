// Small building blocks for the Pets screens: avatar, key/value row, status
// dot, date + time pickers, photo/receipt strip. The date and time pickers are
// plain JS sheets (no native module), so they match the theme and need no rebuild.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton, Label, Row, T } from '@/components/ui';
import { absoluteUrl } from '@/net/api';
import { fonts, radius, space, touch } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { formatDate, formatTime, parseISO, STATUS_COLOR, toISO, today, type Attachment, type Pet, type Status } from './types';

// ── Avatar ───────────────────────────────────────────────────────────────────

export function Avatar({ pet, size = 56, status }: { pet: Pick<Pet, 'name' | 'photo'>; size?: number; status?: Status }) {
  const { colors } = useTheme();
  const uri = absoluteUrl(pet.photo);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: status ? colors[STATUS_COLOR[status]] : colors.borderDefault,
        backgroundColor: colors.bgElevated,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="disk" transition={150} />
      ) : (
        <T size={size * 0.4} weight="semibold" tone="secondary">{(pet.name || '?').charAt(0).toUpperCase()}</T>
      )}
    </View>
  );
}

// ── Rows ─────────────────────────────────────────────────────────────────────

/** Dashboard `.pets-kv`: muted key left, value right. */
export function KV({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', gap: space.md }}>
      <T mono size={11} tone="secondary">{k}</T>
      <T mono size={12} numberOfLines={1} style={[{ flexShrink: 1, textAlign: 'right' }, color ? { color } : null]}>{v}</T>
    </Row>
  );
}

export function Dot({ color }: { color: string }) {
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />;
}

/** A tappable list row with a left adornment, two lines of text, and a right side. */
export function ListRow({ left, title, sub, right, onPress, children }: {
  left?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ paddingVertical: space.sm, gap: space.sm }}>
      <Row gap={space.md} style={{ minHeight: 40 }}>
        {left}
        <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ flex: 1, gap: 2, opacity: pressed ? 0.6 : 1 })}>
          <T size={14} weight="medium" numberOfLines={2} style={onPress ? undefined : { color: colors.textPrimary }}>{title}</T>
          {sub ? <T mono size={11} tone="secondary" numberOfLines={2}>{sub}</T> : null}
        </Pressable>
        {right}
      </Row>
      {children}
    </View>
  );
}

/** The small outline buttons used on rows (Done, Book). */
export function RowButton({ title, onPress, primary }: { title: string; onPress: () => void; primary?: boolean }) {
  return <Button title={title} onPress={onPress} variant={primary ? 'primary' : 'outline'} style={{ minHeight: 36, paddingHorizontal: space.md }} />;
}

// ── Date + time pickers ──────────────────────────────────────────────────────

/** Tappable field showing a YYYY-MM-DD date; opens a month calendar. */
export function DateField({ label, value, onChange, min, clearable, placeholder = 'Pick a date' }: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
  clearable?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6, flex: 1 }}>
      {label ? <Label>{label}</Label> : null}
      <FieldButton icon="calendar-outline" text={value ? formatDate(value, true) : placeholder} empty={!value} onPress={() => setOpen(true)} />
      {open ? (
        <CalendarSheet
          value={value}
          min={min}
          title={label ?? 'Date'}
          onClose={() => setOpen(false)}
          onPick={v => { onChange(v); setOpen(false); }}
          onClear={clearable && value ? () => { onChange(''); setOpen(false); } : undefined}
        />
      ) : null}
    </View>
  );
}

function FieldButton({ icon, text, empty, onPress }: { icon: keyof typeof Ionicons.glyphMap; text: string; empty: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: touch,
        paddingHorizontal: space.md,
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: pressed ? colors.accent : colors.borderDefault,
        backgroundColor: colors.bgElevated,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
      })}
    >
      <Ionicons name={icon} size={16} color={colors.textSecondary} />
      <T mono size={14} tone={empty ? 'tertiary' : 'primary'} numberOfLines={1}>{text}</T>
    </Pressable>
  );
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function CalendarSheet({ value, min, title, onClose, onPick, onClear }: {
  value: string;
  min?: string;
  title: string;
  onClose: () => void;
  onPick: (v: string) => void;
  onClear?: () => void;
}) {
  const { colors } = useTheme();
  const start = parseISO(value || today());
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1));
  const now = today();

  const first = (month.getDay() + 6) % 7; // Monday first
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array<null>(first).fill(null),
    ...Array.from({ length: days }, (_, i) => toISO(new Date(month.getFullYear(), month.getMonth(), i + 1))),
  ];
  while (cells.length % 7) cells.push(null);
  const shift = (n: number) => setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <Sheet
      visible
      onClose={onClose}
      title={title}
      footer={
        <Row>
          {onClear ? <Button title="Clear" variant="ghost" onPress={onClear} /> : null}
          <View style={{ flex: 1 }} />
          <Button title="Today" onPress={() => onPick(now)} disabled={!!min && now < min} />
        </Row>
      }
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <IconButton label="Previous month" onPress={() => shift(-1)} icon={<Ionicons name="chevron-back" size={20} color={colors.accent} />} />
        <T size={15} weight="semibold">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</T>
        <IconButton label="Next month" onPress={() => shift(1)} icon={<Ionicons name="chevron-forward" size={20} color={colors.accent} />} />
      </Row>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS.map((d, i) => (
          <T key={i} mono size={10} tone="secondary" style={{ flex: 1, textAlign: 'center' }}>{d}</T>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={{ width: `${100 / 7}%`, height: touch }} />;
          const on = d === value;
          const off = !!min && d < min;
          return (
            <Pressable
              key={i}
              onPress={() => onPick(d)}
              disabled={off}
              accessibilityRole="button"
              accessibilityLabel={formatDate(d, true)}
              accessibilityState={{ selected: on, disabled: off }}
              style={{ width: `${100 / 7}%`, height: touch, alignItems: 'center', justifyContent: 'center' }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? colors.accent : 'transparent',
                  borderWidth: d === now && !on ? 1 : 0,
                  borderColor: colors.accent,
                  opacity: off ? 0.3 : 1,
                }}
              >
                <T mono size={13} style={{ color: on ? '#fff' : colors.textPrimary }}>{parseISO(d).getDate()}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

/** Tappable HH:MM field (optional) with an hour + minute grid. */
export function TimeField({ label, value, onChange }: { label?: string; value: string; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [h, setH] = useState(value ? value.slice(0, 2) : '09');
  const [m, setM] = useState(value ? value.slice(3, 5) : '00');
  const cell = (text: string, on: boolean, onPress: () => void, width: `${number}%`) => (
    <Pressable key={text} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ width, padding: 3 }}>
      <View style={{ minHeight: 38, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.accent : colors.borderSubtle, backgroundColor: on ? colors.accent : 'transparent' }}>
        <T mono size={13} style={{ color: on ? '#fff' : colors.textPrimary }}>{text}</T>
      </View>
    </Pressable>
  );
  return (
    <View style={{ gap: 6, flex: 1 }}>
      {label ? <Label>{label}</Label> : null}
      <FieldButton icon="time-outline" text={value ? formatTime(value) : 'No time'} empty={!value} onPress={() => setOpen(true)} />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={label ?? 'Time'}
        footer={
          <Row>
            {value ? <Button title="No time" variant="ghost" onPress={() => { onChange(''); setOpen(false); }} /> : null}
            <View style={{ flex: 1 }} />
            <Button title={`Set ${formatTime(`${h}:${m}`)}`} variant="primary" onPress={() => { onChange(`${h}:${m}`); setOpen(false); }} />
          </Row>
        }
      >
        <Label>Hour</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{HOURS.map(x => cell(x, x === h, () => setH(x), '16.66%'))}</View>
        <Label>Minute</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{MINUTES.map(x => cell(x, x === m, () => setM(x), '16.66%'))}</View>
      </Sheet>
    </View>
  );
}

// ── Photos and receipts ──────────────────────────────────────────────────────

/** Thumbnails; tap to view full screen; optional remove. `url` may be local (not uploaded yet). */
export function AttachmentStrip({ items, onRemove }: { items: Attachment[]; onRemove?: (id: string) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<Attachment | null>(null);
  if (!items.length) return null;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {items.map(a => (
          <View key={a.id} style={{ alignItems: 'center', gap: 4 }}>
            <Pressable onPress={() => setOpen(a)} accessibilityRole="imagebutton" accessibilityLabel={`Open ${a.kind}`}>
              <Image
                source={{ uri: absoluteUrl(a.url) }}
                style={{ width: 76, height: 76, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.borderDefault, backgroundColor: colors.bgElevated }}
                contentFit="cover"
                cachePolicy="disk"
              />
            </Pressable>
            <T mono size={10} tone="secondary">{a.kind === 'receipt' ? 'Receipt' : 'Photo'}</T>
            {onRemove ? (
              // Solid badge on the thumbnail's corner: readable on any photo, in light and dark mode.
              <Pressable
                onPress={() => onRemove(a.id)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${a.kind}`}
                hitSlop={10}
                style={({ pressed }) => ({
                  position: 'absolute',
                  top: -8,
                  right: -8,
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: pressed ? colors.error : 'rgba(0,0,0,0.75)',
                  borderWidth: 2,
                  borderColor: colors.bgSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                })}
              >
                <Ionicons name="close" size={15} color="#fff" />
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
      {open ? <Viewer uri={absoluteUrl(open.url)} label={open.kind === 'receipt' ? 'Receipt' : 'Photo'} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Viewer({ uri, label, onClose }: { uri?: string; label: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} accessibilityLabel={`Close ${label}`} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" />
        <T mono size={11} style={{ color: '#fff', textAlign: 'center', padding: space.md, fontFamily: fonts.mono }}>{label} · tap to close</T>
      </Pressable>
    </Modal>
  );
}
