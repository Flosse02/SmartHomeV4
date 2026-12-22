// lib/sameOrigin.ts — guard for routes that change setup (Connections, Updates).
// The home network is trusted (CLAUDE.md "Network scope"), but a web page open in any
// browser on it could still send requests to the dashboard. Requiring JSON makes
// browsers ask permission first (CORS preflight, which this server never grants), and a
// browser's Origin header must be this dashboard. Non-browser clients send no Origin.
export function sameOriginJson(req: Request): string | null {
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return 'Send JSON';
  const origin = req.headers.get('origin');
  if (!origin) return null;
  try {
    if (new URL(origin).host === req.headers.get('host')) return null;
  } catch { /* fall through */ }
  return 'Not allowed from another site';
}
