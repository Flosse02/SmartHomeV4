'use client'

import { useState, useEffect, useCallback } from 'react'
import type { CalendarEvent, NowPlaying } from './types'
import { groupUpcomingEvents, formatEventTime } from './calendarUtils'
import { FastForwardIcon, FastRewindIcon, MusicIcon, PauseIcon } from '@/lib/icons'
import Clock from '../Clock'
import { SleepFireDanger } from '../FireDanger'
import { SleepWarnings } from '../WeatherWarnings'
import { binColor, binLabel, nextBinDay, useBins } from '@/lib/bins'

// ─── Clock ────────────────────────────────────────────────────────────────────

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

interface ClockProps {
  onTap: () => void
}

// ─── Calendar strip ───────────────────────────────────────────────────────────

interface CalendarStripProps {
  events: CalendarEvent[]
}

function CalendarStrip({ events }: CalendarStripProps) {
  const groups = groupUpcomingEvents(events)
  const entries = Object.entries(groups)

  return (
    <div className="sleep-calendar">
      <p className="sleep-calendar-heading">Upcoming Events</p>
      <div className="sleep-calendar-events">
        {entries.length === 0 ? (
          <p className="sleep-calendar-empty">Nothing in the next 2 weeks</p>
        ) : (
          entries.map(([day, evs]) => (
            <div key={day}>
              <p className="sleep-calendar-day">{day}</p>
              {evs.map(ev => (
                <div
                  key={ev.id}
                  className="sleep-calendar-event"
                  style={{ borderLeftColor: ev.color }}
                >
                  <div className="sleep-calendar-event-info">
                    <p className="sleep-calendar-event-title">{ev.title}</p>
                    <p className="sleep-calendar-event-time">{formatEventTime(ev)}</p>
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ─── Bin reminder ─────────────────────────────────────────────────────────────

function BinReminder() {
  const bins = useBins()
  const next = nextBinDay(bins)
  if (!next) return null

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diff = Math.round((next.date.getTime() - today.getTime()) / 86400000)
  const when =
    diff === 0 ? 'Bins today' :
    diff === 1 ? 'Bins out tonight' :
    `Next bins · ${next.date.toLocaleDateString('en-AU', { weekday: 'long' })}`

  return (
    <div className={`sleep-bins ${diff <= 1 ? 'sleep-bins--soon' : ''}`}>
      <span className="sleep-bins-label">{when}</span>
      {next.bins.map(b => (
        <span key={b.id} className="sleep-bins-item">
          <span className="cal-bin-dot" style={{ background: binColor(b) }} />
          {binLabel(b)}
        </span>
      ))}
    </div>
  )
}

// ─── Music bar ────────────────────────────────────────────────────────────────

interface MusicBarProps {
  nowPlaying: NowPlaying
  onPause?: () => void
  onPrev?: () => void
  onNext?: () => void
}

function MusicBar({ nowPlaying, onPause, onPrev, onNext }: MusicBarProps) {
  const stop = (fn?: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation() // don't wake screen
    fn?.()
  }

  
  const subtitle = [nowPlaying.artist, nowPlaying.source].filter(Boolean).join(' · ')

  return (
    <div className="music-bar-wrapper">
      <div className="music-bar">
        <MusicIcon />

        <div className="music-info">
          <p className="music-title">{nowPlaying.title}</p>
          <p className="music-subtitle">{subtitle}</p>
        </div>

        <div className="music-controls">
          <button
            onClick={stop(onPrev)}
            className="music-btn"
            aria-label="Previous"
          >
            <FastRewindIcon />
          </button>

          <button
            onClick={stop(onPause)}
            className="music-btn"
            aria-label="Pause"
          >
            <PauseIcon />
          </button>

          <button
            onClick={stop(onNext)}
            className="music-btn"
            aria-label="Next"
          >
            <FastForwardIcon />
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Sleep overlay ────────────────────────────────────────────────────────────

interface SleepOverlayProps {
  events: CalendarEvent[]
  nowPlaying: NowPlaying | null
  onWake: (e: React.MouseEvent | React.TouchEvent) => void
  onClockTap: () => void
  onPause?: () => void
  onPrev?: () => void
  onNext?: () => void
}

export default function SleepOverlay({
  events,
  nowPlaying,
  onWake,
  onClockTap,
  onPause,
  onPrev,
  onNext,
}: SleepOverlayProps) {
  return (
    <div
      className="sleep-overlay"
      onClick={onWake}
      onTouchEnd={onWake}
      role="button"
      tabIndex={0}
      aria-label="Tap to wake"
    >
      <Clock fontSize={72} monoChrome={true} />

      <div className="divider" />

      <SleepFireDanger />

      <SleepWarnings />

      <BinReminder />

      <CalendarStrip events={events} />

      <p className="tap-to-wake">
        tap anywhere to wake
      </p>

      {nowPlaying && (
        <MusicBar
          nowPlaying={nowPlaying}
          onPause={onPause}
          onPrev={onPrev}
          onNext={onNext}
        />
      )}
    </div>
  )
}
