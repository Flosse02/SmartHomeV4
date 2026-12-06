// hooks/useSmartHome.ts — the Home tab's devices, via the server's HA bridge (useHa).
// Keeps the shape the Home and Camera pages were written against: a device with
// HA-style `attributes`, rebuilt from the bridge's compact HaDevice.
import { useCallback, useMemo } from 'react';
import { haService, useHa } from './useHa';
import type { HaDevice } from '@/lib/haTypes';

export interface SmartHomeDevice {
  id: string;
  name: string;
  type: 'speaker' | 'speaker_group' | 'tv' | 'unknown' | 'tablet' | 'camera' | 'light' | 'person';
  state: string;
  attributes: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

function toDevice(d: HaDevice): SmartHomeDevice {
  return {
    id: d.id,
    name: d.name,
    type: d.type === 'receiver' ? 'speaker' : d.type,
    state: d.state,
    attributes: {
      friendly_name: d.name,
      volume_level: d.volume,
      is_volume_muted: d.muted,
      media_title: d.title,
      media_artist: d.artist,
      media_album_name: d.album,
      entity_picture: d.art, // a /api/ha/art/… path on this server
      brightness: d.brightness,
      last_changed: d.lastChanged,
    },
  };
}

const quiet = (p: Promise<unknown>) => p.catch(e => console.warn('[ha]', e instanceof Error ? e.message : e));

export function useSmartHome() {
  const ha = useHa();
  const devices = useMemo(() => ha.devices.map(toDevice), [ha.devices]);

  const mp = useCallback((service: string, entityId: string, data?: Record<string, unknown>) =>
    quiet(haService('media_player', service, entityId, data)), []);

  const play = useCallback((id: string) => mp('media_play', id), [mp]);
  const pause = useCallback((id: string) => mp('media_pause', id), [mp]);
  const stop = useCallback((id: string) => mp('media_stop', id), [mp]);
  const setVolume = useCallback((id: string, volume: number) =>
    mp('volume_set', id, { volume_level: Math.max(0, Math.min(1, volume)) }), [mp]);
  const mute = useCallback((id: string, muted: boolean) => mp('volume_mute', id, { is_volume_muted: muted }), [mp]);
  const turnOn = useCallback((id: string) => mp('turn_on', id), [mp]);
  const turnOff = useCallback((id: string) => mp('turn_off', id), [mp]);
  const joinGroup = useCallback((id: string, groupId: string) => mp('join', groupId, { group_members: [id] }), [mp]);
  const leaveGroup = useCallback((id: string) => mp('unjoin', id), [mp]);

  const turnLightOn = useCallback((id: string) => quiet(haService('light', 'turn_on', id)), []);
  const turnLightOff = useCallback((id: string) => quiet(haService('light', 'turn_off', id)), []);
  const toggleAllLights = useCallback((on: boolean) => {
    const ids = devices.filter(d => d.type === 'light').map(d => d.id);
    if (ids.length) void quiet(haService('light', on ? 'turn_on' : 'turn_off', ids));
  }, [devices]);

  return {
    devices,
    configured: ha.configured,
    loading: ha.configured === null,
    error: ha.error,
    connected: ha.connected,
    fetchDevices: ha.refresh,
    play, pause, stop, setVolume, mute, turnOn, turnOff, joinGroup, leaveGroup,
    turnLightOn, turnLightOff, toggleAllLights,
    speakers:      devices.filter(d => d.type === 'speaker'),
    speakerGroups: devices.filter(d => d.type === 'speaker_group'),
    tvs:           devices.filter(d => d.type === 'tv'),
    tablets:       devices.filter(d => d.type === 'tablet'),
    cameras:       devices.filter(d => d.type === 'camera'),
    lights:        devices.filter(d => d.type === 'light'),
    people:        devices.filter(d => d.type === 'person'),
  };
}
