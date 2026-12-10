import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView as RNWebView, type WebViewNavigation, type WebViewProps } from 'react-native-webview';

import { Button, IconButton, Input, Row } from '@/components/ui';
import { space } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

// react-native-webview's class generic doesn't resolve against React 19's
// types ("props: never"). Runtime is fine; recast, as SmartPan did.
type WebViewHandle = { goBack(): void; goForward(): void; reload(): void };
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebViewHandle> }>;

// Google blocks WebView traffic on its search results; DuckDuckGo doesn't.
const SEARCH_HOME = 'https://duckduckgo.com/';

const looksLikeUrl = (s: string) => /^https?:\/\//i.test(s) || /^[\w-]+(\.[\w-]+)+(\/|$|\?)/i.test(s);
function toTarget(input: string) {
  const t = input.trim();
  if (!t) return null;
  if (looksLikeUrl(t)) return t.startsWith('http') ? t : `https://${t}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(t)}`;
}

/** Minimal browser for finding a recipe; "Add this recipe" imports the current page. */
export function RecipeBrowser({ importing, onImport }: { importing: boolean; onImport: (url: string) => void }) {
  const { colors } = useTheme();
  const ref = useRef<WebViewHandle>(null);
  const [url, setUrl] = useState(SEARCH_HOME);
  const [address, setAddress] = useState('');
  const [nav, setNav] = useState({ back: false, forward: false, loading: false, current: SEARCH_HOME });

  const onNav = (s: WebViewNavigation) => {
    setNav({ back: s.canGoBack, forward: s.canGoForward, loading: s.loading, current: s.url });
    if (!s.loading) setAddress(s.url === SEARCH_HOME ? '' : s.url);
  };

  const onSearchPage = /duckduckgo\.com\/?(\?|$)/.test(nav.current);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Input
          value={address}
          onChangeText={setAddress}
          onSubmitEditing={() => {
            const t = toTarget(address);
            if (t) setUrl(t);
          }}
          placeholder="Search recipes or enter a website"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          selectTextOnFocus
        />
        <Row gap={space.xs}>
          <IconButton label="Back" disabled={!nav.back} onPress={() => ref.current?.goBack()} icon={<Ionicons name="chevron-back" size={22} color={colors.textSecondary} />} />
          <IconButton label="Forward" disabled={!nav.forward} onPress={() => ref.current?.goForward()} icon={<Ionicons name="chevron-forward" size={22} color={colors.textSecondary} />} />
          <IconButton
            label="Reload"
            onPress={() => ref.current?.reload()}
            icon={nav.loading ? <ActivityIndicator size="small" color={colors.textSecondary} /> : <Ionicons name="refresh" size={20} color={colors.textSecondary} />}
          />
          <Button
            title="Add this recipe"
            variant="primary"
            loading={importing}
            disabled={onSearchPage || nav.loading}
            onPress={() => onImport(nav.current)}
            style={{ flex: 1 }}
          />
        </Row>
      </View>
      <WebView
        ref={ref}
        source={{ uri: url }}
        onNavigationStateChange={onNav}
        style={{ flex: 1, backgroundColor: colors.bgBase }}
        setSupportMultipleWindows={false}
      />
    </View>
  );
}
