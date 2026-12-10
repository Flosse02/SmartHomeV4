import { View } from 'react-native';
import { useEyebrow } from './TopBar';
import { Row, T } from './ui';

/**
 * Top of every tab: big title and a small line under it on the left, the
 * tab's own actions (if any) on the right. `sub` is required and its line is
 * always kept, so every tab's header is the same height and whatever sits
 * under it (the search bars) lines up across tabs. `eyebrow` ("Cooking")
 * shows in the fixed TopBar above.
 */
export function TabHeader({ eyebrow, title, sub, right }: { eyebrow?: string; title: string; sub: string; right?: React.ReactNode }) {
  useEyebrow(eyebrow ?? '');
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 4 }}>
      <View style={{ gap: 2, flexShrink: 1 }}>
        <T size={26} weight="semibold" numberOfLines={1}>{title}</T>
        <T mono size={11} tone="secondary" numberOfLines={1}>{sub || ' '}</T>
      </View>
      {right ? <Row gap={4}>{right}</Row> : null}
    </Row>
  );
}
