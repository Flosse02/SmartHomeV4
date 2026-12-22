'use client';
// lib/beep.ts — the repeating alarm beep used by Clock tab alarms and the kitchen timers.
import { useCallback, useEffect, useRef } from 'react';
import * as Tone from 'tone';

async function startAlarmLoop(): Promise<() => void> {
  await Tone.start();
  const synth = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.01, decay: 0.2, sustain: 0, release: 0.1 },
  }).toDestination();

  const loop = new Tone.Loop(time => {
    synth.triggerAttackRelease('A5', '0.2', time);
  }, '0.8'); // every 0.8 seconds

  Tone.getTransport().start();
  loop.start(0);

  return () => {
    loop.stop();
    loop.dispose();
    synth.dispose();
    Tone.getTransport().stop();
  };
}

export function useBeeping() {
  const stopRef = useRef<(() => void) | null>(null);

  const start = useCallback(async () => {
    stopRef.current?.(); // stop any existing
    stopRef.current = await startAlarmLoop();
  }, []);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
  }, []);

  useEffect(() => () => stop(), []);

  return { startBeeping: start, stopBeeping: stop };
}
