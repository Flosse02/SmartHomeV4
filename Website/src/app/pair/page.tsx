// /pair — opened on the phone by scanning the QR code in Settings → Phone app.
// The address the phone used to reach this page is, by definition, one that works from
// the phone, so it's handed to the app as-is: "Open in SmartHome" launches
// smarthome://pair?host=…&port=… (the app's pair screen). If the app isn't installed,
// Android follows the fallback to the newest APK on GitHub instead.
import { headers } from 'next/headers';
import { checkForUpdate } from '@/lib/update';

export const dynamic = 'force-dynamic';

const APP_PACKAGE = 'com.flosse.smarthome';

export default async function PairPage() {
  const host = (await headers()).get('host') ?? '';
  const [name, port = '3000'] = host.replace(/^\[|\](?=:|$)/g, '').split(/:(?=\d+$)/);
  const app = await checkForUpdate(false).then(u => u.app).catch(() => null);
  const query = `host=${encodeURIComponent(name)}&port=${encodeURIComponent(port)}`;
  const fallback = app?.url ?? 'https://github.com/Flosse02/SmartHomeV4/releases';
  const intent = `intent://pair?${query}#Intent;scheme=smarthome;package=${APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;

  return (
    <main className="pair-page">
      <h1>Connect SmartHome</h1>
      <p>This phone reached the dashboard at</p>
      <p className="pair-address">{name}:{port}</p>
      <a className="pair-btn pair-btn--primary" href={intent}>Open in SmartHome app</a>
      <p className="pair-hint">It asks before connecting. Nothing happens? Open the app, go to Settings → Dashboard server, and type the address above.</p>
      <h2>Don&rsquo;t have the app yet?</h2>
      {app
        ? <a className="pair-btn" href={app.url}>Download SmartHome {app.version} (Android)</a>
        : <a className="pair-btn" href={fallback}>Releases on GitHub</a>}
      <p className="pair-hint">Install it, open it once, then come back to this page and press “Open in SmartHome app”.</p>
    </main>
  );
}
