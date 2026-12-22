'use client';
// A QR code for a link, drawn as SVG in the browser (no network needed).
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

export function QrCode({ text, size = 168 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
      .then(s => { if (live) setSvg(s); })
      .catch(() => {});
    return () => { live = false; };
  }, [text]);
  return <div className="qr-code" style={{ width: size, height: size }} role="img" aria-label={`QR code for ${text}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
