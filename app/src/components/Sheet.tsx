import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';
import { T } from './ui';

/** Bottom sheet modal with a title, scrollable body and a pinned footer. */
export function Sheet({ visible, onClose, title, children, footer }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={{ flex: 1, backgroundColor: colors.bgOverlay }} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={{
            maxHeight: '85%',
            backgroundColor: colors.bgSurface,
            borderTopLeftRadius: radius.card * 1.6,
            borderTopRightRadius: radius.card * 1.6,
            borderColor: colors.borderDefault,
            borderWidth: 1,
            borderBottomWidth: 0,
            paddingBottom: insets.bottom + space.md,
          }}
        >
          <View style={{ alignItems: 'center', paddingTop: space.sm }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.borderDefault }} />
          </View>
          <T size={17} weight="semibold" style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
            {title}
          </T>
          <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.sm }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
