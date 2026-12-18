/**
 * YouTube utilities and synchronizer helpers
 */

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
 * Formats time in seconds to mm:ss or hh:mm:ss
 */
export function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const totalSecs = Math.floor(seconds);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;

  const paddedMins = mins.toString().padStart(2, '0');
  const paddedSecs = secs.toString().padStart(2, '0');

  if (hrs > 0) {
    return `${hrs}:${paddedMins}:${paddedSecs}`;
  }
  return `${paddedMins}:${paddedSecs}`;
}

export interface CuratedVideo {
  id: string;
  title: string;
  category: string;
  duration: string;
  thumbnail: string;
}

export const CURATED_WATCH_LIST: CuratedVideo[] = [
  {
    id: 'L_LUpnjgPso',
    title: 'Cosmos Laundromat - 4K Animated Sci-Fi Short Movie',
    category: 'Animation / Sci-Fi',
    duration: '12:10',
    thumbnail: 'https://img.youtube.com/vi/L_LUpnjgPso/hqdefault.jpg',
  },
  {
    id: 'WhWc3b3KhnY',
    title: 'Spring - Blender Open Movie (Award Winning)',
    category: 'Fantasy / Adventure',
    duration: '07:44',
    thumbnail: 'https://img.youtube.com/vi/WhWc3b3KhnY/hqdefault.jpg',
  },
  {
    id: 'eRsGyueVLvQ',
    title: 'Sita Sings the Blues - Full Feature Animation Film',
    category: 'Feature Film',
    duration: '1:21:55',
    thumbnail: 'https://img.youtube.com/vi/eRsGyueVLvQ/hqdefault.jpg',
  },
  {
    id: '1La4QzGeaaQ',
    title: '4K Switzerland Cinematic Drone Relaxation Film with Calming Music',
    category: 'Cinematic 4K Nature',
    duration: '3:00:15',
    thumbnail: 'https://img.youtube.com/vi/1La4QzGeaaQ/hqdefault.jpg',
  },
  {
    id: 'jfKfPfyJRdk',
    title: 'Lofi Hip Hop Radio - Beats to Relax/Study to',
    category: 'Music / Chill',
    duration: 'LIVE',
    thumbnail: 'https://img.youtube.com/vi/jfKfPfyJRdk/hqdefault.jpg',
  },
  {
    id: 'Bey4XXJAqS8',
    title: 'Big Buck Bunny - 4K 60fps Open Source Masterpiece',
    category: 'Classic Short',
    duration: '09:56',
    thumbnail: 'https://img.youtube.com/vi/Bey4XXJAqS8/hqdefault.jpg',
  },
];
