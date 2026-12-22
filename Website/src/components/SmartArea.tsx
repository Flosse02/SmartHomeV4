'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import Slideshow from '../views/Slideshow';
import MusicPlayer from '../views/MusicPlayer';
import SmartHome from '../views/SmartHome';
import Clock from './Clock';
import { SmartDevice, useDevices, UseDevicesResult } from '@/hooks/useDevices';
import { useConfig } from '@/hooks/useConfig';
import { Weather } from './Weather';
import { HazardSummary } from './HazardSummary';
import CalendarPanel from './CalendarPanel';

const Notes = dynamic(() => import('../views/Notes'), { ssr: false });
const Camera = dynamic(() => import('../views/Camera'), { ssr: false });
const Settings = dynamic(() => import('../views/Settings'), { ssr: false });
const WeatherTab = dynamic(() => import('../views/Weather'), { ssr: false });
const ClockTab = dynamic(() => import('../views/ClockTab'), { ssr: false });
const Monitor = dynamic(() => import('../views/Monitor'), { ssr: false });
const Jellyfin = dynamic(() => import('../views/Jellyfin'), { ssr: false });
const Recipes = dynamic(() => import('../views/Recipes'), { ssr: false });
const Pets = dynamic(() => import('../views/Pets'), { ssr: false });
const Solar = dynamic(() => import('../views/Solar'), { ssr: false });

export type SmartAreaTab = 'Pictures' | 'Music' | 'Home' | 'Notes' | 'Camera' | 'Solar' | 'Weather' | 'Clock' | 'Monitor' | 'Jellyfin' | 'Pets' | 'Recipes' | 'Calendar' | 'Settings';

export const TABS: SmartAreaTab[] = ['Pictures', 'Music', 'Home', 'Notes', 'Camera', 'Solar', 'Weather', 'Clock', 'Monitor', 'Jellyfin', 'Pets', 'Recipes', 'Calendar', 'Settings'];

interface SmartAreaProps {
  activeTab:       SmartAreaTab;
  onTabChange:     (tab: SmartAreaTab) => void;
  devicesResult:   UseDevicesResult;
  controlsRef?:    React.RefObject<{ pause: () => void; prev: () => void; next: () => void } | null>;
  layout?:         string;
  availablePages?: SmartAreaTab[];
  mainPage?:       SmartAreaTab;
}

export default function SmartArea({
  activeTab,
  onTabChange,
  devicesResult,
  controlsRef,
  layout,
  availablePages,
  mainPage,
}: SmartAreaProps) {
  const [selectedDevice, setSelectedDevice] = useState<SmartDevice | null>(null);
  const isJellyfinConfigured = !!useConfig()?.jellyfin; // asked from the server: the key stays there

  // Warm the JS chunks for the not-yet-visited tabs during idle time so the
  // first click on Jellyfin/Monitor/etc. doesn't pay a load/compile delay.
  // This only fetches the module — it doesn't mount the component, so none
  // of that tab's own polling/effects start until the user actually opens it.

  const isCompact = layout === 'Compact';

  const baseTabs: SmartAreaTab[] = availablePages && availablePages.length > 0
    ? TABS.filter(tab =>
        tab === mainPage ||
        tab === 'Settings' ||
        availablePages.includes(tab)
      ).filter(tab => tab !== 'Calendar' || isCompact)
    : TABS;

  const visibleTabs: SmartAreaTab[] = isCompact
    ? [baseTabs[0], 'Calendar', ...baseTabs.slice(1)]
    : baseTabs;

  useEffect(() => {
    const preload = () => {
      void import('../views/Notes');
      void import('../views/Camera');
      void import('../views/Settings');
      void import('../views/Weather');
      void import('../views/ClockTab');
      void import('../views/Monitor');
      void import('../views/Jellyfin');
      void import('../views/Pets');
      void import('../views/Recipes');
      void import('../views/Solar');
    };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(preload);
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(preload, 1000);
    return () => window.clearTimeout(id);
  }, []);


  return (
    <div className="smart-area">
      <div className="smart-topbar">
        <div className="fire-overlay">
          <HazardSummary />
        </div>
        <div className="clock-overlay">
          <Clock monoChrome={false} />
        </div>
        <div className="weather-overlay">
          <Weather />
        </div>
      </div>

      <div className="smart-tabs">
        {visibleTabs.map(tab => (
          <button
            key={tab}
            className={`smart-tab ${activeTab === tab ? 'active' : ''}`}
            onClick={() => onTabChange(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      <div style={{ display: activeTab === 'Pictures' ? 'contents' : 'none' }}>
        <Slideshow />
      </div>
      <div style={{ display: activeTab === 'Music' ? 'contents' : 'none' }}>
        <MusicPlayer devicesResult={devicesResult} controlsRef={controlsRef} />
      </div>
      <div style={{ display: activeTab === 'Home' ? 'contents' : 'none' }}>
        <SmartHome
          selectedDevice={selectedDevice}
          onSelectDevice={setSelectedDevice}
          devices={devicesResult}
        />
      </div>
      <div style={{ display: activeTab === 'Notes' ? 'contents' : 'none' }}>
        <Notes />
      </div>
      <div style={{ display: activeTab === 'Camera' ? 'contents' : 'none' }}>
        <Camera />
      </div>
      {activeTab === 'Weather' && <WeatherTab />}
      {activeTab === 'Solar' && <Solar />}
      <div style={{ display: activeTab === 'Clock' ? 'contents' : 'none' }}>
        <ClockTab />
      </div>
      {activeTab === 'Monitor' && <Monitor />}
      {isJellyfinConfigured
        ? activeTab === 'Jellyfin' && <Jellyfin /> 
        : activeTab === 'Jellyfin' && (
            <div className="monitor-empty">
              💡 Jellyfin isn’t set up yet: add it in Settings → Connections
            </div>
          )
      }
      <div style={{ display: activeTab === 'Recipes' ? 'contents' : 'none' }}>
        <Recipes />
      </div>
      <div style={{ display: activeTab === 'Pets' ? 'contents' : 'none' }}>
        <Pets />
      </div>
      {isCompact && (
        <div style={{ display: activeTab === 'Calendar' ? 'contents' : 'none' }}>
          <CalendarPanel />
        </div>
      )}
      <div style={{ display: activeTab === 'Settings' ? 'contents' : 'none' }}>
        <Settings />
      </div>
    </div>
  );
}