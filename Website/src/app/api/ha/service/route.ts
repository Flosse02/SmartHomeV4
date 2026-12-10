// POST /api/ha/service { domain, service, entity_id, data? } — run one allowed HA service.
//
// Not a general passthrough: anything on the Wi-Fi can reach this server, so
// only the controls the phone offers are accepted, every field is checked, and
// the entity must be one the bridge knows in that domain.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { bridge, haConfigured } from '@/lib/haBridge';

export const dynamic = 'force-dynamic';

type Clean = (data: any, entity: any) => Record<string, unknown>;
const none: Clean = () => ({});
const int = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : undefined;

const ALLOWED: Record<string, Record<string, Clean>> = {
  light: {
    turn_off: none,
    toggle: none,
    turn_on: d => {
      const out: Record<string, unknown> = {};
      const b = int(d?.brightness_pct, 1, 100);
      if (b !== undefined) out.brightness_pct = b;
      const k = int(d?.color_temp_kelvin, 1000, 12000);
      if (k !== undefined) out.color_temp_kelvin = k;
      if (Array.isArray(d?.rgb_color) && d.rgb_color.length === 3) {
        const rgb = d.rgb_color.map((c: unknown) => int(c, 0, 255));
        if (rgb.every((c: number | undefined) => c !== undefined)) out.rgb_color = rgb;
      }
      return out;
    },
  },
  media_player: {
    turn_on: none, turn_off: none,
    media_play: none, media_pause: none, media_play_pause: none, media_stop: none,
    media_next_track: none, media_previous_track: none,
    volume_up: none, volume_down: none, unjoin: none,
    media_seek: d => {
      const p = typeof d?.seek_position === 'number' && Number.isFinite(d.seek_position) ? d.seek_position : NaN;
      if (!(p >= 0 && p < 86400)) throw new Error('seek_position must be seconds');
      return { seek_position: p };
    },
    volume_set: d => {
      const v = typeof d?.volume_level === 'number' ? Math.min(1, Math.max(0, d.volume_level)) : NaN;
      if (!Number.isFinite(v)) throw new Error('volume_level must be 0–1');
      return { volume_level: Math.round(v * 100) / 100 };
    },
    volume_mute: d => {
      if (typeof d?.is_volume_muted !== 'boolean') throw new Error('is_volume_muted must be true/false');
      return { is_volume_muted: d.is_volume_muted };
    },
    select_source: (d, entity) => {
      const list: string[] = entity?.attributes?.source_list ?? [];
      if (typeof d?.source !== 'string' || !list.includes(d.source)) throw new Error('Unknown source');
      return { source: d.source };
    },
    join: d => {
      const members = Array.isArray(d?.group_members) ? d.group_members : [];
      const ok = members.filter((m: unknown) => typeof m === 'string' && m.startsWith('media_player.') && bridge().states.has(m));
      if (!ok.length) throw new Error('Pick speakers to join');
      return { group_members: ok.slice(0, 20) };
    },
  },
};

export async function POST(req: Request) {
  if (!haConfigured()) return NextResponse.json({ error: 'Home Assistant is not configured on the dashboard' }, { status: 503 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const { domain, service, entity_id } = body ?? {};
  const clean = ALLOWED[domain]?.[service];
  if (!clean) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });

  const b = bridge();
  await b.waitReady();
  const ids: string[] = (Array.isArray(entity_id) ? entity_id : [entity_id]).slice(0, 50);
  if (!ids.length || !ids.every(id => typeof id === 'string' && id.startsWith(`${domain}.`) && b.states.has(id))) {
    return NextResponse.json({ error: 'Unknown device' }, { status: 404 });
  }
  let data: Record<string, unknown>;
  try {
    data = clean(body.data, b.states.get(ids[0]));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Invalid request' }, { status: 400 });
  }
  try {
    await b.callService(domain, service, { entity_id: ids.length === 1 ? ids[0] : ids, ...data });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 502 });
  }
}
