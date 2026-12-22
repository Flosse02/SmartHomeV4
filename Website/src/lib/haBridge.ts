// lib/haBridge.ts — server-side Home Assistant connection for the phone app.
//
// One WebSocket from this server to HA (token stays here), a live cache of the
// entities the phone cares about, and change pushes to every client on the
// shared app socket (global.wss) as `ha_update`. Started lazily by the first
// /api/ha request and kept on globalThis so it survives route recompiles.
//
// The kiosk's own pages use it too (useHa), so the HA token never reaches a browser.
/* eslint-disable @typescript-eslint/no-explicit-any */
import WebSocket from 'ws';
import { createHash } from 'crypto';
import { SOLAR_ENTITIES } from './solar';
import { env } from './env';
import type { HaDevice, HaDeviceType, HaSnapshot, HaUpdateMessage, SolarReading } from './haTypes';

// Read each time (not once at startup), so an address/token saved in Settings → Connections applies.
const haUrl = () => env('HA_URL').replace(/\/+$/, '');
const haToken = () => env('HA_TOKEN');
export const haConfigured = () => !!haUrl() && !!haToken();

const DOMAINS = ['light', 'media_player', 'camera', 'person'];
const SOLAR_IDS = new Set<string>(Object.values(SOLAR_ENTITIES));
const relevant = (id: string) => DOMAINS.includes(id.split('.')[0]) || SOLAR_IDS.has(id);

type RawState = { entity_id: string; state: string; attributes: Record<string, any>; last_changed: string };

class Bridge {
  states = new Map<string, RawState>();
  castGroups = new Set<string>();
  connected = false;
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, (msg: any) => void>();
  private retryMs = 2000;
  private ready: Promise<void>;
  private markReady!: () => void;
  private changed = new Set<string>();
  private removed = new Set<string>();
  private flushTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.ready = new Promise(r => (this.markReady = r));
    this.connect();
  }

  /** Resolves once the first full state list is in (or after `ms`, whichever first). */
  waitReady(ms = 5000) {
    return Promise.race([this.ready, new Promise<void>(r => setTimeout(r, ms))]);
  }

  private send(msg: Record<string, unknown>): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== WebSocket.OPEN) return reject(new Error('Home Assistant not connected'));
      this.pending.set(id, resolve);
      this.ws.send(JSON.stringify({ id, ...msg }));
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error('Home Assistant did not answer'));
      }, 10000);
    });
  }

  /** Drop the connection and start again with the current address/token (after Settings → Connections). */
  restart() {
    const old = this.ws;
    this.ws = null; // so its close handler doesn't schedule a retry of its own
    old?.close();
    this.states.clear();
    if (this.connected) { this.connected = false; this.broadcastStatus(); }
    this.retryMs = 2000;
    this.connect();
  }

  private connect() {
    if (!haConfigured()) return;
    const token = haToken();
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${haUrl().replace(/^http/, 'ws')}/api/websocket`);
    } catch (e) {
      console.warn('[ha] bad address:', e instanceof Error ? e.message : e);
      return;
    }
    this.ws = ws;

    ws.on('message', async raw => {
      let msg: any;
      try { msg = JSON.parse(String(raw)); } catch { return; }

      if (msg.type === 'auth_required') { ws.send(JSON.stringify({ type: 'auth', access_token: token })); return; }
      if (msg.type === 'auth_invalid') { console.warn('[ha] auth rejected:', msg.message); ws.close(); return; }
      if (msg.type === 'auth_ok') { void this.onAuthed(); return; }
      if (msg.type === 'result' && this.pending.has(msg.id)) {
        const done = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        done(msg);
        return;
      }
      if (msg.type === 'event' && msg.event?.event_type === 'state_changed') {
        const { entity_id, new_state } = msg.event.data ?? {};
        if (!entity_id || !relevant(entity_id)) return;
        if (new_state) this.states.set(entity_id, new_state);
        else this.states.delete(entity_id);
        this.queue(entity_id, !new_state);
      }
    });

    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.connected) { this.connected = false; this.broadcastStatus(); }
      this.pending.forEach(done => done({ success: false, error: { message: 'Home Assistant disconnected' } }));
      this.pending.clear();
      setTimeout(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 60000);
    });
    ws.on('error', () => ws.close());
  }

  private async onAuthed() {
    try {
      await this.send({ type: 'subscribe_events', event_type: 'state_changed' });
      const [states, devices, entities] = await Promise.all([
        this.send({ type: 'get_states' }),
        this.send({ type: 'config/device_registry/list' }),
        this.send({ type: 'config/entity_registry/list' }),
      ]);
      const groupDevices = new Set((devices.result ?? []).filter((d: any) => d.model === 'Google Cast Group').map((d: any) => d.id));
      this.castGroups = new Set((entities.result ?? []).filter((e: any) => groupDevices.has(e.device_id)).map((e: any) => e.entity_id));
      this.states.clear();
      for (const s of states.result ?? []) if (relevant(s.entity_id)) this.states.set(s.entity_id, s);
      this.connected = true;
      this.retryMs = 2000;
      this.markReady();
      // Everything may have changed while we were away: send it all.
      this.states.forEach((_, id) => this.changed.add(id));
      this.flush();
    } catch (e) {
      console.warn('[ha] setup failed', e);
      this.ws?.close();
    }
  }

  /** Batch bursts (a group of speakers changing at once) into one message. */
  private queue(id: string, gone: boolean) {
    if (gone) { this.removed.add(id); this.changed.delete(id); } else { this.changed.add(id); this.removed.delete(id); }
    if (!this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), 250);
  }

  private flush() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    const ids = [...this.changed];
    const solarChanged = ids.some(id => SOLAR_IDS.has(id)) || [...this.removed].some(id => SOLAR_IDS.has(id));
    const devices = ids.map(id => this.states.get(id)).filter((s): s is RawState => !!s && !SOLAR_IDS.has(s.entity_id)).map(s => this.toDevice(s)).filter((d): d is HaDevice => !!d);
    const removed = [...this.removed].filter(id => !SOLAR_IDS.has(id));
    this.changed.clear();
    this.removed.clear();
    if (!devices.length && !removed.length && !solarChanged) return;
    const msg: HaUpdateMessage = { type: 'ha_update', devices, removed, connected: this.connected, ...(solarChanged ? { solar: this.solar() } : {}) };
    broadcast(msg);
  }

  private broadcastStatus() {
    broadcast({ type: 'ha_update', devices: [], removed: [], connected: this.connected } satisfies HaUpdateMessage);
  }

  snapshot(): HaSnapshot {
    const devices = [...this.states.values()].filter(s => !SOLAR_IDS.has(s.entity_id)).map(s => this.toDevice(s)).filter((d): d is HaDevice => !!d);
    return { configured: haConfigured(), connected: this.connected, devices, solar: this.solar() };
  }

  solar(): SolarReading | null {
    const get = (id: string) => this.states.get(id)?.state;
    if (!get(SOLAR_ENTITIES.pvPower) && !get(SOLAR_ENTITIES.batterySoc)) return null;
    const num = (id: string) => parseFloat(get(id) ?? '') || 0;
    return {
      pvPower: num(SOLAR_ENTITIES.pvPower),
      batterySoc: num(SOLAR_ENTITIES.batterySoc),
      batteryCharging: get(SOLAR_ENTITIES.batteryCharging) === 'on',
      batteryDischarging: get(SOLAR_ENTITIES.batteryDischarging) === 'on',
      gridImport: num(SOLAR_ENTITIES.gridImport),
      gridExport: num(SOLAR_ENTITIES.gridExport),
      consumedPower: num(SOLAR_ENTITIES.consumedPower),
    };
  }

  private classify(s: RawState): HaDeviceType | null {
    const [domain] = s.entity_id.split('.');
    const a = s.attributes;
    if (domain === 'light') return 'light';
    if (domain === 'camera') return 'camera';
    if (domain === 'person') return 'person';
    if (domain !== 'media_player') return null;
    const name = String(a.friendly_name ?? '').toLowerCase();
    if (this.castGroups.has(s.entity_id)) return 'speaker_group';
    if (a.device_class === 'tv' || name.includes('tv') || name.includes('chromecast')) return 'tv';
    if (a.icon === 'mdi:tablet' || name.includes('tablet')) return 'tablet';
    if (a.device_class === 'receiver') return 'receiver';
    return 'speaker';
  }

  toDevice(s: RawState): HaDevice | null {
    if (s.attributes.restored) return null; // entity HA remembers but no integration provides any more
    const type = this.classify(s);
    if (!type) return null;
    const a = s.attributes;
    const d: HaDevice = { id: s.entity_id, type, name: a.friendly_name ?? s.entity_id, state: s.state, lastChanged: s.last_changed };
    if (type === 'light') {
      const modes: string[] = a.supported_color_modes ?? [];
      d.dimmable = modes.some(m => m !== 'onoff');
      d.colorTemp = modes.includes('color_temp');
      d.color = modes.some(m => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m));
      if (typeof a.brightness === 'number') d.brightness = a.brightness;
      if (typeof a.color_temp_kelvin === 'number') d.colorTempK = a.color_temp_kelvin;
      if (typeof a.min_color_temp_kelvin === 'number') d.minK = a.min_color_temp_kelvin;
      if (typeof a.max_color_temp_kelvin === 'number') d.maxK = a.max_color_temp_kelvin;
      if (Array.isArray(a.rgb_color)) d.rgb = a.rgb_color.slice(0, 3) as [number, number, number];
    } else if (type !== 'camera' && type !== 'person') {
      d.features = a.supported_features ?? 0;
      if (typeof a.volume_level === 'number') d.volume = a.volume_level;
      if (typeof a.is_volume_muted === 'boolean') d.muted = a.is_volume_muted;
      d.title = a.media_title; d.artist = a.media_artist; d.album = a.media_album_name; d.app = a.app_name;
      d.source = a.source;
      if (Array.isArray(a.source_list)) d.sources = a.source_list.slice(0, 50);
      if (Array.isArray(a.group_members)) d.members = a.group_members;
      if (typeof a.media_duration === 'number') d.duration = a.media_duration;
      if (typeof a.media_position === 'number') { d.position = a.media_position; d.positionAt = a.media_position_updated_at; }
      // Which Jellyfin track it's playing (the kiosk's player follows it). Only the id: the URL holds the key.
      const jf = String(a.media_content_id ?? '').match(/\/Audio\/([a-f0-9-]{32,36})\/stream/i);
      if (jf) d.jellyfinItem = jf[1];
      if (a.entity_picture) d.art = `/api/ha/art/${s.entity_id}?v=${createHash('sha1').update(String(a.entity_picture)).digest('hex').slice(0, 10)}`;
    }
    return d;
  }

  async callService(domain: string, service: string, data: Record<string, unknown>) {
    await this.waitReady();
    const res = await this.send({ type: 'call_service', domain, service, service_data: data });
    if (!res.success) throw new Error(res.error?.message ?? 'Home Assistant refused');
  }
}

function broadcast(msg: HaUpdateMessage) {
  const wss = (global as any).wss;
  if (!wss) return;
  const text = JSON.stringify(msg);
  wss.clients.forEach((c: any) => { if (c.readyState === 1) c.send(text); });
}

const g = globalThis as unknown as { __haBridge?: Bridge };
export function bridge(): Bridge {
  if (!g.__haBridge) g.__haBridge = new Bridge();
  return g.__haBridge;
}

/** Reconnect to Home Assistant with whatever is configured now. */
export function restartHaBridge() {
  if (g.__haBridge) g.__haBridge.restart();
  else bridge();
}

/** Authenticated GET to HA's REST API (camera snapshots, artwork). */
export function haGet(path: string) {
  return fetch(`${haUrl()}${path}`, { headers: { Authorization: `Bearer ${haToken()}` }, cache: 'no-store' });
}
