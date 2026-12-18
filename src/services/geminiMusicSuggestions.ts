import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { SuggestedMusicTrack } from '../types.js';
import { searchGlobalYouTube } from './youtubeSearch.js';

interface RawGeminiSuggestion {
  title: string;
  artist: string;
  reason: string;
  searchQuery: string;
}

interface SuggestionCacheEntry {
  timestamp: number;
  suggestions: SuggestedMusicTrack[];
}

const SUGGESTION_CACHE = new Map<string, SuggestionCacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export class GeminiSuggestionError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'GeminiSuggestionError';
    this.statusCode = statusCode;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiSuggestionError(
      'Gemini API key is not configured. Please check Settings > Secrets.',
      503
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeError(err: any): GeminiSuggestionError {
  if (err instanceof GeminiSuggestionError) {
    return err;
  }

  const status = Number(err?.status || err?.statusCode || err?.code || 500);
  const rawMessage = String(err?.message || 'Failed to generate song suggestions.');

  if (
    status === 403 ||
    status === 400 && /API_KEY_INVALID|API key not valid/i.test(rawMessage) ||
    /PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMessage)
  ) {
    return new GeminiSuggestionError(
      'Invalid or unauthorized Gemini API key. Please check your key in Settings > Secrets.',
      status === 400 ? 400 : 403
    );
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
    return new GeminiSuggestionError(
      'Gemini API rate limit reached. Please wait a moment and try again.',
      429
    );
  }

  return new GeminiSuggestionError(
    'Unable to generate song suggestions right now. Please try again.',
    status >= 400 && status < 600 ? status : 500
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateRawSuggestionsWithRetry(
  title: string,
  artist: string,
  recentTitles: string[],
  forceRefresh: boolean
): Promise<RawGeminiSuggestion[]> {
  const ai = getGeminiClient();

  const avoidList = recentTitles
    .filter((t) => typeof t === 'string' && t.trim().length > 0)
    .slice(0, 8)
    .map((t) => `- ${t.trim()}`)
    .join('\n');

  const prompt = [
    `Last played track: "${title}"${artist ? ` by ${artist}` : ''}.`,
    'Recommend exactly 3 real, well-known or critically loved similar songs that match its mood, genre, tempo, production style, and musical vibe.',
    'Do not repeat the last played track.',
    avoidList ? `Avoid repeating these recently played tracks:\n${avoidList}` : '',
    forceRefresh ? 'Provide a fresh, distinct set of 3 recommendations.' : '',
    'For each song, include a concise reason (under 12 words) explaining why it fits, and a clean YouTube search query (song title + artist + official audio).',
  ]
    .filter(Boolean)
    .join('\n');

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a music curator for a shared listening room. Always recommend exactly 3 real songs that transition naturally after the last played track. Return valid JSON matching the schema.',
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: 'The exact song title.',
                },
                artist: {
                  type: Type.STRING,
                  description: 'The primary artist name.',
                },
                reason: {
                  type: Type.STRING,
                  description: 'Brief reason (under 12 words) why this song matches the last played track.',
                },
                searchQuery: {
                  type: Type.STRING,
                  description: 'YouTube search query to locate this song, e.g. "Song Title Artist official audio".',
                },
              },
              required: ['title', 'artist', 'reason', 'searchQuery'],
            },
          },
        },
      });

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new GeminiSuggestionError('Gemini returned no song suggestions.', 502);
      }

      const cleaned: RawGeminiSuggestion[] = parsed
        .filter((item: any) => item && typeof item.title === 'string' && item.title.trim())
        .slice(0, 3)
        .map((item: any) => ({
          title: item.title.trim(),
          artist: typeof item.artist === 'string' && item.artist.trim() ? item.artist.trim() : 'Unknown Artist',
          reason:
            typeof item.reason === 'string' && item.reason.trim()
              ? item.reason.trim()
              : 'Matches the mood of your last track',
          searchQuery:
            typeof item.searchQuery === 'string' && item.searchQuery.trim()
              ? item.searchQuery.trim()
              : `${item.title.trim()} ${item.artist || ''} official audio`.trim(),
        }));

      if (cleaned.length === 0) {
        throw new GeminiSuggestionError('Gemini returned no valid song suggestions.', 502);
      }

      return cleaned;
    } catch (err: any) {
      lastError = err;
      const status = Number(err?.status || err?.statusCode || 0);
      const isRetryable = status === 429 || status === 500 || status === 502 || status === 503 || status === 0;
      if (!isRetryable || attempt === maxAttempts) {
        throw normalizeError(err);
      }
      await sleep(350 * Math.pow(2, attempt - 1));
    }
  }

  throw normalizeError(lastError);
}

export interface SimilarSongsRequest {
  title: string;
  artist?: string;
  videoId?: string;
  recentTitles?: string[];
  forceRefresh?: boolean;
}

export async function getSimilarSongSuggestions(
  req: SimilarSongsRequest
): Promise<SuggestedMusicTrack[]> {
  const cleanTitle = (req.title || '').trim();
  const cleanArtist = (req.artist || '').trim();
  const cleanVideoId = (req.videoId || '').trim();
  const forceRefresh = Boolean(req.forceRefresh);
  const recentTitles = Array.isArray(req.recentTitles) ? req.recentTitles : [];

  if (!cleanTitle) {
    throw new GeminiSuggestionError('A track title is required to suggest similar songs.', 400);
  }

  const cacheKey = `${cleanVideoId || cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
  if (!forceRefresh) {
    const cached = SUGGESTION_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.suggestions;
    }
  }

  const rawSuggestions = await generateRawSuggestionsWithRetry(
    cleanTitle,
    cleanArtist,
    recentTitles,
    forceRefresh
  );

  // Resolve each Gemini recommendation to a playable YouTube track in parallel
  const usedIds = new Set<string>();
  if (cleanVideoId) usedIds.add(cleanVideoId);

  const searchResultsList = await Promise.all(
    rawSuggestions.map(async (item) => {
      try {
        const matches = await searchGlobalYouTube(item.searchQuery);
        return { item, matches };
      } catch {
        return { item, matches: [] };
      }
    })
  );

  const resolved: SuggestedMusicTrack[] = [];

  for (const { item, matches } of searchResultsList) {
    const picked = matches.find((m) => m.id && !usedIds.has(m.id)) || matches[0];
    if (picked && picked.id) {
      usedIds.add(picked.id);
      resolved.push({
        id: picked.id,
        title: item.title,
        artist: item.artist,
        thumbnail: picked.thumbnail || `https://img.youtube.com/vi/${picked.id}/hqdefault.jpg`,
        duration: picked.duration || '',
        genre: picked.genre,
        reason: item.reason,
      });
    }
  }

  if (resolved.length === 0) {
    throw new GeminiSuggestionError(
      'Could not resolve playable YouTube matches for the suggested tracks. Please try again.',
      502
    );
  }

  SUGGESTION_CACHE.set(cacheKey, {
    timestamp: Date.now(),
    suggestions: resolved,
  });

  return resolved;
}
