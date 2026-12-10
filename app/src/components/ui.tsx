// Building blocks that carry the dashboard's look: thin borders, 10px cards,
// small uppercase mono labels, accent-coloured actions, 44px touch targets.
// Screens compose these instead of styling raw Views, so the look stays consistent.
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PressableProps, ScrollViewProps, StyleProp, TextInputProps, TextProps, TextStyle, ViewStyle } from 'react-native';
import { Colors, fonts, radius, space, touch } from '@/theme/colors';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import type { ConnectionStatus } from '@/net/SocketContext';

// ── Layout ───────────────────────────────────────────────────────────────────

/** Scrolling page body with the standard padding. Tab screens draw their own header;
 *  the tab layout already keeps them below the status bar. */
export function Screen({ children, contentContainerStyle, padTop = true, ...rest }: ScrollViewProps & { padTop?: boolean }) {
  const { colors } = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bgBase }}
      contentContainerStyle={[
        { padding: space.lg, paddingTop: padTop ? space.md : space.lg, paddingBottom: space.xl * 2, gap: space.md },
        contentContainerStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, onPress, accent }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accent?: boolean }) {
  const s = useStyles(makeStyles);
  const { colors } = useTheme();
  if (!onPress) return <View style={[s.card, accent && { borderColor: colors.accent }, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.card, (pressed || accent) && { borderColor: colors.accent }, style]}
    >
      {children}
    </Pressable>
  );
}

export function Row({ children, style, gap = space.sm }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/** Hairline divider, like the dashboard's border-subtle rules between rows. */
export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.borderSubtle }} />;
}

// ── Text ─────────────────────────────────────────────────────────────────────

type Tone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'error' | 'success' | 'warning';

function toneColor(c: Colors, tone: Tone) {
  switch (tone) {
    case 'secondary': return c.textSecondary;
    case 'tertiary': return c.textTertiary;
    case 'accent': return c.accent;
    case 'error': return c.error;
    case 'success': return c.success;
    case 'warning': return c.warning;
    default: return c.textPrimary;
  }
}

export function T({ tone = 'primary', mono, weight, size = 14, style, ...rest }: TextProps & { tone?: Tone; mono?: boolean; weight?: 'regular' | 'medium' | 'semibold'; size?: number }) {
  const { colors } = useTheme();
  const fontFamily = mono
    ? weight === 'regular' || !weight ? fonts.mono : fonts.monoMedium
    : weight === 'semibold' ? fonts.sansSemiBold : weight === 'medium' ? fonts.sansMedium : fonts.sans;
  return <Text style={[{ color: toneColor(colors, tone), fontFamily, fontSize: size }, style]} {...rest} />;
}

/** The dashboard's `.pets-label` / section label: tiny, uppercase, letter-spaced mono. */
export function Label({ children, style, tone = 'secondary', numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; tone?: Tone; numberOfLines?: number }) {
  return (
    <T mono size={10} tone={tone} numberOfLines={numberOfLines} style={[{ letterSpacing: 1.5, textTransform: 'uppercase' }, style]}>
      {children}
    </T>
  );
}

export function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <T size={24} weight="semibold">{children}</T>
      {sub ? <T size={12} tone="secondary" mono>{sub}</T> : null}
    </View>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <T mono size={12} tone="secondary" style={{ paddingVertical: space.sm }}>{children}</T>;
}

// ── Controls ─────────────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger';

export function Button({ title, onPress, variant = 'outline', icon, loading, disabled, style, ...rest }: Omit<PressableProps, 'style'> & {
  title?: string;
  variant?: ButtonVariant;
  icon?: React.ReactNode;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const fg = variant === 'primary' ? '#fff' : variant === 'danger' ? colors.error : colors.accent;
  const bg = variant === 'primary' ? colors.accent : 'transparent';
  const border = variant === 'primary' ? colors.accent : variant === 'danger' ? colors.error : variant === 'ghost' ? 'transparent' : colors.borderDefault;
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        {
          minHeight: touch,
          paddingHorizontal: space.lg,
          borderRadius: radius.control,
          borderWidth: 1,
          borderColor: border,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: off ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
      {...rest}
    >
      {loading ? <ActivityIndicator size="small" color={fg} /> : icon}
      {title ? <T mono size={12} weight="medium" style={{ color: fg }}>{title}</T> : null}
    </Pressable>
  );
}

export function Input({ label, style, containerStyle, ref, ...rest }: TextInputProps & { label?: string; containerStyle?: StyleProp<ViewStyle>; ref?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      {label ? <Label>{label}</Label> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={colors.textTertiary}
        style={[
          {
            minHeight: touch,
            paddingHorizontal: space.md,
            borderRadius: radius.control,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            backgroundColor: colors.bgElevated,
            color: colors.textPrimary,
            fontFamily: fonts.mono,
            fontSize: 14,
          },
          style,
        ]}
        {...rest}
      />
    </View>
  );
}

/** The one "add" control: filled accent square with a +. Tab headers and the shopping quick-add use it. */
export function AddButton({ onPress, label, disabled }: { onPress: () => void; label: string; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={4}
      style={({ pressed }) => ({
        width: touch,
        height: touch,
        borderRadius: radius.control,
        backgroundColor: colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
      })}
    >
      <Ionicons name="add" size={24} color="#fff" />
    </Pressable>
  );
}

/** Search box with a magnifier and a clear (×) button. */
export function SearchInput({ value, onChangeText, style, ref, ...rest }: Omit<TextInputProps, 'onChangeText'> & { value: string; onChangeText: (t: string) => void; ref?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          minHeight: touch,
          paddingLeft: space.md,
          borderRadius: radius.control,
          borderWidth: 1,
          borderColor: colors.borderDefault,
          backgroundColor: colors.bgElevated,
        },
        style as StyleProp<ViewStyle>,
      ]}
    >
      <Ionicons name="search" size={16} color={colors.textSecondary} />
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        returnKeyType="search"
        placeholderTextColor={colors.textTertiary}
        style={{ flex: 1, minHeight: touch, color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 14, paddingVertical: 0 }}
        {...rest}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Clear search" style={{ width: touch, height: touch, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
        </Pressable>
      ) : <View style={{ width: space.md }} />}
    </View>
  );
}

/**
 * The search row under a list tab's title (Recipes, Shopping, Pets): search box
 * with the tab's Add button on its right. One component so it sits and looks
 * the same on every tab.
 */
export function SearchBar({ onAdd, addLabel, ref, ...search }: Parameters<typeof SearchInput>[0] & { onAdd: () => void; addLabel: string }) {
  return (
    <Row gap={space.sm}>
      <SearchInput ref={ref} {...search} style={{ flex: 1 }} />
      <AddButton label={addLabel} onPress={onAdd} />
    </Row>
  );
}

/** Segmented picker, e.g. theme mode. */
export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  const { colors } = useTheme();
  return (
    <Row gap={0} style={{ borderWidth: 1, borderColor: colors.borderDefault, borderRadius: radius.control, overflow: 'hidden' }}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{ flex: 1, minHeight: touch, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.accent : 'transparent' }}
          >
            <T mono size={12} weight="medium" style={{ color: on ? '#fff' : colors.textSecondary }}>{o.label}</T>
          </Pressable>
        );
      })}
    </Row>
  );
}

// ── Status ───────────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  'no-server': 'No server',
  connecting: 'Connecting',
  online: 'Online',
  offline: 'Offline',
};

export function StatusDot({ status, showLabel = true }: { status: ConnectionStatus; showLabel?: boolean }) {
  const { colors } = useTheme();
  const color = status === 'online' ? colors.success : status === 'connecting' ? colors.warning : colors.error;
  return (
    <Row gap={6}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      {showLabel ? <T mono size={10} tone="secondary" style={{ letterSpacing: 1, textTransform: 'uppercase' }}>{STATUS_LABEL[status]}</T> : null}
    </Row>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    card: {
      padding: space.lg,
      gap: space.md,
      borderRadius: radius.card,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: c.borderDefault,
      backgroundColor: c.bgSurface,
    },
  });

// ── More controls ────────────────────────────────────────────────────────────

/** Filter/tag chip. */
export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        minHeight: onPress ? 34 : 24,
        paddingHorizontal: onPress ? space.md : space.sm,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: active ? colors.accent : colors.borderDefault,
        backgroundColor: active ? colors.accent : 'transparent',
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {icon}
      <T mono size={11} style={{ color: active ? '#fff' : colors.textSecondary }}>{label}</T>
    </Pressable>
  );
}

/** Square 44px icon button. */
export function IconButton({ icon, onPress, label, tone = 'secondary', filled, disabled }: {
  icon: React.ReactNode;
  onPress: () => void;
  label: string;
  tone?: 'secondary' | 'accent' | 'error';
  filled?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({
        width: touch,
        height: touch,
        borderRadius: radius.control,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? colors.bgOverlay : 'transparent',
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      {icon}
    </Pressable>
  );
}

export function Checkbox({ checked }: { checked: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 6,
        borderWidth: 1.5,
        borderColor: checked ? colors.accent : colors.borderDefault,
        backgroundColor: checked ? colors.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? <T size={13} weight="semibold" style={{ color: '#fff', lineHeight: 15 }}>✓</T> : null}
    </View>
  );
}

/** − value + stepper, e.g. servings. */
export function Stepper({ value, onChange, min = 1, label }: { value: number; onChange: (v: number) => void; min?: number; label: string }) {
  const { colors } = useTheme();
  const btn = (text: string, next: number, disabled: boolean) => (
    <Pressable
      onPress={() => onChange(next)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${text === '−' ? 'Fewer' : 'More'} ${label}`}
      style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}
    >
      <T size={18} tone="accent">{text}</T>
    </Pressable>
  );
  return (
    <Row gap={0} style={{ borderWidth: 1, borderColor: colors.borderDefault, borderRadius: radius.control }}>
      {btn('−', value - 1, value <= min)}
      <T mono size={13} style={{ minWidth: 28, textAlign: 'center' }}>{value}</T>
      {btn('+', value + 1, false)}
    </Row>
  );
}
