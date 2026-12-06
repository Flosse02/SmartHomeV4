import { useState, useCallback } from 'react';

// Through this server's /api/jellyfin proxy: the API key never reaches the browser.

export interface JellyfinItem {
  Id: string;
  Name: string;
  AlbumArtist?: string;
  Artists?: string[];
  Album?: string;
  RunTimeTicks?: number;
  Type: string;
  ImageTags?: { Primary?: string };
}

export function useJellyfinLibrary() {
  const [results, setResults] = useState<JellyfinItem[]>([]);
  const [loading, setLoading] = useState(false);

  const search = useCallback(async (query: string) => {
    if (!query.trim()) { setResults([]); return; }
    setLoading(true);
    try {
      const res = await fetch(
        `/api/jellyfin/items?SearchTerm=${encodeURIComponent(query)}&IncludeItemTypes=Audio&Recursive=true&Limit=30`
      );
      const data = await res.json();
      setResults(data.Items ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  const getAlbums = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/jellyfin/items?IncludeItemTypes=MusicAlbum&Recursive=true&SortBy=DateCreated&SortOrder=Descending&Limit=20`
      );
      const data = await res.json();
      setResults(data.Items ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  const getAlbumTracks = useCallback(async (albumId: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/jellyfin/items?ParentId=${encodeURIComponent(albumId)}&IncludeItemTypes=Audio&Recursive=true&SortBy=IndexNumber`
      );
      const data = await res.json();
      setResults(data.Items ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  const imageUrl = (item: JellyfinItem) =>
    item.ImageTags?.Primary
      ? `/api/jellyfin/image/${encodeURIComponent(item.Id)}?maxHeight=60`
      : null;

  const ticksToTime = (ticks?: number) => {
    if (!ticks) return '';
    const s = Math.floor(ticks / 10_000_000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  return { results, loading, search, getAlbums, getAlbumTracks, imageUrl, ticksToTime };
}