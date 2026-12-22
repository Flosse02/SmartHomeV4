'use client';

import { InputBar } from '@/components/form/inputBar';
import { Picker } from '@/components/form/picker';
import { LocationPicker } from '@/components/form/LocationPicker';
import { SaveIcon } from '@/lib/icons';
import { useState, useEffect } from 'react';
import { useTheme } from '@/context/ThemeContext';
import GoogleAuthButton from '@/components/form/GoogleAuthButton';
import { formatTimezone } from '@/lib/utils/FormatTimeZone';
import { ToggleSwitch } from '@/components/form/ToggleSwitch';
import { StyledButton } from '@/components/form/styledButton';
import { useConfig } from '@/hooks/useConfig';
import { ConnectionsSection, UpdateSection } from '@/components/settings/SetupSections';
import { SmartAreaTab, TABS } from '@/components/SmartArea';
import { MultiSelectPicker } from '@/components/form/multiSelectPicker';
import { DatePicker } from '@/components/form/DatePicker';
import { type Bin, BIN_TYPES, binColor, binLabel, binsOn, isCollectionDay, nextCollectionDates, toISODate } from '@/lib/bins';

type Theme = 'Light' | 'Dark' | 'Auto';

type FireField = 'district' | 'council';

interface FireAreasResponse {
  provider: string;
  providers: { id: string; name: string }[];
  districtLabel: string;
  councilLabel: string;
  canLocate: boolean;
  districts: string[];
  councils: string[];
  error?: string;
}

/** Picker options for a list of area names, keeping the saved value even if the feed no longer lists it. */
function areaOptions(names: string[] | undefined, current: string) {
  const list = names ?? [];
  const all = current && !list.includes(current) ? [current, ...list] : list;
  return [{ value: '', label: 'Not set' }, ...all.map(n => ({ value: n, label: n }))];
}


export default function Settings() {
  const { theme, setTheme: setThemeContext, resolvedTheme } = useTheme();
  
  const config = useConfig();
  const [layout,         setLayout]         = useState('Default');
  const [mainPage,       setMainPage]       = useState('Pictures');
  const [availablePages, setAvailablePages] = useState<string[]>(TABS);
  const [tempUnits,      setTempUnits]      = useState('');
  const [speedUnits,     setSpeedUnits]     = useState('');
  const [bins,           setBins]           = useState<Bin[]>([]);
  const [expandedBins,   setExpandedBins]   = useState<Set<string>>(new Set());
  const [location,       setLocation]       = useState('');
  const [latitude,       setLatitude]       = useState<number | null>(null);
  const [longitude,      setLongitude]      = useState<number | null>(null);
  const [musicLocation,  setMusicLocation]  = useState('');
  const [photoLocation,  setPhotoLocation]  = useState('');
  const [slideshowTimer, setSlideshowTimer] = useState('5');
  const [idleTimeout,    setIdleTimeout]    = useState('10');
  const [timeZone,       setTimeZone]       = useState('');
  const [hour24,         setHour24]         = useState(false);
  const [fireProvider,   setFireProvider]   = useState('emergencyWA');
  const [fireDistrict,   setFireDistrict]   = useState('');
  const [fireCouncil,    setFireCouncil]    = useState('');
  const [fireAreas,      setFireAreas]      = useState<FireAreasResponse | null>(null);
  const [fireLocating,   setFireLocating]   = useState(false);
  const [fireLocateMsg,  setFireLocateMsg]  = useState<Partial<Record<FireField, string>>>({});
  const [dirty,          setDirty]          = useState(false);
  const [saving,         setSaving]         = useState(false);
  const [saved,          setSaved]          = useState(false);
  const [deduping,       setDeduping]       = useState(false);
  const [dedupeMsg,      setDedupeMsg]      = useState<string | null>(null);
  const [deletingAll,    setDeletingAll]    = useState(false);
  const [deleteAllMsg,   setDeleteAllMsg]   = useState<string | null>(null);


  useEffect(() => {
    fetch('/api/settings')
      .then(r => r.json())
      .then(s => {
        setLocation(s.location ?? '');
        setLatitude(s.latitude ?? null);
        setLongitude(s.longitude ?? null);
        setMusicLocation(s.musicLocation ?? '');
        setPhotoLocation(s.photoLocation ?? '');
        setSlideshowTimer(s.slideshowTimer ?? '5');
        setIdleTimeout(s.idleTimeout ?? '10');
        setTempUnits(s.tempUnits ?? '°C');
        setSpeedUnits(s.speedUnits ?? 'km/h');
        setBins(s.bins && s.bins.length ? s.bins : [makeDefaultBin()]);
        if (s.theme) setThemeContext(s.theme);
        setTimeZone(s.timeZone ?? '');
        setHour24(s.hour24 ?? false);
        setMainPage(s.defaultTab ?? 'Pictures');
        setFireProvider(s.fireDanger?.provider || 'emergencyWA');
        setFireDistrict(s.fireDanger?.district ?? '');
        setFireCouncil(s.fireDanger?.council ?? '');
      });
  }, [setThemeContext]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/fire-danger/areas?provider=${encodeURIComponent(fireProvider)}`)
      .then(r => r.json())
      .then((a: FireAreasResponse) => { if (!cancelled) setFireAreas(a); })
      .catch(() => { if (!cancelled) setFireAreas(null); });
    return () => { cancelled = true; };
  }, [fireProvider]);


  const save = async () => {
    setSaving(true);
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        location, 
        latitude,
        longitude,
        tempUnits,
        speedUnits,
        bins,
        musicLocation, 
        photoLocation, 
        slideshowTimer, 
        idleTimeout,
        theme,
        layout,
        defaultTab: mainPage,
        timeZone,
        hour24,
        availablePages,
        fireDanger: { provider: fireProvider, district: fireDistrict, council: fireCouncil },
      }),
    });
    setSaving(false);
    setDirty(false);
    setSaved(true);
    window.dispatchEvent(new CustomEvent('settings-changed'));
    setTimeout(() => setSaved(false), 3000);
  };

  // Look up both the district and local government for the weather location (unsaved edits included).
  const locateFireAreas = async () => {
    const where = location.split(',')[0] || 'this location';
    if (latitude == null || longitude == null) {
      setFireLocateMsg({ district: 'Set a weather location first' });
      return;
    }
    setFireLocating(true);
    try {
      const q = new URLSearchParams({ provider: fireProvider, lat: String(latitude), lon: String(longitude) });
      const r = await fetch(`/api/fire-danger/locate?${q}`);
      const res = await r.json();
      if (!r.ok) throw new Error(res.error || 'Lookup failed');
      if (res.district) setFireDistrict(res.district);
      if (res.council) setFireCouncil(res.council);
      if (res.district || res.council) setDirty(true);
      setFireLocateMsg({
        district: res.district ? `Found: ${res.district}` : `Not found for ${where}`,
        council:  res.council  ? `Found: ${res.council}`  : `Not found for ${where}`,
      });
    } catch (err) {
      setFireLocateMsg({ district: err instanceof Error ? err.message : 'Lookup failed' });
    } finally {
      setFireLocating(false);
    }
  };

  const change = (setter: (v: string) => void) => (value: string) => {
    setter(value);
    setDirty(true);
  };

  // Specific handler for theme (since it needs to update context and dirty state)
  const handleThemeChange = (value: string) => {
    setThemeContext(value as Theme);
    setDirty(true);
  };

  const handleLayoutChange = (value: string) => {
    setLayout(value);
    setDirty(true);
  };

  const handleAvailablePagesChange = (selected: string[]) => {
    setAvailablePages(selected);
    setDirty(true);
  }

  const themeOptions = [
    { value: 'Dark',  label: 'Dark'  },
    { value: 'Light', label: 'Light' },
    { value: 'Auto',  label: 'Auto'  },
  ];

  const layoutOptions = [
    { value: 'Default', label: 'Default' },
    { value: 'Compact', label: 'Compact' },
  ];

  const mainPageOptions = TABS.map(tab => ({ value: tab, label: tab }));
  const availablePagesOptions = TABS.filter(tab => tab !== "Settings").map(tab => ({ value: tab, label: tab }));

  const tempUnitOptions = [
    { value: '°C',  label: '°C'  },
    { value: '°F', label: '°F' },
  ];

  const weatherSpeedOptions = [
    { value: 'km/h',  label: 'km/h'  },
    { value: 'mph', label: 'mph' },
  ];

  const binTypeOptions = BIN_TYPES.map(({ value, label }) => ({ value, label }));

  const weekOfMonthOptions = [
    { value: '1', label: '1st' },
    { value: '2', label: '2nd' },
    { value: '3', label: '3rd' },
    { value: '4', label: '4th' },
    { value: '-1', label: 'Last' },
  ];

  
  const dayOptions = [
    { value: '0', label: 'Sunday' },
    { value: '1', label: 'Monday' },
    { value: '2', label: 'Tuesday' },
    { value: '3', label: 'Wednesday' },
    { value: '4', label: 'Thursday' },
    { value: '5', label: 'Friday' },
    { value: '6', label: 'Saturday' },
  ];
  
  const frequencyOptions = [
    { value: 'weekly', label: 'Every week' },
    { value: 'fortnightly', label: 'Every 2nd week' },
    { value: 'monthly', label: 'Every month' },
  ];

  function makeId() {
    return (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `bin-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function makeDefaultBin(): Bin {
    return {
      id: makeId(),
      type: 'general',
      customName: '',
      day: 3,
      frequency: 'weekly',
    };
  }

  const binSummary = (bin: Bin) => {
    const day = dayOptions[Number(bin.day)]?.label.slice(0, 3) ?? '';
    const next = nextCollectionDates(bin, new Date(), 1)[0];
    const nextStr = next ? ` · next ${next.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : '';
    const freq = bin.frequency === 'fortnightly' ? 'fortnightly' : bin.frequency === 'monthly' ? 'monthly' : 'weekly';
    return `${day} ${freq}${nextStr}`;
  };

  // Bin days in the next 2 weeks from the (unsaved) form state, so alternating weeks can be checked before saving
  const upcomingBinDays = () => {
    const out: { date: Date; due: Bin[] }[] = [];
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    for (let i = 0; i < 14; i++) {
      const due = binsOn(bins, d);
      if (due.length) out.push({ date: new Date(d), due });
      d.setDate(d.getDate() + 1);
    }
    return out;
  };

  const addBin = () => {
    const newBin = makeDefaultBin();
    setBins([...bins, newBin]);
    setExpandedBins(prev => new Set(prev).add(newBin.id));
    setDirty(true);
  };

  const removeBin = (id: string) => {
    setBins(bins.filter(bin => bin.id !== id));
    setExpandedBins(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setDirty(true);
  };

  const updateBin = (id: string, patch: Partial<Bin>) => {
    setBins(prev => prev.map(bin => (bin.id === id ? { ...bin, ...patch } : bin)));
    setDirty(true);
  };

  const updateBinField = (id: string, field: keyof Bin, value: string | number) =>
    updateBin(id, { [field]: value });

  const toggleBin = (id: string) => {
    setExpandedBins(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };


  const handleDedupe = async () => {
    const confirmed = window.confirm(
      'Remove duplicate recipes? This keeps the oldest copy of each and cannot be undone.'
    );
    if (!confirmed) return;

    setDeduping(true);
    setDedupeMsg(null);
    try {
      const res = await fetch('/api/recipes/dedupe', { method: 'POST' });
      const data = await res.json();
      setDedupeMsg(
        data.removed > 0
          ? `Removed ${data.removed} duplicate${data.removed === 1 ? '' : 's'}.`
          : 'No duplicates found.'
      );
    } catch (e: any) {
      setDedupeMsg('Something went wrong — please try again.');
    } finally {
      setDeduping(false);
    }
  };

  const handleDeleteAll = async () => {
    // This wipes every recipe on the server and every connected device —
    // a plain confirm() is too easy to click through by habit, so require
    // typing the word out to actually go through with it.
    const typed = window.prompt(
      'This will permanently delete ALL recipes on every device. This cannot be undone.\n\nType DELETE to confirm.'
    );
    if (typed !== 'DELETE') return;
 
    setDeletingAll(true);
    setDeleteAllMsg(null);
    try {
      const res = await fetch('/api/recipes/delete-all', { method: 'POST' });
      const data = await res.json();
      setDeleteAllMsg(`Deleted ${data.removed} recipe${data.removed === 1 ? '' : 's'}.`);
    } catch (e: any) {
      setDeleteAllMsg('Something went wrong — please try again.');
    } finally {
      setDeletingAll(false);
    }
  };


  return (
    <div className="settings">
      <h1 className="settings-title">Settings</h1>

      <ConnectionsSection />

      {/* Appearance */}
      <div className="settings-section">
        <h2 className="settings-section-label">Appearance</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Theme</span>
          </div>
          <div className="settings-right">
            <Picker value={theme} options={themeOptions} onChange={handleThemeChange} />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Layout</span>
          </div>
          <div className="settings-right">
            <Picker value={layout} options={layoutOptions} onChange={handleLayoutChange} />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Main Page</span>
          </div>
          <div className="settings-right">
            <Picker value={mainPage} options={mainPageOptions} onChange={change(setMainPage)} />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Available Pages</span>
          </div>
          <div className="settings-right">
            <MultiSelectPicker
              options={availablePagesOptions}
              selected={availablePages}
              onChange={handleAvailablePagesChange}
              placeholder="Select pages..."
              setAll={true}
            />
          </div>
        </div>
      </div>

      {/* Time / Location */}
      <div className="settings-section">
        <h2 className="settings-section-label">Location / Time</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Location</span>
            <span className="settings-hint">Used for weather</span>
          </div>
          <div className="settings-right settings-control">
            <LocationPicker
              value={location}
              placeHolder={location}
              onChange={(city, tz, lat, lon) => {
                if (city === null) {
                  setDirty(false);
                } else {
                  setLocation(city);
                  if (tz) setTimeZone(tz);
                  if (lat != null) setLatitude(lat);
                  if (lon != null) setLongitude(lon);
                  setDirty(true);
                  setSaved(false);
                }
              }}
            />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Timezone</span>
            <span className="settings-hint">Auto-set from city</span>
          </div>
          <div className="settings-right settings-control">
            <div className="settings-input settings-input--readonly">
              {formatTimezone(timeZone)}
            </div>
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Clock format</span>
          </div>
          <div className="settings-right">
            <ToggleSwitch
              active={hour24}
              onToggle={() => {
                setHour24(!hour24);
                setDirty(true);
              }}
              label={hour24 ? '24-hour' : '12-hour'}
            />
          </div>
        </div>
      </div>

      {/* Bins */}
      <div className="settings-section">
        <h2 className="settings-section-label">Bins</h2>

        <div className="bin-list">
          {bins.map((bin, index) => {
            const isExpanded = expandedBins.has(bin.id);
            return (
              <div className={`bin-item ${isExpanded ? 'bin-item--expanded' : ''}`} key={bin.id}>
                <button
                  type="button"
                  className="bin-item-header"
                  onClick={() => toggleBin(bin.id)}
                  aria-expanded={isExpanded}
                >
                  <span className={`bin-item-chevron ${isExpanded ? 'bin-item-chevron--open' : ''}`}>▸</span>
                  <span className="cal-bin-dot" style={{ background: binColor(bin) }} />
                  <span className="bin-item-title">{binLabel(bin)}</span>
                  <span className="bin-item-summary">{binSummary(bin)}</span>
                  {bins.length > 1 && (
                    <span
                      role="button"
                      tabIndex={0}
                      className="bin-remove-btn"
                      onClick={(e) => { e.stopPropagation(); removeBin(bin.id); }}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); removeBin(bin.id); } }}
                      aria-label={`Remove bin ${index + 1}`}
                    >
                      ×
                    </span>
                  )}
                </button>

                <div className={`bin-item-body ${isExpanded ? 'bin-item-body--expanded' : ''}`}>
                  <div className="bin-item-body-inner">
                    <div className="settings-row">
                      <div className="settings-label-wrapper">
                        <span className="settings-label">Type</span>
                      </div>
                      <div className="settings-right bin-picker-wrap">
                        <Picker
                          className="bin-picker"
                          value={bin.type}
                          options={binTypeOptions}
                          onChange={(value) => updateBinField(bin.id, 'type', value)}
                        />
                      </div>
                    </div>

                    {bin.type === 'other' && (
                      <div className="settings-row">
                        <div className="settings-label-wrapper">
                          <span className="settings-label">Name</span>
                        </div>
                        <div className="settings-right settings-control">
                          <InputBar
                            placeholder="e.g. Cardboard"
                            type="text"
                            value={bin.customName}
                            onChange={(value) => updateBinField(bin.id, 'customName', value)}
                          />
                        </div>
                      </div>
                    )}

                    <div className="settings-row">
                      <div className="settings-label-wrapper">
                        <span className="settings-label">Collection day</span>
                      </div>
                      <div className="settings-right bin-picker-wrap">
                        <Picker
                          className="bin-picker"
                          value={String(bin.day)}
                          options={dayOptions}
                          onChange={(value) => updateBinField(bin.id, 'day', Number(value))}
                        />
                      </div>
                    </div>

                    <div className="settings-row">
                      <div className="settings-label-wrapper">
                        <span className="settings-label">Frequency</span>
                      </div>
                      <div className="settings-right bin-picker-wrap">
                        <Picker
                          className="bin-picker"
                          value={bin.frequency}
                          options={frequencyOptions}
                          onChange={(value) => updateBinField(bin.id, 'frequency', value)}
                        />
                      </div>
                    </div>

                    {bin.frequency === 'fortnightly' && (
                      <div className="settings-row">
                        <div className="settings-label-wrapper">
                          <span className="settings-label">Collected</span>
                          <span className="settings-hint">Tap any date this bin goes out</span>
                        </div>
                        <div className="settings-right bin-picker-wrap">
                          <DatePicker
                            className="bin-picker"
                            value={toISODate(nextCollectionDates(bin, new Date(), 1)[0] ?? new Date())}
                            isMarked={(d) => isCollectionDay(bin, d)}
                            onChange={(iso) => {
                              const [y, m, d] = iso.split('-').map(Number);
                              updateBin(bin.id, { anchorDate: iso, day: new Date(y, m - 1, d).getDay() });
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {bin.frequency === 'monthly' && (
                      <div className="settings-row">
                        <div className="settings-label-wrapper">
                          <span className="settings-label">Week of month</span>
                          <span className="settings-hint">e.g. 1st {dayOptions[Number(bin.day)]?.label}</span>
                        </div>
                        <div className="settings-right bin-picker-wrap">
                          <Picker
                            className="bin-picker"
                            value={String(bin.weekOfMonth ?? 1)}
                            options={weekOfMonthOptions}
                            onChange={(v) => updateBinField(bin.id, 'weekOfMonth', Number(v))}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button type="button" className="add-bin-btn" onClick={addBin}>
          + Add bin
        </button>

        {(() => { const upcoming = upcomingBinDays(); return (
        <div className="bin-preview">
          <div className="bin-preview-heading">Next 2 weeks</div>
          {upcoming.length === 0 ? (
            <div className="bin-preview-empty">No collections in the next 2 weeks</div>
          ) : upcoming.map(({ date, due }) => (
            <div key={date.toISOString()} className="bin-preview-row">
              <div className="bin-preview-date">
                <span className="bin-preview-weekday">
                  {date.toLocaleDateString('en-AU', { weekday: 'short' })}
                </span>
                <span className="bin-preview-day">
                  {date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}
                </span>
              </div>
              <div className="bin-preview-bins">
                {due.map(b => (
                  <span key={b.id} className="cal-bin-chip">
                    <span className="cal-bin-dot" style={{ background: binColor(b) }} />
                    {binLabel(b)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        ); })()}
      </div>

      {/* Weather */}
      <div className="settings-section">
        <h2 className="settings-section-label">Weather</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Units</span>
          </div>
          <div className="settings-right">
            <Picker value={tempUnits} options={tempUnitOptions} onChange={change(setTempUnits)} />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Speed</span>
          </div>
          <div className="settings-right">
            <Picker value={speedUnits} options={weatherSpeedOptions} onChange={change(setSpeedUnits)} />
          </div>
        </div>
      </div>

      {/* Fire danger */}
      <div className="settings-section">
        <h2 className="settings-section-label settings-section-label--action">
          Fire danger
          {fireAreas?.canLocate && (
            <button
              type="button"
              className="settings-mini-btn"
              disabled={fireLocating}
              onClick={() => { void locateFireAreas(); }}
            >
              {fireLocating ? 'Finding…' : 'Find from location'}
            </button>
          )}
        </h2>
        {fireAreas && fireAreas.providers.length > 1 && (
          <div className="settings-row">
            <div className="settings-label-wrapper">
              <span className="settings-label">Source</span>
            </div>
            <div className="settings-right">
              <Picker
                value={fireProvider}
                options={fireAreas.providers.map(p => ({ value: p.id, label: p.name }))}
                onChange={v => { setFireProvider(v); setFireDistrict(''); setFireCouncil(''); setDirty(true); }}
              />
            </div>
          </div>
        )}
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">{fireAreas?.districtLabel ?? 'Rating area'}</span>
            <span className="settings-hint">
              {fireLocateMsg.district ?? (fireAreas?.error ? 'List unavailable, try later' : 'Area for the rating')}
            </span>
          </div>
          <div className="settings-right">
            <Picker className="select-wrapper--wide" searchable searchPlaceholder="Search district…" value={fireDistrict} options={areaOptions(fireAreas?.districts, fireDistrict)} onChange={change(setFireDistrict)} />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">{fireAreas?.councilLabel ?? 'Ban area'}</span>
            <span className="settings-hint">{fireLocateMsg.council ?? 'Area for Total Fire Bans'}</span>
          </div>
          <div className="settings-right">
            <Picker className="select-wrapper--wide" searchable searchPlaceholder="Search local government…" value={fireCouncil} options={areaOptions(fireAreas?.councils, fireCouncil)} onChange={change(setFireCouncil)} />
          </div>
        </div>
      </div>

      {/* Media */}
      <div className="settings-section">
        <h2 className="settings-section-label">Media</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Music folder</span>
            <span className="settings-hint">Absolute path on server</span>
          </div>
          <div className="settings-right settings-control">
            <InputBar fileExplorer={true} placeholder="/c/Users/Username/Music" type="text" value={musicLocation} onChange={change(setMusicLocation)} />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Photos folder</span>
            <span className="settings-hint">Absolute path on server</span>
          </div>
          <div className="settings-right settings-control">
            <InputBar fileExplorer={true} placeholder="/c/Users/Username/Pictures" type="text" value={photoLocation} onChange={change(setPhotoLocation)} />
          </div>
        </div>
      </div>

      {/* Timers */}
      <div className="settings-section">
        <h2 className="settings-section-label">Timers</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Slideshow interval</span>
            <span className="settings-hint">Time between slides in minutes</span>
          </div>
          <div className="settings-right settings-control">
            <InputBar placeholder="Minutes" type="number" value={slideshowTimer} suffix="min" onChange={change(setSlideshowTimer)} />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Sleep timeout</span>
            <span className="settings-hint">Time before entering sleep mode</span>
          </div>
          <div className="settings-right settings-control">
            <InputBar placeholder="Minutes" type="number" value={idleTimeout} suffix="min" onChange={change(setIdleTimeout)} />
          </div>
        </div>
      </div>

      {/* Login */}
      <div className="settings-section">
        <h2 className="settings-section-label">Connected Accounts</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Google Account</span>
          </div>
          <div className="settings-right settings-control" >
            <GoogleAuthButton />
          </div>
        </div>
      </div>

      {/* Links */}
      <div className="settings-section">
        <h2 className="settings-section-label">Links</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Home Assistant</span>
            <span className="settings-hint">Open the full Home Assistant UI</span>
          </div>
          <div className="settings-right">
            <StyledButton
              placeholder="Open Home Assistant"
              primaryColour
              onPress={() => {
                const haUrl = config?.links.homeAssistant;
                if (!haUrl) {
                  alert('Home Assistant isn’t set up yet: add it under Connections at the top of Settings.');
                  return;
                }
                window.open(haUrl, 'home-assistant', 'noopener,noreferrer');
              }}
            />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Jellyfin</span>
            <span className="settings-hint">Open the full Jellyfin UI</span>
          </div>
          <div className="settings-right">
            <StyledButton
              placeholder="Open Jellyfin"
              primaryColour
              onPress={() => {
                const url = config?.links.jellyfin;
                if (!url) {
                  alert('Jellyfin isn’t set up yet: add it under Connections at the top of Settings.');
                  return;
                }
                window.open(url, 'jellyfin', 'noopener,noreferrer');
              }}
            />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Radarr</span>
            <span className="settings-hint">Open the full Radarr UI</span>
          </div>
          <div className="settings-right">
            <StyledButton
              placeholder="Open Radarr"
              primaryColour
              onPress={() => {
                const radarrUrl = config?.links.radarr;
                if (!radarrUrl) {
                  alert('Radarr isn’t set up yet: add it under Connections at the top of Settings.');
                  return;
                }
                window.open(radarrUrl, 'radarr', 'noopener,noreferrer');
              }}
            />
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Sonarr</span>
            <span className="settings-hint">Open the full Sonarr UI</span>
          </div>
          <div className="settings-right">
            <StyledButton
              placeholder="Open Sonarr"
              primaryColour
              onPress={() => {
                const sonarrUrl = config?.links.sonarr;
                if (!sonarrUrl) {
                  alert('Sonarr isn’t set up yet: add it under Connections at the top of Settings.');
                  return;
                }
                window.open(sonarrUrl, 'sonarr', 'noopener,noreferrer');
              }}
            />
          </div>
        </div>
      </div>

      {/* Data */}
      <div className="settings-section">
        <h2 className="settings-section-label">Data</h2>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Clean Up Duplicates</span>
            <span className="settings-hint">Remove duplicate recipes</span>
          </div>
          <div className="settings-right settings-control">
            {dedupeMsg && <span style={{ marginRight: 12, fontSize: 13, opacity: 0.8, alignContent: 'center' }}>{dedupeMsg}</span>}
            <button 
              onClick={handleDedupe} disabled={deduping}
              className="settings-button-delete"
              >
              {deduping ? 'Cleaning up…' : 'Clean'}
            </button>
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-label-wrapper">
            <span className="settings-label">Remove Data</span>
            <span className="settings-hint">Remove recipe data</span>
          </div>
          <div className="settings-right settings-control">
            {deleteAllMsg && <span style={{ marginRight: 12, fontSize: 13, opacity: 0.8, alignContent: 'center' }}>{deleteAllMsg}</span>}
            <button 
              onClick={handleDeleteAll} disabled={deletingAll}
              className="settings-button-delete"
              >
              {deduping ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      </div>

      <UpdateSection />

      {/* Save Bar */}
      <div className="settings-save-bar">
        {saved && <span className="settings-saved">✓ Saved</span>}
        <button
          onClick={save}
          disabled={!dirty || saving}
          className={`settings-save ${dirty ? 'settings-save--dirty' : 'settings-save--clean'}`}
        >
          {saving ? 'Saving...' : <div className="save-btn"><SaveIcon />Save</div>}
        </button>
      </div>
    </div>
  );
}