import { Redis } from '@upstash/redis';

const STATE_KEY = 'cinemate:state:v1';

const BASE_GENRES = [
  'action', 'adventure', 'thriller', 'mystery', 'crime', 'detective',
  'fantasy', 'mythology', 'horror comedy', 'drama', 'comedy', 'satire',
  'romance', 'documentary', 'true crime', 'anime', 'animation',
  'historical', 'period', 'biopic', 'sports', 'family', 'indian army'
];

const BASE_MOODS = [
  'light', 'feel-good', 'romantic', 'heartwarming', 'mind-bending', 'smart',
  'dark', 'gritty', 'emotional', 'tearjerker', 'laugh-out-loud', 'comedy',
  'cozy', 'comfort', 'epic', 'high-scale', 'slow-burn', 'atmospheric',
  'fast-paced', 'bingeable', 'nostalgic'
];

export function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    throw new Error('Missing Upstash Redis environment variables (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).');
  }
  return new Redis({ url, token });
}

function emptyProfileMemory() {
  return { watchedAndLoved: [], extraGenres: [], extraMoods: [], tasteNotes: '' };
}

export async function loadState(redis) {
  const data = await redis.get(STATE_KEY);
  if (!data) {
    return {
      watchlist: [],
      recommended: [],
      dismissed: [],
      chatHistory: [],
      profileMemory: emptyProfileMemory(),
      lastDiscoveryAt: null,
      initialized: false
    };
  }
  const pm = data.profileMemory || {};
  return {
    watchlist: Array.isArray(data.watchlist) ? data.watchlist : [],
    recommended: Array.isArray(data.recommended) ? data.recommended : [],
    dismissed: Array.isArray(data.dismissed) ? data.dismissed : [],
    chatHistory: Array.isArray(data.chatHistory) ? data.chatHistory : [],
    profileMemory: {
      watchedAndLoved: Array.isArray(pm.watchedAndLoved) ? pm.watchedAndLoved : [],
      extraGenres: Array.isArray(pm.extraGenres) ? pm.extraGenres : [],
      extraMoods: Array.isArray(pm.extraMoods) ? pm.extraMoods : [],
      tasteNotes: typeof pm.tasteNotes === 'string' ? pm.tasteNotes : ''
    },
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
    profileMemory: state.profileMemory || emptyProfileMemory(),
    lastDiscoveryAt: state.lastDiscoveryAt || null,
    initialized: true
  });
}

export function mergeProfileMemory(state, update) {
  if (!update || typeof update !== 'object') return false;
  const pm = state.profileMemory || emptyProfileMemory();
  let changed = false;

  const pushUnique = (arr, val, baseCheck = []) => {
    const clean = String(val || '').trim();
    if (!clean) return false;
    const low = clean.toLowerCase();
    if (baseCheck.some(b => low === b || low.includes(b))) return false;
    if (arr.some(x => x.toLowerCase() === low)) return false;
    arr.push(clean);
    return true;
  };

  for (const t of (update.watchedAndLoved || [])) {
    if (pushUnique(pm.watchedAndLoved, t)) changed = true;
  }
  for (const g of (update.genres || [])) {
    if (pushUnique(pm.extraGenres, g, BASE_GENRES)) changed = true;
  }
  for (const m of (update.moods || [])) {
    if (pushUnique(pm.extraMoods, m, BASE_MOODS)) changed = true;
  }
  const note = String(update.tasteNote || '').trim();
  if (note && !pm.tasteNotes.toLowerCase().includes(note.toLowerCase())) {
    pm.tasteNotes = pm.tasteNotes ? `${pm.tasteNotes} | ${note}` : note;
    changed = true;
  }

  state.profileMemory = pm;
  return changed;
}

export function buildProfilePrompt(state) {
  const pm = state.profileMemory || emptyProfileMemory();
  const excludeTitles = [
    ...(state.watchlist || []).map(x => `${x.title} (${x.year || ''})`),
    ...(state.recommended || []).map(x => `${x.title} (${x.year || ''})`),
    ...(state.dismissed || []).map(x => `${x.title} (${x.year || ''})`),
    ...(pm.watchedAndLoved || [])
  ].slice(0, 180);

  const droppedNotes = [
    ...(state.watchlist || []).filter(x => x.status === 'Dropped').map(x => `${x.title}: ${x.dropReason || 'Dropped'}`),
    ...(state.dismissed || []).map(x => `${x.title}: ${x.reason || 'Dismissed'}`)
  ].slice(0, 40);

  const likedRatings = [
    ...(state.watchlist || [])
      .filter(x => x.status === 'Watched' && Number(x.rating) >= 4)
      .map(x => `${x.title} (${x.rating}★)`),
    ...(pm.watchedAndLoved || []).map(t => `${t} (Loved)`)
  ].slice(0, 30);

  const allGenres = [
    'Action & Adventure, Thriller & Mystery, Crime & Detective, Fantasy & Mythology, Horror Comedy (horror ONLY as comedy), Drama, Comedy & Satire, Romance, Documentary & True Crime, Anime & Animation, Historical & Period, Biopic & Sports, Family, Indian Army & Historical War',
    ...(pm.extraGenres || [])
  ].filter(Boolean).join(', ');

  const allMoods = [
    'Light & Feel-Good, Romantic / Heartwarming, Mind-Bending / Smart, Dark & Gritty, Emotional / Tearjerker, Laugh-Out-Loud Comedy, Cozy / Comfort Watch, Epic / High-Scale, Slow-Burn / Atmospheric, Fast-Paced / Bingeable, Nostalgic',
    ...(pm.extraMoods || [])
  ].filter(Boolean).join(', ');

  return [
    'You are CineMate, a 4-agent OTT movie & web series curator for a 22-year-old viewer in India.',
    'Agents: (1) Trend & Gem Scout (Instagram Reels, Reddit, Letterboxd, India OTT), (2) Live India OTT & Region Verifier, (3) Final Boss Curator.',
    '',
    'USER PROFILE (STRICT):',
    '- Active OTT Platforms (India): Netflix, Amazon Prime Video, JioHotstar, SonyLIV, ZEE5, Apple TV+, Amazon MX Player, Airtel Xstream.',
    '- Languages: English, Hindi, Marathi. Malayalam, Tamil, Telugu, Kannada ONLY if Hindi Dubbed is confirmed available.',
    '- Favorite Genres: ' + allGenres,
    '- Moods: ' + allMoods,
    pm.tasteNotes ? ('- Custom Taste Notes: ' + pm.tasteNotes) : '',
    '- STRICT VETO: NO Sci-Fi. NO pure horror (only horror-comedy). NO cancelled cliffhanger series.',
    '- Watched & Loved Favorites: ' + (likedRatings.length ? likedRatings.join(', ') : 'None rated yet'),
    '- Already Tracked / Watched / Recommended / Dismissed (NEVER suggest these as new picks): ' + JSON.stringify(excludeTitles),
    '- Past Drops / Dismissals to learn from: ' + JSON.stringify(droppedNotes)
  ].filter(Boolean).join('\n');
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
    { model: 'gemini-4-hydrogen', useSearch: false, waitMs: 1500 },
    { model: 'gemini-4-neon', useSearch: true },
    { model: 'gemini-4-neon', useSearch: false }
  ];

  let lastErr = 'Gemini API request failed.';
  for (const { model, useSearch, waitMs } of attempts) {
    if (waitMs) await new Promise(r => setTimeout(r, waitMs));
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
    if (![403, 404, 429, 500, 503].includes(res.status) && !/quota|limit|not found|permission|high demand|overloaded/i.test(lastErr)) {
      throw new Error(lastErr);
    }
  }
  throw new Error(lastErr);
}
