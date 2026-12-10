// Plain-JS slider (no native module): drag or tap the track. `onChange` fires
// while dragging (update the label), `onCommit` once on release (send to the
// server), so a drag doesn't flood Home Assistant with commands.
import { useRef, useState } from 'react';
import { View } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { useTheme } from '@/theme/ThemeContext';

export function Slider({ value, onChange, onCommit, min = 0, max = 1, step = 0.01, disabled, label, trackColor, format }: {
  value: number;
  onChange?: (v: number) => void;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  label: string;
  /** Background of the track, e.g. a warm→cool gradient stand-in colour. */
  trackColor?: string;
  format?: (v: number) => string;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? value;
  const frac = max > min ? (Math.min(max, Math.max(min, shown)) - min) / (max - min) : 0;

  // Where the finger went down: track-relative x and screen x, so moves can be
  // measured against the screen (locationX jumps when the finger leaves the track).
  const origin = useRef({ x: 0, pageX: 0 });

  const valueAt = (x: number) => {
    const f = width ? Math.min(1, Math.max(0, x / width)) : 0;
    const raw = min + f * (max - min);
    return Math.min(max, Math.max(min, Math.round(raw / step) * step));
  };
  const xOf = (e: GestureResponderEvent) => origin.current.x + (e.nativeEvent.pageX - origin.current.pageX);

  const touch = {
    onStartShouldSetResponder: () => !disabled,
    onMoveShouldSetResponder: () => !disabled,
    onResponderTerminationRequest: () => false, // don't let the ScrollView steal a drag
    onResponderGrant: (e: GestureResponderEvent) => {
      origin.current = { x: e.nativeEvent.locationX, pageX: e.nativeEvent.pageX };
      const v = valueAt(origin.current.x);
      setDrag(v);
      onChange?.(v);
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const v = valueAt(xOf(e));
      setDrag(v);
      onChange?.(v);
    },
    onResponderRelease: (e: GestureResponderEvent) => {
      const v = valueAt(xOf(e));
      setDrag(null);
      onCommit(v);
    },
    onResponderTerminate: () => setDrag(null),
  };

  const nudge = (dir: 1 | -1) => {
    const span = max - min;
    const v = Math.min(max, Math.max(min, value + dir * Math.max(step, span / 10)));
    onCommit(v);
  };

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      {...touch}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: format ? format(shown) : `${Math.round(frac * 100)}%` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={{ height: 36, justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}
    >
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: trackColor ?? colors.bgElevated, overflow: 'hidden' }}>
        {!trackColor ? <View style={{ width: `${frac * 100}%`, height: '100%', backgroundColor: colors.accent }} /> : null}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: Math.max(0, frac * width - 11),
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: '#fff',
          borderWidth: 2,
          borderColor: colors.accent,
        }}
      />
    </View>
  );
}
