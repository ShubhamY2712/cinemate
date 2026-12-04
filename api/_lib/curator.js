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

  for (const rawT of (update.watchedAndLoved || [])) {
    const clean = String(rawT || '').trim();
    if (!clean) continue;
    const base = clean.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
    const hasYear = /\(\d{4}\)/.test(clean);
    const idx = pm.watchedAndLoved.findIndex(x => x.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === base);
    if (idx >= 0) {
      const prev = pm.watchedAndLoved[idx];
      if (hasYear && prev.toLowerCase() !== clean.toLowerCase()) {
        pm.watchedAndLoved[idx] = clean;
        changed = true;
      }
    } else {
      pm.watchedAndLoved.push(clean);
      changed = true;
    }
  }
  for (const g of (update.genres || [])) {
    if (pushUnique(pm.extraGenres, g, BASE_GENRES)) changed = true;
  }
  for (const m of (update.moods || [])) {
    if (pushUnique(pm.extraMoods, m, BASE_MOODS)) changed = true;
  }
  if (update.watchedRatings && typeof update.watchedRatings === 'object') {
    pm.watchedRatings = pm.watchedRatings || {};
    for (const [k, v] of Object.entries(update.watchedRatings)) {
      const num = Math.max(1, Math.min(5, Math.round(Number(v) * 2) / 2));
      if (!isNaN(num) && k.trim()) {
        const base = k.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
        pm.watchedRatings[base] = num;
        changed = true;
      }
    }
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
    'You are CineMate, a multi-agent OTT movie & web series curator for a 22-year-old viewer in India.',
    'Agents: (1) Trend & Gem Scout (Instagram Reels, Reddit, Letterboxd, India OTT), (2) Live India OTT & Region Verifier, (3) Binge & Pacing Advisor (ONLY for Web Series: compute episode count × runtime = total binge hours & weekend fit), (4) Sequel & Watch-Order Mapper (ONLY when a title has prequels, sequels, spin-offs, or multiple seasons: map exact watch order + India OTT per part), (5) Final Boss Curator.',
    '',
    'USER PROFILE (STRICT):',
    '- Active OTT Platforms (India): Netflix, Amazon Prime Video, JioHotstar, SonyLIV, ZEE5, Apple TV+, Amazon MX Player, Airtel Xstream.',
    '- Languages: English, Hindi, Marathi. Malayalam, Tamil, Telugu, Kannada ONLY if Hindi Dubbed is confirmed available.',
    '- Favorite Genres: ' + allGenres,
    '- Moods: ' + allMoods,
    pm.tasteNotes ? ('- Custom Taste Notes: ' + pm.tasteNotes) : '',
    '- STRICT VETO: NO Sci-Fi. NO pure horror (only horror-comedy).',
    '- Watched & Loved Favorites: ' + (likedRatings.length ? likedRatings.join(', ') : 'None rated yet'),
    '- Already Tracked / Watched / Recommended / Dismissed (NEVER suggest these as new picks): ' + JSON.stringify(excludeTitles),
    '- Past Drops / Dismissals to learn from: ' + JSON.stringify(droppedNotes)
  ].filter(Boolean).join('\n');
}

function normalizeIndiaOttName(name) {
  const s = String(name || '').toLowerCase();
  if (s.includes('netflix')) return 'Netflix';
  if (s.includes('amazon') || s.includes('prime')) return 'Prime Video';
  if (s.includes('hotstar') || s.includes('jio')) return 'JioHotstar';
  if (s.includes('sony')) return 'SonyLIV';
  if (s.includes('zee5')) return 'ZEE5';
  if (s.includes('apple')) return 'Apple TV+';
  if (s.includes('mx')) return 'Amazon MX Player';
  if (s.includes('xstream') || s.includes('airtel')) return 'Airtel Xstream';
  return name;
}

function formatRuntime(mins) {
  const m = Number(mins);
  if (!m || isNaN(m)) return '';
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h ? `${h}h ${rem}m` : `${rem}m`;
}

export async function fetchTmdbIndiaInfo(title, year = '', type = 'auto') {
  const tmdbKey = process.env.TMDB_API_KEY;
  const empty = { poster: '', ott: '', ottTag: '', tmdbLink: '', year: '', runtime: '', seasons: '', overview: '', mediaType: type === 'series' ? 'series' : 'movie' };
  if (!tmdbKey || !title) return empty;
  try {
    let media = type === 'series' ? 'tv' : (type === 'movie' ? 'movie' : 'multi');
    let searchUrl = `https://api.themoviedb.org/3/search/${media}?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(title)}`;
    if (year && media === 'movie') searchUrl += `&year=${encodeURIComponent(year)}`;
    if (year && media === 'tv') searchUrl += `&first_air_date_year=${encodeURIComponent(year)}`;

    const res = await fetch(searchUrl);
    if (!res.ok) return empty;
    const data = await res.json();
    let results = (data.results || []).filter(r => r.media_type ? (r.media_type === 'movie' || r.media_type === 'tv') : true);
    if (year && results.length > 1) {
      const exact = results.find(r => String(r.release_date || r.first_air_date || '').startsWith(String(year)));
      if (exact) results = [exact];
    }
    const hit = results[0];
    if (!hit) return empty;
    if (media === 'multi') media = hit.media_type === 'tv' ? 'tv' : 'movie';

    const poster = hit.poster_path ? `https://image.tmdb.org/t/p/w500${hit.poster_path}` : '';
    const relYear = String((hit.release_date || hit.first_air_date || '')).slice(0, 4);
    let runtime = '';
    let seasons = '';
    let ott = '';
    let ottTag = '';
    let tmdbLink = '';

    try {
      const [detRes, pRes] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/${media}/${hit.id}?api_key=${encodeURIComponent(tmdbKey)}`),
        fetch(`https://api.themoviedb.org/3/${media}/${hit.id}/watch/providers?api_key=${encodeURIComponent(tmdbKey)}`)
      ]);
      if (detRes.ok) {
        const det = await detRes.json();
        if (media === 'movie' && det.runtime) {
          runtime = formatRuntime(det.runtime);
        } else if (media === 'tv') {
          const sCount = det.number_of_seasons || 0;
          const eCount = det.number_of_episodes || 0;
          const epMin = (det.episode_run_time && det.episode_run_time[0]) || 0;
          seasons = sCount ? `${sCount} Season${sCount > 1 ? 's' : ''}${eCount ? ` (${eCount} Eps)` : ''}` : '';
          runtime = epMin ? `~${epMin}m/ep` : '';
        }
      }
      if (pRes.ok) {
        const pData = await pRes.json();
        const inData = pData?.results?.IN;
        if (inData) {
          tmdbLink = inData.link || '';
          const flat = inData.flatrate || [];
          const rent = inData.rent || inData.buy || [];
          if (flat.length) {
            ott = normalizeIndiaOttName(flat[0].provider_name);
            ottTag = 'Included';
          } else if (rent.length) {
            ott = normalizeIndiaOttName(rent[0].provider_name);
            ottTag = 'Rent';
          }
        }
      }
    } catch {}

    return { poster, ott, ottTag, tmdbLink, year: relYear, runtime, seasons, overview: hit.overview || '', mediaType: media === 'tv' ? 'series' : 'movie' };
  } catch {
    return empty;
  }
}

export async function lookupTmdbFromQuery(message) {
  const tmdbKey = process.env.TMDB_API_KEY;
  if (!tmdbKey || !message || message.length > 180) return null;
  const cleaned = String(message)
    .replace(/\b(tell me about|show me|details of|demo using|format demo|have you|i watched and loved|watched and loved|similar to|recommend|on netflix|on prime|on hotstar|on jiohotstar|on sonyliv|on zee5|movie|series|web series|please|save to profile)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s:'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 2) return null;
  try {
    const res = await fetch(`https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleaned)}`);
    if (!res.ok) return null;
    const data = await res.json();
    const hit = (data.results || []).find(r => r.media_type === 'movie' || r.media_type === 'tv');
    if (!hit) return null;
    const type = hit.media_type === 'tv' ? 'series' : 'movie';
    const title = hit.title || hit.name || cleaned;
    const info = await fetchTmdbIndiaInfo(title, '', type);
    return { title, type, ...info };
  } catch {
    return null;
  }
}

export async function fetchTmdbPoster(title, year, type) {
  const info = await fetchTmdbIndiaInfo(title, year, type);
  return info.poster;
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

export async function syncWatchlistAndHealPosters(state) {
  let mutated = false;
  const now = new Date().toISOString();
  const watchlist = Array.isArray(state.watchlist) ? state.watchlist : [];
  const rawLoved = Array.isArray(state.profileMemory?.watchedAndLoved) ? state.profileMemory.watchedAndLoved : [];

  // 0. Deduplicate watchedAndLoved (prefer dated entry like "Title (2026)" over undated "Title")
  const dedupedLoved = [];
  for (const rawTitle of rawLoved) {
    const clean = String(rawTitle || '').trim();
    if (!clean) continue;
    const base = clean.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
    const hasYear = /\(\d{4}\)/.test(clean);
    const idx = dedupedLoved.findIndex(x => x.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === base);
    if (idx >= 0) {
      if (hasYear && dedupedLoved[idx].toLowerCase() !== clean.toLowerCase()) {
        dedupedLoved[idx] = clean;
        mutated = true;
      } else {
        mutated = true; // dropped duplicate
      }
    } else {
      dedupedLoved.push(clean);
    }
  }
  if (state.profileMemory && dedupedLoved.length !== rawLoved.length) {
    state.profileMemory.watchedAndLoved = dedupedLoved;
    mutated = true;
  }

  const VERIFIED_2026_OVERRIDES = {
    'little house on the prairie': {
      type: 'series',
      year: '2026',
      ott: 'Netflix',
      ottTag: 'Included',
      runtime: '1 Season (8 Eps • 42-57m)',
      genres: ['Historical & Period', 'Family', 'Drama'],
      language: 'English',
      mood: ['Cozy / Comfort Watch', 'Emotional / Tearjerker'],
      hook: 'Based on Laura Ingalls Wilder’s classic books, the Ingalls family builds a new life on the 19th-century Western frontier.',
      poster: 'https://thumb.wikimedia.org/wikipedia/en/thumb/5/59/Little_House_in_the_Prairie_Netflix_poster.jpeg/250px-Little_House_in_the_Prairie_Netflix_poster.jpeg',
      url: 'https://www.netflix.com/title/81748089'
    },
    'akka': {
      type: 'series',
      year: '2026',
      ott: 'Netflix',
      ottTag: 'Included',
      runtime: '1 Season (5 Eps)',
      genres: ['Crime & Thriller', 'Drama', 'Historical & Period'],
      language: 'Hindi',
      mood: ['Intense & Gritty', 'Mind-Bending / Edge of Seat'],
      hook: 'Set in 1980s Pernuru—a kingdom ruled by women for 800 years—matriarch Bhavani faces a ruthless rebel threatening her legacy.',
      poster: 'https://dnm.nflximg.net/api/v6/s0XAg4q_jvYbSSbLvySyUsliNSg/AAAAQfB-f2RV6chTAygZJvxiIFJGXa8dWGKqva3QZ4N7a4x0T2H8z5utA8wYBOoOKIyXl39cXEus2ypqLeKJWdHpwLW7WGfbXpEn7QXgfrcNz17grVkDb-h9n3pcP5apWJVKcWut_NrnIoD_G39dNFETQJx8vok.jpg?r=848',
      url: 'https://www.netflix.com/title/81772076'
    },
    'musafir cafe': {
      type: 'series',
      year: '2026',
      ott: 'Netflix',
      ottTag: 'Included',
      runtime: '1 Season (8 Eps • 35-42m)',
      genres: ['Comedy & Romance', 'Drama'],
      language: 'Hindi',
      mood: ['Romantic & Feel-Good', 'Nostalgic', 'Emotional / Tearjerker'],
      hook: 'Based on Divya Prakash Dubey’s novel, Chander shares an unforgettable bond with Sudha before building a life in the hills with Preeti.',
      poster: 'https://images.ctfassets.net/4cd45et68cgf/3IzsLCLGC7jdsuNjX9N7aw/8e79bb495840d0643c06f7e1dfa48bb4/NFIN_Clip_Musafir_Cafe_16x9_BothCouples.png?w=2000',
      url: 'https://www.netflix.com/search?q=Musafir%20Cafe'
    }
  };

  // 1. Sync Watched & Loved -> ★ Watched Vault (create or overwrite stale year/poster/type)
  for (const cleanTitle of dedupedLoved) {
    const yearMatch = cleanTitle.match(/\((\d{4})\)/);
    const explicitYear = yearMatch ? yearMatch[1] : '';
    const baseTitle = cleanTitle.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
    const baseLow = baseTitle.toLowerCase();

    const matchingIndices = [];
    watchlist.forEach((w, idx) => {
      const wt = String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
      if (wt === baseLow) matchingIndices.push(idx);
    });

    // Remove duplicate entries for the same title if any
    if (matchingIndices.length > 1) {
      for (let k = matchingIndices.length - 1; k >= 1; k--) {
        watchlist.splice(matchingIndices[k], 1);
      }
      mutated = true;
    }

    const ov = VERIFIED_2026_OVERRIDES[baseLow];
    const customRating = state.profileMemory?.watchedRatings?.[baseLow];
    const existing = watchlist.find(w => String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === baseLow);
    if (existing) {
      const yearMismatch = explicitYear && String(existing.year || '') !== explicitYear;
      if (customRating && Number(existing.rating) !== customRating) {
        existing.rating = customRating;
        existing.updatedAt = now;
        mutated = true;
      }
      if (existing.status !== 'Watched') {
        existing.status = 'Watched';
        existing.rating = customRating || existing.rating || 5;
        existing.watchedAt = existing.watchedAt || now;
        existing.updatedAt = now;
        mutated = true;
      }
      if (ov && (existing.poster !== ov.poster || existing.type !== ov.type || existing.ott !== ov.ott || existing.year !== ov.year)) {
        Object.assign(existing, ov, { title: baseTitle, updatedAt: now });
        mutated = true;
      } else if (!ov && (yearMismatch || (existing.id && String(existing.id).startsWith('loved_') && !existing.poster))) {
        const tmdb = await fetchTmdbIndiaInfo(baseTitle, explicitYear || existing.year, 'auto');
        existing.title = baseTitle;
        if (tmdb.mediaType) existing.type = tmdb.mediaType;
        if (explicitYear) existing.year = explicitYear;
        else if (tmdb.year) existing.year = tmdb.year;
        if (yearMismatch) existing.poster = tmdb.poster || '';
        else if (tmdb.poster) existing.poster = tmdb.poster;
        if (tmdb.ott) existing.ott = tmdb.ott;
        if (tmdb.tmdbLink) existing.url = tmdb.tmdbLink;
        if (tmdb.overview && (!existing.hook || yearMismatch)) existing.hook = tmdb.overview;
        existing.updatedAt = now;
        mutated = true;
      }
    } else if (ov) {
      const slug = baseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
      watchlist.push({
        id: 'loved_' + slug,
        section: 'active',
        title: baseTitle,
        status: 'Watched',
        rating: customRating || 5,
        watchedAt: now,
        addedAt: now,
        progressNote: '',
        dropReason: '',
        parts: [],
        ...ov
      });
      mutated = true;
    } else {
      const tmdb = await fetchTmdbIndiaInfo(baseTitle, explicitYear, 'auto');
      const slug = baseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || Math.random().toString(36).slice(2, 8);
      watchlist.push({
        id: 'loved_' + slug,
        type: tmdb.mediaType || (tmdb.seasons ? 'series' : 'movie'),
        section: 'active',
        title: baseTitle,
        year: explicitYear || tmdb.year || '',
        ott: tmdb.ott || 'Check OTT',
        ottTag: tmdb.ottTag || 'Included',
        runtime: tmdb.runtime || (tmdb.seasons ? `${tmdb.seasons} Season(s)` : ''),
        genres: ['Watched & Loved'],
        language: 'English / Hindi',
        mood: ['Favorite'],
        hook: tmdb.overview || 'Synced from your Watched & Loved list.',
        poster: tmdb.poster || '',
        url: tmdb.tmdbLink || '',
        status: 'Watched',
        rating: customRating || 5,
        watchedAt: now,
        addedAt: now,
        progressNote: '',
        dropReason: '',
        parts: []
      });
      mutated = true;
    }
  }

  // 2. Heal missing or IMPAwards posters using official TMDB posters
  const toHeal = watchlist.filter(w => !w.poster || String(w.poster).includes('impawards.com')).slice(0, 12);
  if (toHeal.length) {
    await Promise.all(toHeal.map(async (item) => {
      const tmdb = await fetchTmdbIndiaInfo(item.title, item.year, item.type);
      if (tmdb.poster) {
        item.poster = tmdb.poster;
        if (!item.url && tmdb.tmdbLink) item.url = tmdb.tmdbLink;
        item.updatedAt = now;
        mutated = true;
      } else if (String(item.poster || '').includes('impawards.com')) {
        item.poster = '';
        mutated = true;
      }
    }));
  }

  state.watchlist = watchlist;
  return mutated;
}
