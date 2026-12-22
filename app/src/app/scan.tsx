// Scan the dashboard's pairing QR code (its Settings → Phone app → Show QR code). The code
// holds http://<dashboard>:<port>/pair; only the address is used, and the pair screen
// checks it and asks before saving.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { Button, Card, Screen, T } from '@/components/ui';
import { DEFAULT_PORT } from '@/net/ServerContext';
import { radius, space } from '@/theme/colors';

/** The dashboard address in a pairing QR code, or null for any other code. */
function pairAddress(data: string): { host: string; port: string } | null {
  const m = data.trim().match(/^http:\/\/([a-z0-9.-]{1,253})(?::(\d{1,5}))?\/pair\/?$/i);
  return m ? { host: m[1], port: m[2] ?? DEFAULT_PORT } : null;
}

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [wrong, setWrong] = useState(false);
  const done = useRef(false); // the camera reports the same code many times a second

  const onScan = (data: string) => {
    if (done.current) return;
    const address = pairAddress(data);
    if (!address) return setWrong(true);
    done.current = true;
    router.replace({ pathname: '/pair', params: address });
  };

  if (!permission) return <Screen>{null}</Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <Card>
          <T tone="secondary">{permission.canAskAgain ? 'The camera is needed to scan the code.' : 'Camera access is off for this app. Turn it on in the phone’s settings.'}</T>
          <Button
            title={permission.canAskAgain ? 'Allow camera' : 'Open phone settings'}
            variant="primary"
            onPress={() => void (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
          />
        </Card>
      </Screen>
    );
  }
  return (
    <Screen>
      <View style={{ aspectRatio: 3 / 4, borderRadius: radius.card, overflow: 'hidden' }}>
        <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={r => onScan(r.data)} />
      </View>
      <T tone={wrong ? 'error' : 'secondary'} style={{ textAlign: 'center', paddingTop: space.sm }}>
        {wrong ? 'That isn’t the dashboard’s code.' : 'On the dashboard: Settings → Phone app → Show QR code'}
      </T>
    </Screen>
  );
}
