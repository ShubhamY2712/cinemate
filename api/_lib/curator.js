import { Redis } from '@upstash/redis';

const STATE_KEY = 'cinemate:state:v1';

export function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    throw new Error('Missing Upstash Redis environment variables (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).');
  }
  return new Redis({ url, token });
}

export async function loadState(redis) {
  const data = await redis.get(STATE_KEY);
  if (!data) {
    return { watchlist: [], recommended: [], dismissed: [], chatHistory: [], lastDiscoveryAt: null, initialized: false };
  }
  return {
    watchlist: Array.isArray(data.watchlist) ? data.watchlist : [],
    recommended: Array.isArray(data.recommended) ? data.recommended : [],
    dismissed: Array.isArray(data.dismissed) ? data.dismissed : [],
    chatHistory: Array.isArray(data.chatHistory) ? data.chatHistory : [],
    lastDiscoveryAt: data.lastDiscoveryAt || null,
    initialized: Boolean(data.initialized)
  };
}

export async function saveState(redis, state) {
  await redis.set(STATE_KEY, {
    watchlist: state.watchlist || [],
    recommended: state.recommended || [],
    dismissed: state.dismissed || [],
    chatHistory: (state.chatHistory || []).slice(-60),
    lastDiscoveryAt: state.lastDiscoveryAt || null,
    initialized: true
  });
}

export function buildProfilePrompt(state) {
  const excludeTitles = [
    ...(state.watchlist || []),
    ...(state.recommended || []),
    ...(state.dismissed || [])
  ].map(x => `${x.title} (${x.year || ''})`).slice(0, 160);

  const droppedNotes = [
    ...(state.watchlist || []).filter(x => x.status === 'Dropped').map(x => `${x.title}: ${x.dropReason || 'Dropped'}`),
    ...(state.dismissed || []).map(x => `${x.title}: ${x.reason || 'Dismissed'}`)
  ].slice(0, 40);

  const likedRatings = (state.watchlist || [])
    .filter(x => x.status === 'Watched' && Number(x.rating) >= 4)
    .map(x => `${x.title} (${x.rating}★)`)
    .slice(0, 20);

  return [
    'You are CineMate, a 4-agent OTT movie & web series curator for a 22-year-old viewer in India.',
    'Agents: (1) Trend & Gem Scout (Instagram Reels, Reddit, Letterboxd, India OTT), (2) Live India OTT & Region Verifier, (3) Final Boss Curator.',
    '',
    'USER PROFILE (STRICT):',
    '- Active OTT Platforms (India): Netflix, Amazon Prime Video, JioHotstar, SonyLIV, ZEE5, Apple TV+, Amazon MX Player, Airtel Xstream.',
    '- Languages: English, Hindi, Marathi. Malayalam, Tamil, Telugu, Kannada ONLY if Hindi Dubbed is confirmed available.',
    '- Favorite Genres: Action & Adventure, Thriller & Mystery, Crime & Detective, Fantasy & Mythology, Horror Comedy (horror ONLY as comedy), Drama, Comedy & Satire, Romance, Documentary & True Crime, Anime & Animation, Historical & Period, Biopic & Sports, Family, Indian Army & Historical War.',
    '- 11 Moods: Light & Feel-Good, Romantic / Heartwarming, Mind-Bending / Smart, Dark & Gritty, Emotional / Tearjerker, Laugh-Out-Loud Comedy, Cozy / Comfort Watch, Epic / High-Scale, Slow-Burn / Atmospheric, Fast-Paced / Bingeable, Nostalgic.',
    '- STRICT VETO: NO Sci-Fi. NO pure horror (only horror-comedy). NO cancelled cliffhanger series.',
    '- High-Rated Favorites: ' + (likedRatings.length ? likedRatings.join(', ') : 'None rated yet'),
    '- Already Tracked / Recommended / Dismissed (NEVER repeat these unless explicitly asked): ' + JSON.stringify(excludeTitles),
    '- Past Drops / Dismissals to learn from: ' + JSON.stringify(droppedNotes)
  ].join('\n');
}

export async function fetchTmdbPoster(title, year, type) {
  const tmdbKey = process.env.TMDB_API_KEY;
  if (!tmdbKey || !title) return '';
  try {
    const media = type === 'series' ? 'tv' : 'movie';
    const url = `https://api.themoviedb.org/3/search/${media}?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(title)}${year ? `&year=${encodeURIComponent(year)}` : ''}`;
    const res = await fetch(url);
    if (!res.ok) return '';
    const data = await res.json();
    const hit = (data.results || [])[0];
    return hit && hit.poster_path ? `https://image.tmdb.org/t/p/w500${hit.poster_path}` : '';
  } catch {
    return '';
  }
}

export async function callGemini({ parts, temperature = 0.5 }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY environment variable.');
  }
  const attempts = [
    { model: 'gemini-4-hydrogen', useSearch: true },
    { model: 'gemini-4-hydrogen', useSearch: false },
    { model: 'gemini-4-neon', useSearch: true },
    { model: 'gemini-4-neon', useSearch: false }
  ];

  let lastErr = 'Gemini API request failed.';
  for (const { model, useSearch } of attempts) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
      contents: [{ parts }],
      generationConfig: { temperature }
    };
    if (useSearch) payload.tools = [{ google_search: {} }];

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok) {
      const candidateParts = data?.candidates?.[0]?.content?.parts || [];
      return candidateParts.map(p => p.text || '').join('\n').trim();
    }
    lastErr = data?.error?.message || `Gemini API error (${res.status})`;
    if (![403, 404, 429].includes(res.status) && !/quota|limit|not found|permission/i.test(lastErr)) {
      throw new Error(lastErr);
    }
  }
  throw new Error(lastErr);
}
