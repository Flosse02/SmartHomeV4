// lib/sameOrigin.ts — guard for routes that change things from a browser (Connections,
// Updates, timers, to-dos).
// The home network is trusted (CLAUDE.md "Network scope"), but a web page open in any
// browser on it could still send requests to the dashboard:
//  - Requiring JSON makes browsers ask permission first (a CORS preflight, which this
//    server never grants), so a plain cross-site form can't get through.
//  - The Host must be this machine (localhost, one of its IP addresses, or its hostname).
//    That stops DNS rebinding, where a site points its own name at the Pi so that its
//    requests look same-origin.
//  - A browser's Origin must match that Host. The phone app sends no Origin.
import { hostname, networkInterfaces } from 'os';

function ownHosts(): Set<string> {
  const names = new Set(['localhost', '127.0.0.1', '[::1]']);
  const h = hostname().toLowerCase();
  names.add(h);
  names.add(`${h}.local`);
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) names.add(i.family === 'IPv6' ? `[${i.address.toLowerCase()}]` : i.address);
  }
  return names;
}

/** "192.168.1.5:3000" → "192.168.1.5"; "[::1]:3000" → "[::1]". */
const stripPort = (host: string) => host.toLowerCase().replace(/:\d+$/, '');

export function sameOriginJson(req: Request): string | null {
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return 'Send JSON';
  const host = req.headers.get('host') ?? '';
  if (!ownHosts().has(stripPort(host))) return 'Use the dashboard’s own address';
  const origin = req.headers.get('origin');
  if (!origin) return null;
  try {
    if (new URL(origin).host.toLowerCase() === host.toLowerCase()) return null;
  } catch { /* fall through */ }
  return 'Not allowed from another site';
}
