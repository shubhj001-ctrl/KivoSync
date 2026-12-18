import type { MusicTrack } from '../types';
import { searchMusicCatalog } from '../data/musicDatabase';

interface CacheEntry {
  timestamp: number;
  results: MusicTrack[];
}

const SEARCH_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache

/**
 * Extracts YouTube Video ID from standard URLs, shorts, embed links, or raw IDs.
 */
export function extractYouTubeId(urlOrId: string): string | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();

  // If it's already an 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Standard watch URL: youtube.com/watch?v=XYZ
  const watchMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (watchMatch && watchMatch[1]) {
    return watchMatch[1];
  }

  // Short URL: youtu.be/XYZ
  const shortMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (shortMatch && shortMatch[1]) {
    return shortMatch[1];
  }

  // Embed URL: youtube.com/embed/XYZ
  const embedMatch = trimmed.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/);
  if (embedMatch && embedMatch[1]) {
    return embedMatch[1];
  }

  // Shorts URL: youtube.com/shorts/XYZ
  const shortsMatch = trimmed.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/);
  if (shortsMatch && shortsMatch[1]) {
    return shortsMatch[1];
  }

  return null;
}

/**
 * Searches the entire global YouTube catalog for songs, tracks, artists, or direct URLs.
 */
export async function searchGlobalYouTube(query: string, genre?: string): Promise<MusicTrack[]> {
  const cleanQ = (query || '').trim();
  const cleanGenre = (genre || '').trim();

  // If empty query, return default curated catalog recommendations
  if (!cleanQ) {
    return searchMusicCatalog('', cleanGenre);
  }

  // Check cache to respond in < 1ms for repeated searches
  const cacheKey = `${cleanQ.toLowerCase()}::${cleanGenre.toLowerCase()}`;
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.results;
  }

  // Check if query is a direct video ID or YouTube URL
  const directId = extractYouTubeId(cleanQ);
  if (directId) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${directId}&format=json`
      );
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as any;
        const track: MusicTrack = {
          id: directId,
          title: data.title || `YouTube Video (${directId})`,
          artist: data.author_name || 'YouTube',
          thumbnail: `https://img.youtube.com/vi/${directId}/hqdefault.jpg`,
          duration: 'Direct Link',
          genre: 'Direct',
        };
        return [track];
      }
    } catch (e) {
      return [{
        id: directId,
        title: `YouTube Video (${directId})`,
        artist: 'YouTube',
        thumbnail: `https://img.youtube.com/vi/${directId}/hqdefault.jpg`,
        duration: 'YouTube',
      }];
    }
  }

  // Global YouTube Search Scraper
  try {
    const searchTerms = cleanGenre && cleanGenre !== 'All' ? `${cleanQ} ${cleanGenre}` : cleanQ;
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTerms)}&sp=EgIQAQ%253D%253D`;

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!response.ok) {
      return searchMusicCatalog(cleanQ, cleanGenre);
    }

    const html = await response.text();
    const match = html.match(/ytInitialData\s*=\s*({.+?});<\/script>/s) || html.match(/var ytInitialData\s*=\s*({.+?});/);

    if (!match || !match[1]) {
      return searchMusicCatalog(cleanQ, cleanGenre);
    }

    const parsed = JSON.parse(match[1]);
    const sections = parsed?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

    const tracks: MusicTrack[] = [];
    const seenIds = new Set<string>();

    for (const section of sections) {
      const contents = section?.itemSectionRenderer?.contents || [];
      for (const item of contents) {
        const v = item?.videoRenderer;
        if (!v || !v.videoId || seenIds.has(v.videoId)) continue;

        seenIds.add(v.videoId);

        const title = v.title?.runs?.map((r: any) => r.text).join('') || v.title?.simpleText || 'YouTube Video';
        const artist = v.ownerText?.runs?.map((r: any) => r.text).join('') || 'YouTube Artist';
        const duration = v.lengthText?.simpleText || '';

        tracks.push({
          id: v.videoId,
          title,
          artist,
          duration,
          thumbnail: `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`,
          genre: cleanGenre && cleanGenre !== 'All' ? cleanGenre : undefined,
        });

        if (tracks.length >= 30) break;
      }
      if (tracks.length >= 30) break;
    }

    if (tracks.length > 0) {
      SEARCH_CACHE.set(cacheKey, {
        timestamp: Date.now(),
        results: tracks,
      });
      return tracks;
    }
  } catch (err) {
    console.warn('[YouTube Global Search] Error occurred, using curated database fallback:', err);
  }

  // Graceful fallback to curated database
  return searchMusicCatalog(cleanQ, cleanGenre);
}

export interface YouTubeVideoResult {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views?: string;
  published?: string;
  thumbnail: string;
  category?: string;
}

interface VideoCacheEntry {
  timestamp: number;
  results: YouTubeVideoResult[];
}

const VIDEO_SEARCH_CACHE = new Map<string, VideoCacheEntry>();

const CATEGORY_DEFAULT_QUERIES: Record<string, string> = {
  Trending: 'trending videos 2025',
  Movies: 'official movie trailers 2025 4k',
  Gaming: 'gaming highlights gameplay 2025',
  Music: 'official music videos hits',
  Comedy: 'stand up comedy clips funny',
  Tech: 'tech reviews gadgets 2025',
  Documentary: 'short documentary nature science 4k',
  Sports: 'epic sports highlights top plays',
};

const FALLBACK_VIDEOS: YouTubeVideoResult[] = [
  {
    id: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 60fps 4K - Official Blender Open Movie',
    channel: 'Blender Foundation',
    duration: '10:34',
    views: '12M views',
    thumbnail: 'https://img.youtube.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    category: 'Movies',
  },
  {
    id: 'YE7VzlLtp-4',
    title: 'Sintel - Third Open Movie by Blender Foundation',
    channel: 'Blender Foundation',
    duration: '14:48',
    views: '6.8M views',
    thumbnail: 'https://img.youtube.com/vi/YE7VzlLtp-4/hqdefault.jpg',
    category: 'Movies',
  },
  {
    id: 'jfKfPfyJRdk',
    title: 'lofi hip hop radio - beats to relax/study to',
    channel: 'Lofi Girl',
    duration: 'LIVE',
    views: 'Live now',
    thumbnail: 'https://img.youtube.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    category: 'Music',
  },
  {
    id: 'LXb3EKWsInQ',
    title: 'COSTA RICA IN 4K 60fps HDR (Ultra HD)',
    channel: 'Jacob + Katie Schwarz',
    duration: '05:13',
    views: '92M views',
    thumbnail: 'https://img.youtube.com/vi/LXb3EKWsInQ/hqdefault.jpg',
    category: 'Documentary',
  },
  {
    id: 'dQw4w9WgXcQ',
    title: 'Rick Astley - Never Gonna Give You Up (Official 4K)',
    channel: 'Rick Astley',
    duration: '03:33',
    views: '1.6B views',
    thumbnail: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    category: 'Music',
  },
];

/**
 * Live YouTube video search library for "What to Watch" (supports search queries,
 * category browsing, and direct YouTube URLs / video IDs).
 */
export async function searchYouTubeVideos(
  query: string,
  category?: string
): Promise<YouTubeVideoResult[]> {
  const cleanQ = (query || '').trim();
  const cleanCategory = (category || 'Trending').trim();

  // Direct URL or 11-char video ID lookup
  const directId = extractYouTubeId(cleanQ);
  if (directId) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${directId}&format=json`
      );
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as any;
        return [
          {
            id: directId,
            title: data.title || `YouTube Video (${directId})`,
            channel: data.author_name || 'YouTube',
            duration: 'Direct Link',
            thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${directId}/hqdefault.jpg`,
            category: 'Direct',
          },
        ];
      }
    } catch {
      return [
        {
          id: directId,
          title: `YouTube Video (${directId})`,
          channel: 'YouTube',
          duration: 'Direct Link',
          thumbnail: `https://img.youtube.com/vi/${directId}/hqdefault.jpg`,
          category: 'Direct',
        },
      ];
    }
  }

  const effectiveQuery = cleanQ
    ? cleanCategory && cleanCategory !== 'All' && cleanCategory !== 'Trending'
      ? `${cleanQ} ${cleanCategory}`
      : cleanQ
    : CATEGORY_DEFAULT_QUERIES[cleanCategory] || CATEGORY_DEFAULT_QUERIES.Trending;

  const cacheKey = `vid::${effectiveQuery.toLowerCase()}`;
  const cached = VIDEO_SEARCH_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.results;
  }

  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(effectiveQuery)}&sp=EgIQAQ%253D%253D`;
    const response = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!response.ok) {
      return FALLBACK_VIDEOS;
    }

    const html = await response.text();
    const match =
      html.match(/ytInitialData\s*=\s*({.+?});<\/script>/s) ||
      html.match(/var ytInitialData\s*=\s*({.+?});/);

    if (!match || !match[1]) {
      return FALLBACK_VIDEOS;
    }

    const parsed = JSON.parse(match[1]);
    const sections =
      parsed?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents || [];

    const videos: YouTubeVideoResult[] = [];
    const seenIds = new Set<string>();

    for (const section of sections) {
      const contents = section?.itemSectionRenderer?.contents || [];
      for (const item of contents) {
        const v = item?.videoRenderer;
        if (!v || !v.videoId || seenIds.has(v.videoId)) continue;

        seenIds.add(v.videoId);

        const title =
          v.title?.runs?.map((r: any) => r.text).join('') ||
          v.title?.simpleText ||
          'YouTube Video';
        const channel =
          v.ownerText?.runs?.map((r: any) => r.text).join('') ||
          v.longBylineText?.runs?.map((r: any) => r.text).join('') ||
          'YouTube';
        const duration =
          v.lengthText?.simpleText ||
          (v.badges?.some((b: any) => b?.metadataBadgeRenderer?.label === 'LIVE') ? 'LIVE' : '');
        const views =
          v.shortViewCountText?.simpleText ||
          v.viewCountText?.simpleText ||
          v.viewCountText?.runs?.map((r: any) => r.text).join('') ||
          '';
        const published = v.publishedTimeText?.simpleText || '';
        const thumbs = v.thumbnail?.thumbnails;
        const bestThumb =
          (Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : '') ||
          `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`;

        videos.push({
          id: v.videoId,
          title,
          channel,
          duration,
          views,
          published,
          thumbnail: bestThumb,
          category: cleanCategory,
        });

        if (videos.length >= 24) break;
      }
      if (videos.length >= 24) break;
    }

    if (videos.length > 0) {
      VIDEO_SEARCH_CACHE.set(cacheKey, {
        timestamp: Date.now(),
        results: videos,
      });
      return videos;
    }
  } catch (err) {
    console.warn('[YouTube Video Search] Error occurred, falling back to curated list:', err);
  }

  return FALLBACK_VIDEOS;
}

