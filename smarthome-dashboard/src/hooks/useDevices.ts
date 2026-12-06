import { NowPlaying } from '@/components/kiosk/types';
import { useState, useCallback, useEffect, useRef } from 'react';
import * as mm from 'music-metadata-browser';
import { haDevicesNow, haService, loadHa, useHa } from './useHa';
import type { HaDevice } from '@/lib/haTypes';

// Speakers come from the server's HA bridge and Jellyfin audio goes through this
// server's /api/jellyfin routes, so neither the HA token nor the Jellyfin key is in the page.
const MEDIA_TYPES = new Set(['speaker', 'speaker_group', 'tv', 'tablet', 'receiver']);
const audioUrl = (itemId: string) => `/api/jellyfin/audio/${encodeURIComponent(itemId)}`;
async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
}

export interface SmartDevice {
  id: string;
  name: string;
  type: 'browser' | 'renderer';
  location: string;
  ip: string;
}

export type PlaybackState = {
  playing: boolean;
  position: number;
  duration: number;
  updatedAt: number;
  positionFetchedAt: number;
  volume: number;

  itemId?: string;
  title?: string;
  artist?: string;
  album?: string;
};

export type UseDevicesResult = ReturnType<typeof useDevices>


export const BROWSER_DEVICE: SmartDevice = {
  id:       'browser',
  name:     'This Browser',
  type:     'browser',
  location: 'browser',
  ip:       '',
};

const INITIAL_BROWSER_STATE: PlaybackState = {
  playing: false, position: 0, duration: 0,
  updatedAt: Date.now(), positionFetchedAt: 0, volume: 0,
};

export function useDevices() {

  const [haDevices, setHaDevices] = useState<SmartDevice[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  const devices: SmartDevice[] = [BROWSER_DEVICE, ...haDevices];

  // ── Playback state ──────────────────────────────────────────────────
  const [playback, setPlayback] = useState<Record<string, PlaybackState>>({
    browser: INITIAL_BROWSER_STATE,
  });

  const playbackRef = useRef<Record<string, PlaybackState>>({
    browser: INITIAL_BROWSER_STATE,
  });

  const durationCacheRef = useRef<Record<string, number>>({});

  const patchPlayback = useCallback((location: string, patch: Partial<PlaybackState>) => {
    setPlayback(prev => {
      const next = { ...prev, [location]: { ...prev[location], ...patch, updatedAt: Date.now() } };
      playbackRef.current = next;
      return next;
    });
  }, []);


  // ── Browser audio element ───────────────────────────────────────────
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const getAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.preload = 'auto';
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    const audio = getAudio();

    const safeDuration = () => {
      const d = audio.duration;
      return isFinite(d) && d > 0 ? d : 0;
    };

    const onTimeUpdate     = () => patchPlayback('browser', { position: audio.currentTime });
    const onDurationChange = () => { const d = safeDuration(); if (d > 0) patchPlayback('browser', { duration: d }); };
    const onPlay           = () => patchPlayback('browser', { playing: true });
    const onPause          = () => patchPlayback('browser', { playing: false });
    const onEnded          = () => patchPlayback('browser', { playing: false, position: 0 });

    audio.addEventListener('timeupdate',     onTimeUpdate);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('play',           onPlay);
    audio.addEventListener('pause',          onPause);
    audio.addEventListener('ended',          onEnded);

    return () => {
      audio.removeEventListener('timeupdate',     onTimeUpdate);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('play',           onPlay);
      audio.removeEventListener('pause',          onPause);
      audio.removeEventListener('ended',          onEnded);
    };
  }, [getAudio, patchPlayback]);

  // ── HA discovery ────────────────────────────────────────────────────
  const ha = useHa();

  const discover = useCallback(async () => {
    setDiscovering(true);
    setDiscoverError(null);
    try {
      await loadHa();
      setHaDevices(haDevicesNow()
        .filter(d => MEDIA_TYPES.has(d.type) && d.state !== 'unavailable')
        .map(d => ({ id: d.id, name: d.name, type: 'renderer' as const, location: d.id, ip: '' })));
    } catch (e) {
      setDiscoverError(e instanceof Error ? e.message : 'Discovery failed');
    } finally {
      setDiscovering(false);
    }
  }, []);

  // ── HA state sync (live from the bridge) ────────────────────────────
  const applyHa = useCallback((d: HaDevice) => {
    const duration = d.jellyfinItem ? (durationCacheRef.current[d.jellyfinItem] ?? 0) : 0;
    const newPosition  = d.position ?? 0;
    const prev         = playbackRef.current[d.id];
    const prevPosition = prev?.position ?? 0;

    const useNewPosition    = newPosition > 1 || (newPosition > 0 && prevPosition < 1);
    const position          = useNewPosition ? newPosition : prevPosition;
    const positionFetchedAt = useNewPosition
      ? (d.positionAt ? new Date(d.positionAt).getTime() : Date.now())
      : (prev?.positionFetchedAt ?? Date.now());

    patchPlayback(d.id, {
      playing: d.state === 'playing',
      position,
      duration,
      positionFetchedAt,
      volume: d.volume ?? 1,
      title:  d.title  ?? prev?.title,
      artist: d.artist ?? prev?.artist,
      album:  d.album  ?? prev?.album,
    });
  }, [patchPlayback]);

  useEffect(() => {
    const wanted = new Set(haDevices.map(d => d.location));
    ha.devices.forEach(d => { if (wanted.has(d.id)) applyHa(d); });
  }, [ha.devices, haDevices, applyHa]);

  /** Ask the bridge for fresh state now (pushes normally keep it current). */
  const syncHaDevice = useCallback(async (entityId: string) => {
    void entityId;
    await loadHa();
  }, []);

  // ── Play ─────────────────────────────────────────────────────────────
  const playOnDevice = useCallback(async (
    device: SmartDevice,
    itemId: string,
    durationSecs?: number,
    seekToSeconds = 0,
    metadata?: { title?: string; artist?: string; album?: string }
  ) => {
    if (durationSecs) durationCacheRef.current[itemId] = durationSecs;

    if (device.type === 'browser') {
      const url   = audioUrl(itemId);
      const audio = getAudio();

      audio.pause();
      audio.src = url;
      audio.load();

      patchPlayback('browser', {
        playing: true,
        position: seekToSeconds,
        itemId,
        title:  metadata?.title,
        artist: metadata?.artist,
        album:  metadata?.album,
      });

      const onCanPlay = () => {
        audio.removeEventListener('canplay', onCanPlay);
        if (seekToSeconds > 0) audio.currentTime = seekToSeconds;
      };
      audio.addEventListener('canplay', onCanPlay);

      try {
        await audio.play();
        const duration = durationCacheRef.current[itemId] ?? 0;
        if (duration) patchPlayback('browser', { duration });
      } catch (e: any) {
        if (e.name !== 'AbortError') console.error('Play failed:', e);
      }
      return;
    }

    try {
      await post('/api/jellyfin/cast', { entity_id: device.location, itemId, startSeconds: seekToSeconds });
    } catch (e) {
      console.error('Cast failed:', e);
      return;
    }

    patchPlayback(device.location, {
      playing:           true,
      position:          seekToSeconds,
      positionFetchedAt: Date.now(),
    });

    setTimeout(() => syncHaDevice(device.location), 2000);
  }, [getAudio, patchPlayback, syncHaDevice]);

  // ── Pause ────────────────────────────────────────────────────────────
  const pauseDevice = useCallback(async (device: SmartDevice) => {
    if (device.type === 'browser') { getAudio().pause(); return; }
    await haService('media_player', 'media_pause', device.location).catch(e => console.warn(e));
    syncHaDevice(device.location);
  }, [getAudio, syncHaDevice]);

  // ── Resume ───────────────────────────────────────────────────────────
  const resumeDevice = useCallback(async (device: SmartDevice) => {
    if (device.type === 'browser') { await getAudio().play(); return; }
    await haService('media_player', 'media_play', device.location).catch(e => console.warn(e));
    syncHaDevice(device.location);
  }, [getAudio, syncHaDevice]);

  // ── Seek (ratio 0–1) ─────────────────────────────────────────────────
  const seekDevice = useCallback(async (device: SmartDevice, ratio: number) => {
    const state = playback[device.location];
    if (!state?.duration) return;
    const position = ratio * state.duration;
    if (device.type === 'browser') { getAudio().currentTime = position; return; }
    await haService('media_player', 'media_seek', device.location, { seek_position: position }).catch(e => console.warn(e));
  }, [getAudio, playback]);

  // ── Stop browser ─────────────────────────────────────────────────────
  const stopBrowser = useCallback(() => {
    const audio = getAudio();
    audio.pause();
    patchPlayback('browser', { playing: false, position: 0, duration: 0 });
  }, [getAudio, patchPlayback]);

  // ── Volume ───────────────────────────────────────────────────────────
  const setVolume = useCallback(async (device: SmartDevice, volume: number) => {
    if (device.type === 'browser') return; // handled via audioRef in MusicPlayer
    await haService('media_player', 'volume_set', device.location, { volume_level: Math.max(0, Math.min(1, volume)) }).catch(e => console.warn(e));
  }, []);

  // ── Play local URL ───────────────────────────────────────────────────
  const playUrl = useCallback(async (url: string, onTagsResolved?: (tags: { title?: string; artist?: string; album?: string }) => void) => {
    const audio = getAudio();
    audio.pause();
    audio.src = url;
    audio.load();

    // Optimistic metadata from filename so UI shows something immediately
    const decoded = decodeURIComponent(url);
    const file    = decoded.split('/').pop()?.replace(/\.[^.]+$/, '') ?? '';
    const [a, t]  = file.includes(' - ') ? file.split(' - ') : ['', file];

    patchPlayback('browser', {
      playing: true,
      position: 0,
      itemId: url,
      title:  t || file || url,
      artist: a,
      album:  '',
    });

    // Start playback immediately — don't wait for tags
    try {
      await audio.play();
    } catch (e: any) {
      if (e.name !== 'AbortError') console.error(e);
    }

    // Fetch ID3 tags in the background and patch if we get something better
    mm.fetchFromUrl(url).then(metadata => {
    const title  = metadata.common.title;
    const artist = metadata.common.artist;
    const album  = metadata.common.album;
    if (title || artist || album) {
      patchPlayback('browser', { title, artist, album });
      onTagsResolved?.({ title, artist, album }); // ← notify caller
    }
  }).catch(() => {});
}, [getAudio, patchPlayback]);

  
  const nowPlaying: NowPlaying | null = (() => {
    // Check HA renderer devices first (they're the non-browser ones)
    const activeRenderer = Object.entries(playback).find(
      ([location, state]) => location !== 'browser' && state.playing
    );

    const state = activeRenderer
      ? activeRenderer[1]
      : playback['browser'];

    if (!state?.playing) return null;

    return {
      title:    state.title  ?? 'Unknown Track',
      artist:   state.artist ?? 'Unknown Artist',
      playing:  state.playing,
      position: state.position,
      duration: state.duration,
    };
  })();

  return {
    devices,
    discovering,
    discoverError,
    discover,
    playback,
    playbackRef,
    audioRef,
    syncHaDevice,
    playOnDevice,
    pauseDevice,
    resumeDevice,
    setVolume,
    seekDevice,
    stopBrowser,
    playUrl,
    nowPlaying,
  };
}