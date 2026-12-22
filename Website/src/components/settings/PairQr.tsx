'use client';
// Big QR code over a dimmed screen, for connecting the phone. Scanning it opens
// http://<this machine>:3000/pair on the phone; once the app connects it POSTs /api/pair,
// the server broadcasts `phone_paired`, and this closes by itself.
import { useEffect, useState } from 'react';
import { subscribe } from '@/lib/appSocket';
import { QrCode } from './QrCode';

export function PairQrModal({ addresses, port, onClose }: { addresses: string[]; port: number; onClose: () => void }) {
  const [pick, setPick] = useState(0);
  const [paired, setPaired] = useState(false);
  const addr = addresses[pick] ?? addresses[0];

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe('phone_paired', () => {
      setPaired(true);
      t = setTimeout(onClose, 1800);
    });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { off(); clearTimeout(t); window.removeEventListener('keydown', esc); };
  }, [onClose]);

  return (
    <div className="pair-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Connect the phone">
      <div className="pair-modal" onClick={e => e.stopPropagation()}>
        <button type="button" className="pair-modal-close" onClick={onClose} aria-label="Close">✕</button>
        {paired ? (
          <div className="pair-modal-done"><span className="pair-modal-tick">✓</span>Phone connected</div>
        ) : (
          <>
            <h2 className="pair-modal-title">Connect the phone</h2>
            {addr ? <QrCode text={`http://${addr}:${port}/pair`} size={300} /> : null}
            <p className="pair-modal-addr">{addr}:{port}</p>
            <p className="pair-modal-hint">Point the phone&rsquo;s camera at the code (phone on the home Wi-Fi) and open the link. It offers the app download if it isn&rsquo;t installed, then &ldquo;Open in SmartHome app&rdquo; connects it.</p>
            {addresses.length > 1 && (
              <div className="pair-picks">
                <span className="pair-modal-hint">Not working? Try another address:</span>
                {addresses.map((a, i) => (
                  <button key={a} type="button" className={`conn-chip ${i === pick ? 'conn-chip--on' : ''}`} onClick={() => setPick(i)}>{a}</button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
