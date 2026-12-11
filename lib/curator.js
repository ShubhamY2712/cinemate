import crypto from 'node:crypto';
import { Redis } from '@upstash/redis';

const STATE_KEY = 'cinemate:state:v1';

const BASE_GENRES = [
  'action & adventure', 'thriller & mystery', 'crime & detective',
  'fantasy & mythology', 'horror comedy', 'drama', 'comedy & satire',
  'romance', 'documentary & true crime', 'anime & animation',
  'historical & period', 'biopic & sports', 'family',
  'indian army & historical war', 'comedy thriller', 'book adaptation'
];

function cleanExtraTags(list, baseLower) {
  const baseSet = new Set(baseLower.map((s) => s.replace(/\s+/g, ' ').trim().toLowerCase()));
  const seen = new Set();
  const out = [];
  for (const raw of (Array.isArray(list) ? list : [])) {
    const clean = String(raw || '')
      .replace(/\s*&\s*/g, ' & ')
      .replace(/\s*\/\s*/g, ' / ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (baseSet.has(low) || seen.has(low)) continue;
    seen.add(low);
    out.push(clean);
  }
  return out;
}

const BASE_MOODS = [
  'light & feel-good', 'romantic / heartwarming', 'mind-bending / smart',
  'dark & gritty', 'emotional / tearjerker', 'laugh-out-loud comedy',
  'cozy / comfort watch', 'epic / high-scale', 'slow-burn / atmospheric',
  'fast-paced / bingeable', 'nostalgic'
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
  return { watchedAndLoved: [], watchedRatings: {}, extraGenres: [], extraMoods: [], tasteNotes: '' };
}

export async function loadState(redis) {
  const data = await redis.get(STATE_KEY);
  if (!data) {
    return {
      watchlist: [],
      recommended: [],
      dismissed: [],
      cineradar: [],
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
    cineradar: Array.isArray(data.cineradar) ? data.cineradar : [],
    chatHistory: Array.isArray(data.chatHistory) ? data.chatHistory : [],
    profileMemory: {
      watchedAndLoved: Array.isArray(pm.watchedAndLoved) ? pm.watchedAndLoved : [],
      watchedRatings: (pm.watchedRatings && typeof pm.watchedRatings === 'object') ? pm.watchedRatings : {},
      extraGenres: cleanExtraTags(pm.extraGenres, BASE_GENRES),
      extraMoods: cleanExtraTags(pm.extraMoods, BASE_MOODS),
      tasteNotes: typeof pm.tasteNotes === 'string' ? pm.tasteNotes : ''
    },
    lastDiscoveryAt: data.lastDiscoveryAt || null,
    lastShiftRadarAt: data.lastShiftRadarAt || null,
    notifiedLiveIds: Array.isArray(data.notifiedLiveIds) ? data.notifiedLiveIds : [],
    notifiedSeasonIds: Array.isArray(data.notifiedSeasonIds) ? data.notifiedSeasonIds : [],
    notifiedOttAnnouncedIds: Array.isArray(data.notifiedOttAnnouncedIds) ? data.notifiedOttAnnouncedIds : [],
    pendingDiscoveryRetry: Boolean(data.pendingDiscoveryRetry),
    pendingDiscoveryLastAttemptAt: data.pendingDiscoveryLastAttemptAt || null,
    familyManScamVaultSyncV1: Boolean(data.familyManScamVaultSyncV1),
    familyManScamFixV2: Boolean(data.familyManScamFixV2),
    vaultCastBackfillV1: Boolean(data.vaultCastBackfillV1),
    goatSeedV1: Boolean(data.goatSeedV1),
    pickMoodCleanV1: Boolean(data.pickMoodCleanV1),
    pickTagNormV1: Boolean(data.pickTagNormV1),
    standardizeLibraryV1: Boolean(data.standardizeLibraryV1),
    initialized: Boolean(data.initialized)
  };
}

export async function saveState(redis, state) {
  await redis.set(STATE_KEY, {
    watchlist: state.watchlist || [],
    recommended: state.recommended || [],
    dismissed: state.dismissed || [],
    cineradar: Array.isArray(state.cineradar) ? state.cineradar : [],
    chatHistory: (state.chatHistory || []).slice(-60),
    profileMemory: state.profileMemory || emptyProfileMemory(),
    lastDiscoveryAt: state.lastDiscoveryAt || null,
    lastShiftRadarAt: state.lastShiftRadarAt || null,
    notifiedLiveIds: Array.isArray(state.notifiedLiveIds) ? state.notifiedLiveIds.slice(-200) : [],
    notifiedSeasonIds: Array.isArray(state.notifiedSeasonIds) ? state.notifiedSeasonIds.slice(-200) : [],
    notifiedOttAnnouncedIds: Array.isArray(state.notifiedOttAnnouncedIds) ? state.notifiedOttAnnouncedIds.slice(-200) : [],
    pendingDiscoveryRetry: Boolean(state.pendingDiscoveryRetry),
    pendingDiscoveryLastAttemptAt: state.pendingDiscoveryLastAttemptAt || null,
    familyManScamVaultSyncV1: Boolean(state.familyManScamVaultSyncV1),
    familyManScamFixV2: Boolean(state.familyManScamFixV2),
    vaultCastBackfillV1: Boolean(state.vaultCastBackfillV1),
    goatSeedV1: Boolean(state.goatSeedV1),
    pickMoodCleanV1: Boolean(state.pickMoodCleanV1),
    pickTagNormV1: Boolean(state.pickTagNormV1),
    standardizeLibraryV1: Boolean(state.standardizeLibraryV1),
    initialized: true
  });
}

export function mergeProfileMemory(state, update) {
  if (!update || typeof update !== 'object') return false;
  const pm = state.profileMemory || emptyProfileMemory();
  let changed = false;

  const pushUnique = (arr, val, baseCheck = []) => {
    const clean = String(val || '')
      .replace(/\s*&\s*/g, ' & ')
      .replace(/\s*\/\s*/g, ' / ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return false;
    const low = clean.toLowerCase();
    if (baseCheck.some(b => low === b)) return false;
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
  const seenExcl = new Set();
  const excludeTitles = [];
  for (const raw of [
    ...(state.watchlist || []).map(x => x.title),
    ...(state.recommended || []).map(x => x.title),
    ...(state.dismissed || []).map(x => x.title),
    ...(pm.watchedAndLoved || [])
  ]) {
    const clean = String(raw || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
    const low = clean.toLowerCase();
    if (clean && !seenExcl.has(low)) {
      seenExcl.add(low);
      excludeTitles.push(clean);
    }
    if (excludeTitles.length >= 180) break;
  }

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
    'Action & Adventure, Thriller & Mystery, Crime & Detective, Fantasy & Mythology, Horror Comedy (horror ONLY as comedy), Drama, Comedy & Satire, Comedy Thriller, Romance, Documentary & True Crime, Anime & Animation, Historical & Period, Biopic & Sports, Family, Indian Army & Historical War, Book Adaptation',
    ...(pm.extraGenres || [])
  ].filter(Boolean).join(', ');

  const allMoods = [
    'Light & Feel-Good, Romantic / Heartwarming, Mind-Bending / Smart, Dark & Gritty, Emotional / Tearjerker, Laugh-Out-Loud Comedy, Cozy / Comfort Watch, Epic / High-Scale, Slow-Burn / Atmospheric, Fast-Paced / Bingeable, Nostalgic',
    ...(pm.extraMoods || [])
  ].filter(Boolean).join(', ');

  const actorScores = {};
  const actressScores = {};
  const theatreWatches = [];
  const goatBenchmarks = [];
  for (const x of (state.watchlist || [])) {
    const isW = x.status === 'Watched' || (Array.isArray(x.parts) && x.parts.some(p => p.status === 'Watched'));
    if (!isW) continue;
    if (x.watchedVia === 'theatre') theatreWatches.push(`${x.title}${x.rating ? ` (${x.rating}★)` : ''}`);
    const goatParts = Array.isArray(x.parts) ? x.parts.filter(p => p.status === 'Watched' && p.isMasterpiece) : [];
    if (x.isMasterpiece) {
      goatBenchmarks.push(`${x.title} (GOAT 5★+)`);
    } else if (goatParts.length > 0) {
      goatBenchmarks.push(`${x.title} — ${goatParts.map(p => p.label || p.title).join(', ')} (GOAT 5★+)`);
    }
    const r = Number(x.rating || 0);
    const w = r >= 4.5 ? 2.5 : r >= 4 ? 1.7 : r >= 3 ? 1.0 : 0.7;
    const seen = new Set();
    for (const cp of (Array.isArray(x.castProfiles) ? x.castProfiles.slice(0, 8) : [])) {
      const n = String(cp?.name || '').trim();
      const g = Number(cp?.gender || 0);
      if (!n || (g !== 1 && g !== 2) || seen.has(n.toLowerCase())) continue;
      seen.add(n.toLowerCase());
      const map = g === 1 ? actressScores : actorScores;
      if (!map[n]) map[n] = { count: 0, score: 0 };
      map[n].count += 1;
      map[n].score += w;
    }
  }
  const topActorsList = Object.entries(actorScores)
    .sort((a, b) => b[1].count - a[1].count || b[1].score - a[1].score)
    .slice(0, 5)
    .map(([n, s]) => `${n} (${s.count})`);
  const topActressesList = Object.entries(actressScores)
    .sort((a, b) => b[1].count - a[1].count || b[1].score - a[1].score)
    .slice(0, 5)
    .map(([n, s]) => `${n} (${s.count})`);

  return [
    'You are CineMate, a multi-agent OTT movie & web series curator for a 22-year-old viewer in India.',
    'Agents: (1) Trend & Gem Scout (Instagram Reels, Reddit, Letterboxd, India OTT), (2) Live India OTT & Region Verifier, (3) Binge & Pacing Advisor (ONLY for Web Series: compute episode count × runtime = total binge hours & weekend fit), (4) Sequel & Watch-Order Mapper (ONLY when a title has prequels, sequels, spin-offs, or multiple seasons: map exact watch order + India OTT per part), (5) Final Boss Curator.',
    '',
    'USER PROFILE (STRICT):',
    '- Active OTT Platforms (India): Netflix, Amazon Prime Video, JioHotstar, SonyLIV, ZEE5, Apple TV+, Amazon MX Player, Airtel Xstream.',
    '- Languages: English, Hindi, Marathi. Malayalam, Tamil, Telugu, Kannada ONLY if Hindi Dubbed is confirmed available. For South Indian titles (Telugu, Tamil, Malayalam, Kannada), set the `ott` field STRICTLY to the Indian OTT platform(s) carrying the Hindi-dubbed audio track — NEVER include original-language-only platforms.',
    '- Favorite Genres: ' + allGenres,
    '- Moods: ' + allMoods,
    pm.tasteNotes ? ('- Custom Taste Notes: ' + pm.tasteNotes) : '',
    '- STRICT VETO: NO Sci-Fi. NO pure horror (only horror-comedy).',
    goatBenchmarks.length
      ? ('- ALL-TIME GOAT BENCHMARKS (North Star Masterpieces above 5★ — calibrate Cinepicks writing, craft, and payoff to this bar): ' + goatBenchmarks.slice(0, 15).join(', '))
      : '',
    '- Watched & Loved Favorites: ' + (likedRatings.length ? likedRatings.join(', ') : 'None rated yet'),
    topActorsList.length ? ('- Most Watched & Favourite Actors (positive affinity signal for Cinepicks): ' + topActorsList.join(', ')) : '',
    topActressesList.length ? ('- Most Watched & Favourite Actresses (positive affinity signal for Cinepicks): ' + topActressesList.join(', ')) : '',
    (topActorsList.length || topActressesList.length)
      ? '- Star Affinity Rule: When a genuinely strong, high-rated title starring one of these favourite actors or actresses is live on active India OTTs, you may feature it as a Star Spotlight pick — while STILL strictly obeying all language rules and NO Sci-Fi / NO pure horror vetoes.'
      : '',
    theatreWatches.length ? ('- Watched in Theatres (high-conviction cinema taste): ' + theatreWatches.join(', ')) : '',
    '- Already Tracked / Watched / Recommended / Dismissed (NEVER suggest these as new picks): ' + excludeTitles.join(', '),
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

export async function isYouTubeVideoPlayable(videoId) {
  const key = String(videoId || '').trim();
  if (!key || !/^[A-Za-z0-9_-]{6,20}$/.test(key)) return false;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${key}`)}&format=json`,
      { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CineMate/3.6)' } }
    );
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

async function findFallbackYouTubeTrailer(query) {
  const q = String(query || '').trim();
  if (!q) return '';
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3200);
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(`${q} official trailer`)}`,
      {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-IN,en;q=0.9'
        }
      }
    );
    if (!res.ok) return '';
    const html = await res.text();
    const matches = Array.from(html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)).map((m) => m[1]);
    const unique = Array.from(new Set(matches)).slice(0, 4);
    for (const id of unique) {
      if (await isYouTubeVideoPlayable(id)) return id;
    }
    return '';
  } catch {
    return '';
  } finally {
    clearTimeout(t);
  }
}

async function pickVerifiedYouTubeKey(videos, fallbackQuery = '') {
  const yt = (Array.isArray(videos) ? videos : []).filter((v) => v && v.site === 'YouTube' && v.key);
  const rank = (v) => {
    const typ = String(v.type || '').toLowerCase();
    const off = Boolean(v.official);
    if (typ === 'trailer' && off) return 0;
    if (typ === 'trailer') return 1;
    if (typ === 'teaser' && off) return 2;
    if (typ === 'teaser') return 3;
    return 4;
  };
  const ordered = [...yt].sort((a, b) => rank(a) - rank(b));
  const seen = new Set();
  for (const v of ordered) {
    const k = String(v.key).trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    if (seen.size > 5) break;
    if (await isYouTubeVideoPlayable(k)) return k;
  }
  if (fallbackQuery) {
    return await findFallbackYouTubeTrailer(fallbackQuery);
  }
  return '';
}

function avgEpisodeMinutes(episodes) {
  const valid = (Array.isArray(episodes) ? episodes : [])
    .map((e) => Number(e?.runtime || 0))
    .filter((n) => n >= 8 && n <= 180);
  if (!valid.length) return 0;
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
}

export async function fetchTmdbIndiaInfo(title, year = '', type = 'auto') {
  const tmdbKey = process.env.TMDB_API_KEY;
  const empty = {
    poster: '', backdrop: '', trailerKey: '', voteAverage: '', cast: [], castProfiles: [],
    ott: '', ottTag: '', tmdbLink: '', year: '', runtime: '', seasons: '',
    genres: [], overview: '', mediaType: type === 'series' ? 'series' : 'movie',
    nextEpisodeDate: '', nextSeasonNumber: 0,
    firstAirDate: '', indiaDigitalDate: '', indiaTheatricalDate: '', ottAvailableInIndia: false
  };
  if (!tmdbKey || !title) return empty;
  try {
    const cleanQuery = String(title || '')
      .replace(/\s*\((?:trilogy|duology|collection|series|hbo series|parts?\s*\d.*|\d+\s*[&,\-–]\s*\d+)\)\s*/gi, ' ')
      .replace(/\s*[—\-]\s*seasons?\s*\d.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim() || String(title || '').trim();
    const cleanYear = String(year || '').match(/\d{4}/)?.[0] || '';
    let media = type === 'series' ? 'tv' : (type === 'movie' ? 'movie' : 'multi');
    let searchUrl = `https://api.themoviedb.org/3/search/${media}?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanQuery)}`;
    if (cleanYear && media === 'movie') searchUrl += `&year=${encodeURIComponent(cleanYear)}`;
    if (cleanYear && media === 'tv') searchUrl += `&first_air_date_year=${encodeURIComponent(cleanYear)}`;

    const res = await fetch(searchUrl);
    if (!res.ok) return empty;
    const data = await res.json();
    let results = (data.results || []).filter(r => r.media_type ? (r.media_type === 'movie' || r.media_type === 'tv') : true);
    if (cleanYear && results.length > 1) {
      const exact = results.find(r => String(r.release_date || r.first_air_date || '').startsWith(String(cleanYear)));
      if (exact) results = [exact];
    }
    const hit = results[0];
    if (!hit) return empty;
    if (media === 'multi') media = hit.media_type === 'tv' ? 'tv' : 'movie';

    const poster = hit.poster_path ? `https://image.tmdb.org/t/p/w500${hit.poster_path}` : '';
    const backdrop = hit.backdrop_path ? `https://image.tmdb.org/t/p/w1280${hit.backdrop_path}` : '';
    const relYear = String((hit.release_date || hit.first_air_date || '')).slice(0, 4);
    let runtime = '';
    let seasons = '';
    let collectionParts = [];
    let seasonList = [];
    let ott = '';
    let ottTag = '';
    let tmdbLink = '';
    let trailerKey = '';
    let voteAverage = hit.vote_average ? Number(hit.vote_average).toFixed(1) : '';
    let tmdbGenres = [];
    let cast = [];
    let castProfiles = [];
    let nextEpisodeDate = '';
    let nextSeasonNumber = 0;
    let firstAirDate = media === 'tv' ? String(hit.first_air_date || '').slice(0, 10) : '';
    let indiaDigitalDate = '';
    let indiaTheatricalDate = '';
    let ottAvailableInIndia = false;

    try {
      const appendFields = media === 'movie' ? 'videos,credits,release_dates' : 'videos,credits';
      const [detRes, pRes] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/${media}/${hit.id}?api_key=${encodeURIComponent(tmdbKey)}&append_to_response=${appendFields}`),
        fetch(`https://api.themoviedb.org/3/${media}/${hit.id}/watch/providers?api_key=${encodeURIComponent(tmdbKey)}`)
      ]);
      if (detRes.ok) {
        const det = await detRes.json();
        if (det.vote_average) voteAverage = Number(det.vote_average).toFixed(1);
        if (Array.isArray(det.genres)) {
          tmdbGenres = det.genres.map(g => String(g?.name || '').trim()).filter(Boolean);
        }
        trailerKey = await pickVerifiedYouTubeKey(
          det.videos?.results || [],
          `${cleanQuery} ${relYear || year || ''}`.trim()
        );
        cast = (det.credits?.cast || []).slice(0, 5).map(c => c.name).filter(Boolean);
        castProfiles = (det.credits?.cast || [])
          .slice(0, 8)
          .filter(c => c && c.name)
          .map(c => ({
            name: String(c.name).trim(),
            gender: Number(c.gender || 0),
            profileUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : ''
          }));

        if (media === 'movie') {
          if (det.runtime) runtime = formatRuntime(det.runtime);
          const relResults = det.release_dates?.results || [];
          const inRel = relResults.find(r => r.iso_3166_1 === 'IN') || relResults.find(r => r.iso_3166_1 === 'US');
          const rList = inRel?.release_dates || [];
          const dig = rList.find(d => d.type === 4 && d.release_date);
          const thea = rList.find(d => (d.type === 3 || d.type === 2) && d.release_date);
          if (dig) indiaDigitalDate = String(dig.release_date).slice(0, 10);
          if (thea) indiaTheatricalDate = String(thea.release_date).slice(0, 10);
          if (det.belongs_to_collection && det.belongs_to_collection.id) {
            try {
              const colRes = await fetch(
                `https://api.themoviedb.org/3/collection/${det.belongs_to_collection.id}?api_key=${encodeURIComponent(tmdbKey)}`
              );
              if (colRes.ok) {
                const colData = await colRes.json();
                const rawParts = Array.isArray(colData?.parts) ? colData.parts : [];
                collectionParts = rawParts
                  .filter((p) => p && (p.title || p.original_title))
                  .sort((a, b) => String(a.release_date || '9999').localeCompare(String(b.release_date || '9999')))
                  .map((p, idx) => ({
                    label: `Part ${idx + 1}`,
                    title: String(p.title || p.original_title || '').trim(),
                    year: String(p.release_date || '').slice(0, 4),
                    status: 'To Watch'
                  }));
              }
            } catch {}
          }
        } else if (media === 'tv') {
          if (det.first_air_date) firstAirDate = String(det.first_air_date).slice(0, 10);
          const sCount = det.number_of_seasons || 0;
          const eCount = det.number_of_episodes || 0;
          let epMin =
            (Array.isArray(det.episode_run_time) && det.episode_run_time[0]) ||
            Number(det.last_episode_to_air?.runtime || 0) ||
            Number(det.next_episode_to_air?.runtime || 0) ||
            0;
          if (!epMin && hit.id && sCount >= 1) {
            try {
              const s1Res = await fetch(
                `https://api.themoviedb.org/3/tv/${hit.id}/season/1?api_key=${encodeURIComponent(tmdbKey)}`
              );
              if (s1Res.ok) {
                const s1Data = await s1Res.json();
                epMin = avgEpisodeMinutes(s1Data?.episodes);
              }
            } catch {}
          }
          seasons = sCount ? `${sCount} Season${sCount > 1 ? 's' : ''}${eCount ? ` (${eCount} Eps)` : ''}` : '';
          if (sCount === 1) {
            const partsSpec = ['Season 1'];
            if (eCount) partsSpec.push(`${eCount} Ep${eCount > 1 ? 's' : ''}`);
            if (epMin) partsSpec.push(`~${epMin}m/ep`);
            runtime = partsSpec.join(' · ');
          } else {
            runtime = epMin ? `~${epMin}m/ep` : '';
          }
          if (Array.isArray(det.seasons)) {
            seasonList = det.seasons
              .filter((s) => s && Number(s.season_number) >= 1)
              .sort((a, b) => Number(a.season_number) - Number(b.season_number))
              .map((s) => ({
                seasonNumber: Number(s.season_number),
                label: `S${s.season_number}`,
                title: s.name || `Season ${s.season_number}`,
                year: String(s.air_date || '').slice(0, 4),
                episodeCount: Number(s.episode_count || 0),
                poster: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : '',
                overview: String(s.overview || '').trim(),
                voteAverage: s.vote_average ? Number(s.vote_average).toFixed(1) : ''
              }));
          }
          if (det.next_episode_to_air && det.next_episode_to_air.air_date) {
            nextEpisodeDate = det.next_episode_to_air.air_date;
            nextSeasonNumber = det.next_episode_to_air.season_number || sCount;
          }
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
            ottAvailableInIndia = true;
          } else if (rent.length) {
            ott = normalizeIndiaOttName(rent[0].provider_name);
            ottTag = 'Rent';
          }
        }
      }
    } catch {}

    return {
      poster, backdrop, trailerKey, voteAverage, cast, castProfiles,
      ott, ottTag, tmdbLink, year: relYear, runtime, seasons, collectionParts, seasonList,
      genres: tmdbGenres, overview: hit.overview || '', mediaType: media === 'tv' ? 'series' : 'movie',
      nextEpisodeDate, nextSeasonNumber,
      firstAirDate, indiaDigitalDate, indiaTheatricalDate, ottAvailableInIndia
    };
  } catch {
    return empty;
  }
}

export async function fetchTmdbPartDetails({
  parentTitle = '',
  parentYear = '',
  partTitle = '',
  partYear = '',
  type = 'movie',
  seasonNumber = 0
} = {}) {
  const empty = {
    poster: '',
    backdrop: '',
    overview: '',
    year: partYear || '',
    runtime: '',
    voteAverage: '',
    trailerKey: '',
    cast: []
  };
  const tmdbKey = process.env.TMDB_API_KEY;
  if (!tmdbKey) return empty;
  try {
    const cleanPartTitle = String(partTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
    const cleanParentTitle = String(parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
    const isStandaloneAnthologySeries =
      type === 'series' &&
      Boolean(cleanPartTitle) &&
      !/^(?:season|s)\s*\d+$/i.test(cleanPartTitle) &&
      cleanPartTitle.toLowerCase() !== cleanParentTitle.toLowerCase();

    if (isStandaloneAnthologySeries) {
      const yrParam = partYear && /^\d{4}$/.test(String(partYear)) ? `&first_air_date_year=${encodeURIComponent(partYear)}` : '';
      let sRes = await fetch(
        `https://api.themoviedb.org/3/search/tv?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPartTitle)}${yrParam}`
      );
      let sData = sRes.ok ? await sRes.json() : { results: [] };
      let results = sData.results || [];
      if (!results.length && yrParam) {
        sRes = await fetch(
          `https://api.themoviedb.org/3/search/tv?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPartTitle)}`
        );
        sData = sRes.ok ? await sRes.json() : { results: [] };
        results = sData.results || [];
      }
      const hit = results[0];
      if (hit?.id) {
        const detRes = await fetch(
          `https://api.themoviedb.org/3/tv/${hit.id}?api_key=${encodeURIComponent(tmdbKey)}&append_to_response=videos,credits`
        );
        if (detRes.ok) {
          const det = await detRes.json();
          const verifiedKey = await pickVerifiedYouTubeKey(
            det.videos?.results || [],
            `${cleanPartTitle} ${det.first_air_date?.slice(0, 4) || partYear || ''}`.trim()
          );
          const epCount = Number(det.number_of_episodes || 0);
          let epRuntime =
            (Array.isArray(det.episode_run_time) && det.episode_run_time[0]) ||
            Number(det.last_episode_to_air?.runtime || 0) ||
            0;
          if (!epRuntime && hit.id) {
            try {
              const s1Res = await fetch(
                `https://api.themoviedb.org/3/tv/${hit.id}/season/1?api_key=${encodeURIComponent(tmdbKey)}`
              );
              if (s1Res.ok) epRuntime = avgEpisodeMinutes((await s1Res.json())?.episodes);
            } catch {}
          }
          const rtParts = [];
          if (epCount) rtParts.push(`${epCount} Ep${epCount > 1 ? 's' : ''}`);
          if (epRuntime) rtParts.push(`~${epRuntime}m/ep`);
          return {
            poster: det.poster_path ? `https://image.tmdb.org/t/p/w500${det.poster_path}` : '',
            backdrop: det.backdrop_path ? `https://image.tmdb.org/t/p/w1280${det.backdrop_path}` : '',
            overview: String(det.overview || '').trim(),
            year: String(det.first_air_date || partYear || '').slice(0, 4),
            runtime: rtParts.join(' · '),
            voteAverage: det.vote_average ? Number(det.vote_average).toFixed(1) : '',
            trailerKey: verifiedKey,
            cast: (det.credits?.cast || []).slice(0, 5).map((c) => c.name).filter(Boolean)
          };
        }
      }
    }

    if (type === 'series' && Number(seasonNumber) >= 1) {
      const cleanParent = String(parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
      const firstYear = String(parentYear || '').match(/\d{4}/)?.[0] || '';
      const yrParam = firstYear ? `&first_air_date_year=${encodeURIComponent(firstYear)}` : '';
      let sRes = await fetch(
        `https://api.themoviedb.org/3/search/tv?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanParent)}${yrParam}`
      );
      let sData = sRes.ok ? await sRes.json() : { results: [] };
      let results = sData.results || [];
      if (!results.length && yrParam) {
        sRes = await fetch(
          `https://api.themoviedb.org/3/search/tv?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanParent)}`
        );
        sData = sRes.ok ? await sRes.json() : { results: [] };
        results = sData.results || [];
      }
      const hit =
        (firstYear && results.find((r) => String(r.first_air_date || '').startsWith(firstYear))) ||
        results[0];
      if (!hit?.id) return empty;
      const detRes = await fetch(
        `https://api.themoviedb.org/3/tv/${hit.id}/season/${Number(seasonNumber)}?api_key=${encodeURIComponent(tmdbKey)}&append_to_response=videos,credits`
      );
      if (!detRes.ok) return empty;
      const det = await detRes.json();
      const verifiedKey = await pickVerifiedYouTubeKey(
        det.videos?.results || [],
        `${cleanParent} season ${Number(seasonNumber)} ${String(det.air_date || partYear || '').slice(0, 4)}`.trim()
      );
      const epCount = Array.isArray(det.episodes) ? det.episodes.length : 0;
      const epRuntime = avgEpisodeMinutes(det.episodes) || det.episodes?.find((e) => e.runtime)?.runtime || 0;
      const rtParts = [];
      if (epCount) rtParts.push(`${epCount} Ep${epCount > 1 ? 's' : ''}`);
      if (epRuntime) rtParts.push(`~${epRuntime}m/ep`);
      return {
        poster: det.poster_path ? `https://image.tmdb.org/t/p/w500${det.poster_path}` : '',
        backdrop: hit.backdrop_path ? `https://image.tmdb.org/t/p/w1280${hit.backdrop_path}` : '',
        overview: String(det.overview || '').trim(),
        year: String(det.air_date || partYear || '').slice(0, 4),
        runtime: rtParts.join(' · '),
        voteAverage: det.vote_average ? Number(det.vote_average).toFixed(1) : '',
        trailerKey: verifiedKey,
        cast: (det.credits?.cast || []).slice(0, 5).map((c) => c.name).filter(Boolean)
      };
    }

    // Movie installment lookup by exact partTitle + partYear
    const cleanMovie = String(partTitle || parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
    const yrParam = partYear && /^\d{4}$/.test(String(partYear)) ? `&year=${encodeURIComponent(partYear)}` : '';
    const mRes = await fetch(
      `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanMovie)}${yrParam}`
    );
    if (!mRes.ok) return empty;
    const mData = await mRes.json();
    const hit = (mData.results || [])[0];
    if (!hit?.id) return empty;
    const detRes = await fetch(
      `https://api.themoviedb.org/3/movie/${hit.id}?api_key=${encodeURIComponent(tmdbKey)}&append_to_response=videos,credits`
    );
    if (!detRes.ok) return empty;
    const det = await detRes.json();
    const verifiedKey = await pickVerifiedYouTubeKey(
      det.videos?.results || [],
      `${cleanMovie} ${String(det.release_date || partYear || '').slice(0, 4)}`.trim()
    );
    const mins = Number(det.runtime || 0);
    const runtime = mins ? (mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`) : '';
    return {
      poster: det.poster_path ? `https://image.tmdb.org/t/p/w500${det.poster_path}` : '',
      backdrop: det.backdrop_path ? `https://image.tmdb.org/t/p/w1280${det.backdrop_path}` : '',
      overview: String(det.overview || '').trim(),
      year: String(det.release_date || partYear || '').slice(0, 4),
      runtime,
      voteAverage: det.vote_average ? Number(det.vote_average).toFixed(1) : '',
      trailerKey: verifiedKey,
      cast: (det.credits?.cast || []).slice(0, 5).map((c) => c.name).filter(Boolean)
    };
  } catch {
    return empty;
  }
}

export async function fetchTmdbIndiaLiveCatalog(excludeSet = new Set()) {
  const tmdbKey = process.env.TMDB_API_KEY;
  if (!tmdbKey) return [];
  const providers = '8|119|122|237|232|350';
  const urls = [
    `https://api.themoviedb.org/3/discover/movie?api_key=${encodeURIComponent(tmdbKey)}&watch_region=IN&with_watch_providers=${providers}&without_genres=878,27&sort_by=popularity.desc&vote_count.gte=25`,
    `https://api.themoviedb.org/3/discover/tv?api_key=${encodeURIComponent(tmdbKey)}&watch_region=IN&with_watch_providers=${providers}&without_genres=10765,27&sort_by=popularity.desc&vote_count.gte=15`,
    `https://api.themoviedb.org/3/trending/all/week?api_key=${encodeURIComponent(tmdbKey)}`
  ];
  const seen = new Set();
  const out = [];
  try {
    const responses = await Promise.all(urls.map(u => fetch(u).then(r => r.ok ? r.json() : { results: [] }).catch(() => ({ results: [] }))));
    for (let i = 0; i < responses.length; i++) {
      const list = responses[i].results || [];
      for (const item of list.slice(0, 12)) {
        const title = (item.title || item.name || '').trim();
        if (!title) continue;
        const low = title.toLowerCase();
        if (seen.has(low) || excludeSet.has(low)) continue;
        const gids = item.genre_ids || [];
        if (gids.includes(878) || gids.includes(27)) continue;
        seen.add(low);
        const type = item.media_type === 'tv' || i === 1 ? 'series' : 'movie';
        const year = String(item.release_date || item.first_air_date || '').slice(0, 4);
        out.push({
          title,
          year,
          type,
          rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
          lang: item.original_language || '',
          overview: String(item.overview || '').slice(0, 160)
        });
      }
    }
  } catch {
    return [];
  }
  return out.slice(0, 24);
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
    const res = await fetchWithTimeout(`https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleaned)}`, {}, 4000);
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

async function fetchWithTimeout(url, options, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let _vertexTokenCache = { token: '', expiresAt: 0 };

export function getVertexConfigStatus() {
  let raw = String(process.env.VERTEX_SA_JSON || '').trim();
  if (!raw) return { ok: false, reason: 'VERTEX_SA_JSON is empty or missing' };
  // Strip accidental outer single/double quotes if pasted with quotes
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
    raw = raw.slice(1, -1).trim();
  }
  let sa = null;
  try {
    sa = JSON.parse(raw);
  } catch {
    try {
      // Handle base64-encoded JSON or literal newlines inside JSON string values
      if (!raw.startsWith('{')) {
        sa = JSON.parse(Buffer.from(raw, 'base64').toString('utf-8'));
      } else {
        const sanitized = raw.replace(/\r?\n/g, '\\n');
        sa = JSON.parse(sanitized);
      }
    } catch (e) {
      return { ok: false, reason: 'VERTEX_SA_JSON JSON.parse failed: ' + String(e?.message || e) };
    }
  }
  const project = String(process.env.GOOGLE_CLOUD_PROJECT || sa?.project_id || '').trim();
  const clientEmail = String(sa?.client_email || '').trim();
  const privateKey = String(sa?.private_key || '').replace(/\\n/g, '\n').trim();
  if (!project || !clientEmail || !privateKey) {
    return { ok: false, reason: `Missing required SA fields (project=${Boolean(project)}, email=${Boolean(clientEmail)}, key=${Boolean(privateKey)})` };
  }
  return { ok: true, config: { project, clientEmail, privateKey } };
}

function getVertexConfig() {
  const st = getVertexConfigStatus();
  return st.ok ? st.config : null;
}

async function getVertexAccessToken(cfg) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (_vertexTokenCache.token && _vertexTokenCache.expiresAt > nowSec + 300) {
    return _vertexTokenCache.token;
  }
  const b64url = (obj) =>
    Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

  const header = b64url({ alg: 'RS256', typ: 'JWT' });
  const claim = b64url({
    iss: cfg.clientEmail,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600
  });
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const sig = signer.sign(cfg.privateKey).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

  const res = await fetchWithTimeout(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(`${unsigned}.${sig}`)}`
    },
    10000
  );
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.error || `Vertex OAuth error (${res.status})`);
  }
  _vertexTokenCache = {
    token: data.access_token,
    expiresAt: nowSec + Number(data.expires_in || 3600)
  };
  return _vertexTokenCache.token;
}

function normalizeVertexParts(parts) {
  return (Array.isArray(parts) ? parts : []).map((p) => {
    if (p?.inline_data) {
      return {
        inlineData: {
          mimeType: p.inline_data.mime_type || 'image/jpeg',
          data: p.inline_data.data
        }
      };
    }
    return p;
  });
}

function extractCandidateText(data) {
  const candidateParts = data?.candidates?.[0]?.content?.parts || [];
  return candidateParts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
}

export async function callGemini({
  parts,
  temperature = 0.5,
  jsonMode = false,
  model = 'gemini-4-hydrogen',
  useSearch = false,
  thinkingBudget = 1024,
  timeoutMs = 45000
}) {
  const attemptTimeoutMs = Math.max(15000, Number(timeoutMs) || 45000);
  const deadlineMs = Date.now() + Math.max(55000, attemptTimeoutMs + 15000);
  let lastErr = 'Gemini API request failed.';

  // 1. Primary: Vertex AI Global Endpoint (Paid Google Cloud Billing / Credits)
  const vCfg = getVertexConfig();
  if (vCfg) {
    try {
      const token = await getVertexAccessToken(vCfg);
      const modelsToTry = [model];
      if (model !== 'gemini-4-hydrogen') modelsToTry.push('gemini-4-hydrogen');

      for (const mName of modelsToTry) {
        const endpoint = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
          vCfg.project
        )}/locations/global/publishers/google/models/${encodeURIComponent(mName)}:generateContent`;

        const isGemini4 = /^gemini-4/i.test(String(mName || ''));
        const thinkingLevel = thinkingBudget >= 1024 ? 'MEDIUM' : 'LOW';
        const buildPayload = (withJsonMime, withThinking, withSearch) => {
          const generationConfig = isGemini4 ? {} : { temperature };
          if (withJsonMime && jsonMode) generationConfig.responseMimeType = 'application/json';
          if (withThinking && thinkingBudget > 0) {
            generationConfig.thinkingConfig = isGemini4 ? { thinkingLevel } : { thinkingBudget };
          }
          const body = {
            contents: [{ role: 'user', parts: normalizeVertexParts(parts) }],
            generationConfig
          };
          if (withSearch && useSearch) body.tools = [{ googleSearch: {} }];
          return body;
        };

        const configsToTry = useSearch && jsonMode
          ? [buildPayload(false, true, true), buildPayload(false, false, true), buildPayload(true, false, false)]
          : [buildPayload(true, true, true), buildPayload(true, false, true), buildPayload(false, false, false)];

        for (const payload of configsToTry) {
          const remaining = deadlineMs - Date.now();
          if (remaining < 3500) break;
          let res;
          try {
            res = await fetchWithTimeout(
              endpoint,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(payload)
              },
              Math.min(attemptTimeoutMs, remaining - 500)
            );
          } catch (fetchErr) {
            lastErr = String(fetchErr?.message || fetchErr || 'Vertex AI request timed out');
            continue;
          }
          const raw = await res.text();
          let data = null;
          try {
            data = raw ? JSON.parse(raw) : null;
          } catch {
            data = null;
          }
          if (res.ok && data) {
            const text = extractCandidateText(data);
            if (text) return text;
            lastErr = `Vertex AI (${mName}) returned an empty response.`;
            continue;
          }
          lastErr = `Vertex (${mName}) ${res.status}: ${data?.error?.message || raw.slice(0, 200)}`;
          if (res.status === 400) {
            continue;
          }
          break;
        }
      }
      // When Vertex AI is configured, throw the real Vertex error instead of masking it with a rate-limited free key
      throw new Error(lastErr);
    } catch (err) {
      throw err;
    }
  }

  // 2. Fallback: Gemini Developer API Key (local dev or if Vertex fails)
  const apiKeys = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3
  ]
    .map((k) => String(k || '').trim())
    .filter((k, idx, arr) => k && arr.indexOf(k) === idx);

  if (!apiKeys.length) {
    throw new Error(lastErr || 'Missing VERTEX_SA_JSON and GEMINI_API_KEY environment variables.');
  }

  for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
    const apiKey = apiKeys[keyIdx];
    const hasNextKey = keyIdx < apiKeys.length - 1;
    const remaining = deadlineMs - Date.now();
    if (remaining < 3500) break;

    const fallbackModel = model || 'gemini-4-hydrogen';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${fallbackModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const generationConfig = jsonMode
      ? { temperature, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 512 } }
      : { temperature, thinkingConfig: { thinkingBudget: 512 } };
    const payload = { contents: [{ parts }], generationConfig };
    if (useSearch && !jsonMode) payload.tools = [{ google_search: {} }];

    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        },
        Math.min(30000, remaining - 500)
      );
      const raw = await res.text();
      let data = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        data = null;
      }
      if (res.ok && data) {
        const text = extractCandidateText(data);
        if (text) return text;
        lastErr = 'Gemini returned an empty response.';
        continue;
      }
      lastErr = data?.error?.message || `Gemini API error (${res.status})`;
      const isQuotaOrKeyErr =
        res.status === 429 ||
        res.status === 403 ||
        /quota|resource_exhausted|rate limit|api key/i.test(lastErr);
      if (isQuotaOrKeyErr && hasNextKey) break;
    } catch (err) {
      lastErr = String(err?.message || err);
    }
  }
  throw new Error(lastErr);
}

export async function callGeminiStream({
  parts,
  temperature = 0.6,
  model = 'gemini-4-hydrogen',
  useSearch = false,
  thinkingBudget = 1024,
  onChunk
}) {
  const vCfg = getVertexConfig();
  if (!vCfg) {
    const full = await callGemini({ parts, temperature, model, useSearch, thinkingBudget });
    if (onChunk && full) await onChunk(full);
    return full;
  }

  try {
    const token = await getVertexAccessToken(vCfg);
    const endpoint = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
      vCfg.project
    )}/locations/global/publishers/google/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;

    const isGemini4 = /^gemini-4/i.test(String(model || ''));
    const generationConfig = isGemini4 ? {} : { temperature };
    if (thinkingBudget > 0) {
      generationConfig.thinkingConfig = isGemini4
        ? { thinkingLevel: thinkingBudget >= 1024 ? 'MEDIUM' : 'LOW' }
        : { thinkingBudget };
    }
    const payload = {
      contents: [{ role: 'user', parts: normalizeVertexParts(parts) }],
      generationConfig
    };
    if (useSearch) payload.tools = [{ googleSearch: {} }];

    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      },
      52000
    );

    if (!res.ok || !res.body) {
      const full = await callGemini({ parts, temperature, model, useSearch, thinkingBudget });
      if (onChunk && full) await onChunk(full);
      return full;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonStr);
          const chunk = extractCandidateText(parsed);
          if (chunk) {
            accumulated += chunk;
            if (onChunk) await onChunk(chunk);
          }
        } catch {}
      }
    }

    if (accumulated.trim()) return accumulated.trim();
  } catch {
    // Fall through to non-streaming callGemini
  }

  const fallback = await callGemini({ parts, temperature, model, useSearch, thinkingBudget });
  if (onChunk && fallback) await onChunk(fallback);
  return fallback;
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Number(a[i]) || 0;
    const y = Number(b[i]) || 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function buildItemEmbeddingText(item) {
  const genres = Array.isArray(item?.genres) ? item.genres.join(', ') : '';
  const moods = Array.isArray(item?.mood) ? item.mood.join(', ') : String(item?.mood || '');
  const parts = [
    item?.title || '',
    item?.type === 'series' ? 'Web Series' : 'Movie',
    item?.year ? `(${item.year})` : '',
    genres ? `Genres: ${genres}` : '',
    moods ? `Mood: ${moods}` : '',
    item?.language ? `Language: ${item.language}` : '',
    item?.ott ? `OTT: ${item.ott}` : '',
    item?.hook || item?.summary || ''
  ];
  return parts.filter(Boolean).join(' | ').slice(0, 1800);
}

export async function callGeminiEmbedding(text, { taskType = 'RETRIEVAL_DOCUMENT', dimensionality = 768 } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return null;

  const vCfg = getVertexConfig();
  if (vCfg) {
    try {
      const token = await getVertexAccessToken(vCfg);
      // Primary: gemini-embedding-2 on global :embedContent
      const ep2 = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
        vCfg.project
      )}/locations/global/publishers/google/models/gemini-embedding-2:embedContent`;
      const res2 = await fetchWithTimeout(
        ep2,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            content: { role: 'user', parts: [{ text: clean }] },
            taskType,
            outputDimensionality: dimensionality
          })
        },
        15000
      );
      if (res2.ok) {
        const d2 = await res2.json().catch(() => null);
        const vals = d2?.embedding?.values;
        if (Array.isArray(vals) && vals.length) return vals;
      }

      // Fallback: gemini-embedding-001 on us-central1 :predict
      const ep1 = `https://us-central1-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
        vCfg.project
      )}/locations/us-central1/publishers/google/models/gemini-embedding-001:predict`;
      const res1 = await fetchWithTimeout(
        ep1,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            instances: [{ content: clean, task_type: taskType }],
            parameters: { outputDimensionality: dimensionality }
          })
        },
        15000
      );
      if (res1.ok) {
        const d1 = await res1.json().catch(() => null);
        const vals = d1?.predictions?.[0]?.embeddings?.values;
        if (Array.isArray(vals) && vals.length) return vals;
      }
    } catch {}
  }

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  try {
    const ep = `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(
      ep,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: { parts: [{ text: clean }] },
          taskType,
          outputDimensionality: dimensionality
        })
      },
      15000
    );
    if (res.ok) {
      const d = await res.json().catch(() => null);
      const vals = d?.embedding?.values;
      if (Array.isArray(vals) && vals.length) return vals;
    }
  } catch {}
  return null;
}


export async function callGeminiTTS({
  text = '',
  style = 'warm, charismatic late-night cinema host, crisp and engaging',
  voice = 'Charon'
} = {}) {
  const clean = String(text || '').trim();
  if (!clean) throw new Error('No text provided for TTS');
  const vCfg = getVertexConfig();
  if (!vCfg) {
    throw new Error('Vertex AI is required for Gemini 3.8 Flash TTS.');
  }
  const token = await getVertexAccessToken(vCfg);
  const models = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  let lastErr = '';

  for (const mdl of models) {
    const ep = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
      vCfg.project
    )}/locations/global/publishers/google/models/${encodeURIComponent(mdl)}:generateContent`;
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: clean.slice(0, 3500),
              speechMetadata: { style }
            }
          ]
        }
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            voice
          }
        }
      }
    };

    const res = await fetchWithTimeout(
      ep,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      },
      45000
    );

    const txt = await res.text();
    if (!res.ok) {
      lastErr = `${mdl} (${res.status}): ${txt.slice(0, 260)}`;
      continue;
    }

    const parsed = JSON.parse(txt);
    const parts = parsed?.candidates?.[0]?.content?.parts || [];
    for (const p of parts) {
      const b64 = p?.inlineData?.data;
      if (b64) {
        return {
          base64: b64,
          mimeType: p?.inlineData?.mimeType || 'audio/wav',
          model: mdl
        };
      }
    }
    lastErr = `${mdl}: no audio inlineData returned`;
  }
  throw new Error(`Gemini TTS failed: ${lastErr}`);
}

export async function callGeminiImage({
  prompt = '',
  aspectRatio = '9:16',
  imageSize = '1K'
} = {}) {
  const clean = String(prompt || '').trim();
  if (!clean) throw new Error('No prompt provided for image generation');
  const vCfg = getVertexConfig();
  if (!vCfg) {
    throw new Error('Vertex AI is required for Nano Banana 2 image generation.');
  }
  const token = await getVertexAccessToken(vCfg);
  const models = ['gemini-3.1-flash-image', 'gemini-nano-banana-2.1'];
  let lastErr = '';

  for (const mdl of models) {
    const ep = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
      vCfg.project
    )}/locations/global/publishers/google/models/${encodeURIComponent(mdl)}:generateContent`;
    const body = {
      contents: [{ role: 'user', parts: [{ text: clean }] }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: {
          aspectRatio,
          imageSize
        }
      }
    };

    const res = await fetchWithTimeout(
      ep,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      },
      55000
    );

    const txt = await res.text();
    if (!res.ok) {
      lastErr = `${mdl} (${res.status}): ${txt.slice(0, 260)}`;
      continue;
    }

    const parsed = JSON.parse(txt);
    const parts = parsed?.candidates?.[0]?.content?.parts || [];
    for (const p of parts) {
      const b64 = p?.inlineData?.data;
      if (b64) {
        return {
          base64: b64,
          mimeType: p?.inlineData?.mimeType || 'image/png',
          model: mdl
        };
      }
    }
    lastErr = `${mdl}: no image inlineData returned`;
  }
  throw new Error(`Nano Banana 2 failed: ${lastErr}`);
}

export async function syncWatchlistAndHealPosters(state, chatEnrichments = []) {
  let mutated = false;
  let vaultMutated = false;
  const now = new Date().toISOString();
  const watchlist = Array.isArray(state.watchlist) ? state.watchlist : [];
  const recommended = Array.isArray(state.recommended) ? state.recommended : [];

  // Remove legacy single-season 'panchayat-s5' card when canonical smart 'Panchayat' card exists
  if (watchlist.some((x) => String(x?.title || '').trim().toLowerCase() === 'panchayat')) {
    const legacyIdx = watchlist.findIndex((x) => String(x?.id || '') === 'panchayat-s5');
    if (legacyIdx >= 0) {
      watchlist.splice(legacyIdx, 1);
      mutated = true;
    }
  }
  const rawLoved = Array.isArray(state.profileMemory?.watchedAndLoved) ? state.profileMemory.watchedAndLoved : [];

  // One-time self-heal for legacy titles with missing or non-standard moods
  const MOOD_HEAL_MAP = {
    'home for christmas': ['Cozy / Comfort Watch', 'Romantic / Heartwarming'],
    'maharaja': ['Mind-Bending / Smart', 'Dark & Gritty'],
    'midnight at the magnolia': ['Cozy / Comfort Watch', 'Romantic / Heartwarming']
  };
  for (const list of [watchlist, recommended]) {
    for (const item of list) {
      const key = String(item?.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
      if (!MOOD_HEAL_MAP[key]) continue;
      const rawStr = Array.isArray(item.mood) ? item.mood.join(', ') : String(item.mood || '');
      const needsHeal = !rawStr.trim() || /solo|warm,\s*witty|festive rom-com|date night/i.test(rawStr);
      if (needsHeal) {
        item.mood = MOOD_HEAL_MAP[key];
        mutated = true;
      }
    }
  }

  // Map dynamic enrichments from Chat/Gemini by normalized base title
  const enrichMap = new Map();
  for (const e of (chatEnrichments || [])) {
    if (!e || !e.title) continue;
    const b = String(e.title).replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
    enrichMap.set(b, e);
  }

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
        mutated = true;
      }
    } else {
      dedupedLoved.push(clean);
    }
  }
  if (state.profileMemory && dedupedLoved.length !== rawLoved.length) {
    state.profileMemory.watchedAndLoved = dedupedLoved;
    mutated = true;
  }

  // 1. Keep Favourites (profileMemory.watchedAndLoved) strictly independent from Watched Vault
  // (No auto-copying Favourites into watchlist; Watched Vault is updated only when the user marks a title Watched.)

  // 1b. One-time idempotent restoration of user's reviewed recommendations into Upstash Redis
  if (!state.recSyncV1) {
    if (!Array.isArray(state.recommended)) state.recommended = [];
    if (!Array.isArray(state.dismissed)) state.dismissed = [];

    const hasTitle = (arr, name) =>
      arr.some(x => String(x?.title || '').trim().toLowerCase() === name.toLowerCase());

    // Keep Midnight at the Magnolia in Recommended for review
    if (
      !hasTitle(state.recommended, 'Midnight at the Magnolia') &&
      !hasTitle(watchlist, 'Midnight at the Magnolia') &&
      !hasTitle(state.dismissed, 'Midnight at the Magnolia')
    ) {
      const magTmdb = await fetchTmdbIndiaInfo('Midnight at the Magnolia', '2020', 'movie').catch(() => ({}));
      state.recommended.push({
        id: 'rec_midnight_magnolia',
        type: 'movie',
        title: 'Midnight at the Magnolia',
        year: '2020',
        summary: 'Longtime childhood best friends and local radio co-hosts Maggie and Jack pretend to be a couple for their families and listeners over Christmas in hopes of getting their show nationally syndicated—until real feelings start surfacing.',
        genres: ['Romance', 'Comedy', 'Holiday'],
        setting: 'Solo / Date Night / Family',
        language: 'English (Subtitles)',
        ott: magTmdb.ott && magTmdb.ott !== 'Check OTT' ? magTmdb.ott : 'Netflix',
        ottTag: magTmdb.ottTag || 'Included',
        runtime: magTmdb.runtime || '1h 27m',
        finalBossReason: 'Extracted from your earlier Instagram Reel — cozy Christmas friends-to-lovers rom-com included on your active Netflix plan.',
        badge: 'Trending',
        poster: magTmdb.poster || 'https://resizing.flixster.com/-XZAfHZM39UwaGJIFWKAE8fS0ak=/v3/t/assets/p19064774_v_v12_ah.jpg',
        backdrop: magTmdb.backdrop || '',
        trailerKey: magTmdb.trailerKey || '',
        url: magTmdb.tmdbLink || 'https://www.netflix.com/in/title/81345800',
        createdAt: '2026-12-04T12:00:00Z'
      });
    }

    // Add Maharaja to Future Watch (Parked)
    if (!hasTitle(watchlist, 'Maharaja')) {
      const mahTmdb = await fetchTmdbIndiaInfo('Maharaja', '2024', 'movie').catch(() => ({}));
      watchlist.push({
        id: 'rec_maharaja_2024',
        type: 'movie',
        section: 'future',
        title: 'Maharaja',
        year: '2024',
        ott: mahTmdb.ott && mahTmdb.ott !== 'Check OTT' ? mahTmdb.ott : 'Netflix',
        ottTag: mahTmdb.ottTag || 'Included',
        runtime: mahTmdb.runtime || '2h 21m',
        genres: ['Action', 'Thriller', 'Mystery'],
        language: 'Tamil (Hindi Dubbed)',
        mood: [],
        hook: 'A quiet barber in Chennai walks into a police station to report his stolen metal dustbin named Lakshmi, triggering a gripping non-linear mystery that uncovers a much darker quest for vengeance.',
        poster: mahTmdb.poster || '',
        backdrop: mahTmdb.backdrop || '',
        trailerKey: mahTmdb.trailerKey || '',
        url: mahTmdb.tmdbLink || 'https://www.netflix.com/search?q=Maharaja',
        status: 'To Watch',
        progressNote: '',
        dropReason: '',
        parts: [],
        releaseDate: '',
        addedAt: now,
        updatedAt: now
      });
    }

    // Record Stree 2: Sarkate Ka Aatank as Dropped/Dismissed
    if (!hasTitle(state.dismissed, 'Stree 2: Sarkate Ka Aatank')) {
      state.dismissed.push({
        id: 'rec_stree_2',
        title: 'Stree 2: Sarkate Ka Aatank',
        year: '2024',
        reason: 'Dropped',
        dismissedAt: now
      });
    }

    state.recSyncV1 = true;
    mutated = true;
  }

  // 1c. One-time idempotent franchise & multi-season normalization (Jumanji merge, Your Christmas or Mine, clean titles & year ranges)
  if (!state.franchiseSwipeSyncV1) {
    // Fix Your Christmas or Mine? (1 & 2) -> clean title + 2 parts
    const ycom = watchlist.find(w => w.id === 'your-christmas-or-mine' || /your christmas or mine/i.test(String(w.title || '')));
    if (ycom) {
      ycom.title = 'Your Christmas or Mine?';
      ycom.year = '2022–2023';
      ycom.runtime = '2 Movies';
      if (!Array.isArray(ycom.parts) || ycom.parts.length < 2) {
        ycom.parts = [
          {
            label: 'Part 1',
            title: 'Your Christmas or Mine?',
            year: '2022',
            runtime: '1h 34m',
            note: 'Students Hayley and James swap trains on Christmas Eve and get snowed in with each other’s families.',
            status: ycom.status === 'Watched' ? 'Watched' : 'To Watch'
          },
          {
            label: 'Part 2',
            title: 'Your Christmas or Mine 2',
            year: '2023',
            runtime: '1h 39m',
            note: 'Hayley and James’s families accidentally swap luxury and budget lodges during a chaotic Austrian Alps Christmas.',
            status: ycom.status === 'Watched' ? 'Watched' : 'To Watch'
          }
        ];
      }
      ycom.updatedAt = now;
    }

    // Clean franchise titles & year ranges
    const psw = watchlist.find(w => w.id === 'princess-switch-trilogy' || /the princess switch/i.test(String(w.title || '')));
    if (psw) {
      psw.title = 'The Princess Switch';
      psw.year = '2018–2021';
      psw.runtime = '3 Movies';
      psw.updatedAt = now;
    }

    const cnb = watchlist.find(w => w.id === 'chor-nikal-ke-bhaga' || /chor nikal ke bhaga/i.test(String(w.title || '')));
    if (cnb) {
      cnb.title = 'Chor Nikal Ke Bhaga';
      cnb.year = '2023–2026';
      cnb.runtime = '2 Movies';
      cnb.updatedAt = now;
    }

    const cc = watchlist.find(w => w.id === 'christmas-chronicles' || /^the christmas chronicles$/i.test(String(w.title || '')));
    if (cc) {
      cc.year = '2018–2020';
      cc.runtime = '2 Movies';
      cc.updatedAt = now;
    }

    // Update Panchayat year range + season years (preserving watched status & ratings)
    const panch = watchlist.find(w => /^panchayat$/i.test(String(w.title || '')));
    if (panch) {
      panch.year = '2020–2026';
      const sYears = { 1: '2020', 2: '2022', 3: '2024', 4: '2025', 5: '2026' };
      if (Array.isArray(panch.parts)) {
        panch.parts = panch.parts.map((p, i) => ({
          ...p,
          year: p.year || sYears[i + 1] || ''
        }));
      }
      panch.updatedAt = now;
    }

    // Sync Home for Christmas with live TMDB Season 3 if available
    const hfc = watchlist.find(w => w.id === 'home-for-christmas' || /^home for christmas$/i.test(String(w.title || '')));
    if (hfc) {
      try {
        const hfcTmdb = await fetchTmdbIndiaInfo('Home for Christmas', '2019', 'series');
        if (Array.isArray(hfcTmdb.seasonList) && hfcTmdb.seasonList.length > (hfc.parts || []).length) {
          const existing = Array.isArray(hfc.parts) ? hfc.parts : [];
          hfc.parts = hfcTmdb.seasonList.map((s, idx) => {
            const prev = existing[idx];
            return {
              label: prev?.label || s.label || `S${s.seasonNumber}`,
              title: prev?.title || s.title || `Season ${s.seasonNumber}`,
              year: prev?.year || s.year || '',
              runtime: prev?.runtime || (s.episodeCount ? `${s.episodeCount} Episodes` : ''),
              note: prev?.note || s.overview || '',
              status: prev?.status || (hfc.status === 'Watched' ? 'Watched' : 'To Watch'),
              ...(prev?.rating ? { rating: prev.rating } : {})
            };
          });
          const yrs = hfc.parts.map(p => String(p.year || '').match(/\d{4}/)?.[0]).filter(Boolean).sort();
          if (yrs.length >= 2) hfc.year = `${yrs[0]}–${yrs[yrs.length - 1]}`;
          hfc.runtime = `${hfc.parts.length} Seasons`;
          hfc.updatedAt = now;
        }
      } catch {}
    }

    // Merge Jumanji: Welcome to the Jungle + Jumanji: The Next Level into ONE smart franchise card in Watched Vault
    const j1Idx = watchlist.findIndex(w => /jumanji:\s*welcome to the jungle/i.test(String(w.title || '')));
    const j2Idx = watchlist.findIndex(w => /jumanji:\s*the next level/i.test(String(w.title || '')));
    if (j1Idx !== -1 && j2Idx !== -1) {
      const j1 = watchlist[j1Idx];
      const j2 = watchlist[j2Idx];
      const r1 = Number(j1.rating || 5);
      const r2 = Number(j2.rating || 5);
      const avg = Math.round(((r1 + r2) / 2) * 10) / 10;
      const mergedJumanji = {
        ...j1,
        id: 'loved_jumanji-series',
        title: 'Jumanji',
        year: '2017–2019',
        ott: 'Netflix / Prime Video',
        runtime: '2 Movies',
        status: 'Watched',
        rating: avg,
        language: j1.language || 'English, Hindi',
        hook: 'Teenagers get pulled into a magical video game world as adult avatars, surviving wild jungle quests and treacherous new levels to make it home.',
        parts: [
          {
            label: 'Part 1',
            title: 'Jumanji: Welcome to the Jungle',
            year: '2017',
            runtime: j1.runtime || '1h 59m',
            ott: j1.ott || 'Netflix',
            note: 'Four teenagers in detention are sucked into a retro Jumanji console as adult avatars and must beat the jungle game to escape.',
            status: 'Watched',
            rating: r1
          },
          {
            label: 'Part 2',
            title: 'Jumanji: The Next Level',
            year: '2019',
            runtime: j2.runtime || '2h 03m',
            ott: j2.ott || 'Prime Video',
            note: 'The gang returns to Jumanji to rescue Spencer—with Grandpa Eddie and Milo unexpectedly swapped into the game’s avatars.',
            status: 'Watched',
            rating: r2
          }
        ],
        updatedAt: now
      };
      // Replace j1 and remove j2
      watchlist[j1Idx] = mergedJumanji;
      watchlist.splice(j2Idx > j1Idx ? j2Idx : j2Idx, 1);
    }

    state.franchiseSwipeSyncV1 = true;
    mutated = true;
  }

  // 1d. One-time idempotent uniformity sync (concise language pills, Panchayat runtime, Slow Horses seasons, Jumanji language)
  if (!state.uniformitySyncV2) {
    const cleanLang = (raw) => {
      const s = String(raw || '').trim();
      if (!s) return 'English';
      if (/^english\s*\(hindi audio\/subtitles/i.test(s) || /^english\s*\(hindi audio/i.test(s)) return 'English, Hindi';
      if (/^english\s*\(subtitles/i.test(s)) return 'English';
      if (/^norwegian\s*\/\s*english.*sub/i.test(s)) return 'Norwegian (English Sub)';
      if (/\(hindi dubbed\)/i.test(s)) return s.replace(/\(hindi dubbed\)/i, '(Hindi Dub)').trim();
      return s;
    };

    for (const w of watchlist) {
      const nextLang = cleanLang(w.language);
      if (nextLang !== w.language) {
        w.language = nextLang;
        w.updatedAt = now;
      }
    }

    const panch = watchlist.find(w => /^panchayat$/i.test(String(w.title || '')));
    if (panch) {
      panch.runtime = '5 Seasons';
      panch.updatedAt = now;
    }

    const jum = watchlist.find(w => w.id === 'loved_jumanji-series' || /^jumanji$/i.test(String(w.title || '')));
    if (jum) {
      jum.language = 'English, Hindi';
      jum.updatedAt = now;
    }

    const sh = watchlist.find(w => /^slow horses$/i.test(String(w.title || '')));
    if (sh && (!Array.isArray(sh.parts) || sh.parts.length < 2)) {
      try {
        const shTmdb = await fetchTmdbIndiaInfo('Slow Horses', '2022', 'series');
        if (Array.isArray(shTmdb.seasonList) && shTmdb.seasonList.length >= 2) {
          sh.parts = shTmdb.seasonList.map((s) => ({
            label: s.label || `S${s.seasonNumber}`,
            title: s.title || `Season ${s.seasonNumber}`,
            year: s.year || '',
            runtime: s.episodeCount ? `${s.episodeCount} Episodes` : '',
            note: s.overview || '',
            status: sh.status === 'Watched' ? 'Watched' : 'To Watch'
          }));
          const yrs = sh.parts.map(p => String(p.year || '').match(/\d{4}/)?.[0]).filter(Boolean).sort();
          if (yrs.length >= 2) sh.year = `${yrs[0]}–${yrs[yrs.length - 1]}`;
          sh.runtime = `${sh.parts.length} Seasons`;
          sh.updatedAt = now;
        }
      } catch {}
    }

    state.uniformitySyncV2 = true;
    mutated = true;
  }

  // 1e. One-time cleanup of the 3 generic TMDB fallback cards from Cinepicks
  if (!state.clearFallbackRecsV1) {
    if (Array.isArray(state.recommended)) {
      state.recommended = state.recommended.filter(
        (r) => !/Trending on TMDB India/i.test(String(r?.finalBossReason || ''))
      );
    }
    state.clearFallbackRecsV1 = true;
    mutated = true;
  }

  // 1f. One-time OTT correction for Young Sheldon in live Watched Vault (Netflix -> Prime Video)
  if (!state.youngSheldonOttSyncV1) {
    const ys = watchlist.find(
      (w) => String(w.id || '') === 'chat_0lwbiu1r' || /^young sheldon$/i.test(String(w.title || '').trim())
    );
    if (ys) {
      ys.ott = 'Prime Video';
      ys.ottTag = 'Included';
      ys.updatedAt = now;
    }
    state.youngSheldonOttSyncV1 = true;
    mutated = true;
  }

  // 1g. One-time Watched Vault addition: The Family Man (S1-S3, 5.0★) & Scam swipeable card (1992 & 2003, 5.0★)
  if (!state.familyManScamVaultSyncV1) {
    const watchedDate = '2026-12-07';

    // The Family Man (Prime Video, 3 Seasons, 5.0★)
    if (!watchlist.some((w) => /^the family man$/i.test(String(w.title || '').trim()))) {
      let fmTmdb = {};
      try {
        fmTmdb = await fetchTmdbIndiaInfo('The Family Man', '2019', 'series');
      } catch {}
      watchlist.push({
        id: 'vault_the-family-man',
        type: 'series',
        section: 'active',
        title: 'The Family Man',
        year: '2019–2025',
        ott: 'Prime Video',
        ottTag: 'Included',
        runtime: '3 Seasons',
        genres: ['Action', 'Thriller', 'Drama'],
        language: 'Hindi',
        mood: ['Gripping & Intense', 'Edge-of-the-Seat'],
        hook: 'Srikant Tiwari is a middle-class family man secretly working as an elite intelligence officer for TASC, balancing domestic chaos at home with high-stakes counter-terrorism missions across India.',
        poster: fmTmdb.poster || '',
        backdrop: fmTmdb.backdrop || '',
        trailerKey: fmTmdb.trailerKey || '',
        voteAverage: fmTmdb.voteAverage || '8.6',
        cast: Array.isArray(fmTmdb.cast) ? fmTmdb.cast : [],
        url: fmTmdb.tmdbLink || '',
        status: 'Watched',
        rating: 5,
        watchedAt: watchedDate,
        addedAt: now,
        updatedAt: now,
        progressNote: '',
        dropReason: '',
        parts: [
          {
            label: 'S1',
            title: 'Season 1',
            year: '2019',
            runtime: '10 Episodes',
            ott: 'Prime Video',
            note: 'Srikant Tiwari and his TASC team race to uncover Mission Zulfiqar, a massive terror plot threatening New Delhi, while keeping his double life hidden from his wife and kids.',
            status: 'Watched',
            rating: 5
          },
          {
            label: 'S2',
            title: 'Season 2',
            year: '2021',
            runtime: '9 Episodes',
            ott: 'Prime Video',
            note: 'After quitting TASC for a corporate desk job, Srikant is pulled back into action when a fierce rebel fighter named Raji plots an assassination in Chennai.',
            status: 'Watched',
            rating: 5
          },
          {
            label: 'S3',
            title: 'Season 3',
            year: '2025',
            runtime: '7 Episodes',
            ott: 'Prime Video',
            note: 'With peace talks in the Northeast under threat, the hunter becomes the hunted as Srikant goes on the run against formidable new adversaries Rukma and Meera.',
            status: 'Watched',
            rating: 5
          }
        ]
      });
    }

    // Scam Anthology (SonyLIV, Swipeable Card: Scam 1992 + Scam 2003, 5.0★)
    if (!watchlist.some((w) => /^scam(?:\s+1992|\s+2003)?$/i.test(String(w.title || '').trim()))) {
      let scamTmdb = {};
      try {
        scamTmdb = await fetchTmdbIndiaInfo('Scam 1992: The Harshad Mehta Story', '2020', 'series');
      } catch {}
      watchlist.push({
        id: 'vault_scam-series',
        type: 'series',
        section: 'active',
        title: 'Scam',
        year: '2020–2023',
        ott: 'SonyLIV',
        ottTag: 'Included',
        runtime: '2 Seasons',
        genres: ['Crime', 'Drama', 'Biography', 'Thriller'],
        language: 'Hindi',
        mood: ['Gripping & Intense', 'Mind-Bending'],
        hook: 'Hansal Mehta’s acclaimed Indian financial crime anthology chronicling the meteoric rise and dramatic downfall of the real-life masterminds behind India’s biggest economic scandals.',
        poster: scamTmdb.poster || '',
        backdrop: scamTmdb.backdrop || '',
        trailerKey: scamTmdb.trailerKey || '',
        voteAverage: scamTmdb.voteAverage || '9.2',
        cast: Array.isArray(scamTmdb.cast) ? scamTmdb.cast : [],
        url: scamTmdb.tmdbLink || '',
        status: 'Watched',
        rating: 5,
        watchedAt: watchedDate,
        addedAt: now,
        updatedAt: now,
        progressNote: '',
        dropReason: '',
        parts: [
          {
            label: 'Part 1',
            title: 'Scam 1992: The Harshad Mehta Story',
            year: '2020',
            runtime: '10 Episodes',
            ott: 'SonyLIV',
            note: 'Set in 1980s and 90s Bombay, ambitious stockbroker Harshad Mehta rockets to the peak of the Indian stock market until journalist Sucheta Dalal exposes the ₹500 crore banking scandal.',
            status: 'Watched',
            rating: 5
          },
          {
            label: 'Part 2',
            title: 'Scam 2003: The Telgi Story',
            year: '2023',
            runtime: '10 Episodes',
            ott: 'SonyLIV',
            note: 'From a fruit seller in Khanapur to the architect of a nationwide counterfeit stamp paper empire, Abdul Karim Telgi builds one of India’s most audacious financial frauds.',
            status: 'Watched',
            rating: 5
          }
        ]
      });
    }

    // Sync into profileMemory so Taste DNA & Cinepicks learn from these 5.0★ favourites
    const pm = state.profileMemory || {};
    const loved = Array.isArray(pm.watchedAndLoved) ? [...pm.watchedAndLoved] : [];
    const addLoved = (label) => {
      const key = label.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
      if (!loved.some((x) => String(x || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === key)) {
        loved.push(label);
      }
    };
    addLoved('The Family Man (2019)');
    addLoved('Scam 1992: The Harshad Mehta Story (2020)');
    addLoved('Scam 2003: The Telgi Story (2023)');
    state.profileMemory = {
      watchedAndLoved: loved,
      watchedRatings: {
        ...(pm.watchedRatings || {}),
        'The Family Man': 5,
        'Scam': 5,
        'Scam 1992: The Harshad Mehta Story': 5,
        'Scam 2003: The Telgi Story': 5
      },
      extraGenres: Array.isArray(pm.extraGenres) ? pm.extraGenres : [],
      extraMoods: Array.isArray(pm.extraMoods) ? pm.extraMoods : [],
      tasteNotes: pm.tasteNotes || ''
    };

    state.familyManScamVaultSyncV1 = true;
    mutated = true;
    vaultMutated = true;
  }

  // 1h. Fix Family Man & Scam approved moods/genres, distinct Scam 1992 / 2003 backdrops & labels, and remove unrequested Favourites
  if (!state.familyManScamFixV2) {
    const fm = watchlist.find((w) => w.id === 'vault_the-family-man' || /^the family man$/i.test(String(w.title || '').trim()));
    if (fm) {
      fm.genres = ['Action & Adventure', 'Thriller & Mystery', 'Drama'];
      fm.mood = ['Fast-Paced / Bingeable', 'Dark & Gritty', 'Mind-Bending / Smart'];
      fm.updatedAt = now;
    }

    const scam = watchlist.find((w) => w.id === 'vault_scam-series' || /^scam$/i.test(String(w.title || '').trim()));
    if (scam) {
      let s1Tmdb = {};
      let s2Tmdb = {};
      try {
        [s1Tmdb, s2Tmdb] = await Promise.all([
          fetchTmdbIndiaInfo('Scam 1992: The Harshad Mehta Story', '2020', 'series'),
          fetchTmdbIndiaInfo('Scam 2003: The Telgi Story', '2023', 'series')
        ]);
      } catch {}
      scam.genres = ['Crime & Detective', 'Drama', 'Biopic & Sports', 'Thriller & Mystery'];
      scam.mood = ['Mind-Bending / Smart', 'Fast-Paced / Bingeable', 'Dark & Gritty'];
      const extraScamParts = Array.isArray(scam.parts)
        ? scam.parts.filter((pt) => !/^scam\s+(?:1992|2003)$/i.test(String(pt?.label || '').trim()))
        : [];
      scam.parts = [
        {
          label: 'Scam 1992',
          title: 'Scam 1992: The Harshad Mehta Story',
          year: '2020',
          runtime: '10 Episodes',
          ott: 'SonyLIV',
          poster: s1Tmdb.poster || scam.poster || '',
          backdrop: s1Tmdb.backdrop || scam.backdrop || '',
          voteAverage: s1Tmdb.voteAverage || '9.2',
          note: 'Set in 1980s and 90s Bombay, ambitious stockbroker Harshad Mehta rockets to the peak of the Indian stock market until journalist Sucheta Dalal exposes the ₹500 crore banking scandal.',
          status: 'Watched',
          rating: 5
        },
        {
          label: 'Scam 2003',
          title: 'Scam 2003: The Telgi Story',
          year: '2023',
          runtime: '10 Episodes',
          ott: 'SonyLIV',
          poster: s2Tmdb.poster || '',
          backdrop: s2Tmdb.backdrop || '',
          voteAverage: s2Tmdb.voteAverage || '8.1',
          note: 'From a fruit seller in Khanapur to the architect of a nationwide counterfeit stamp paper empire, Abdul Karim Telgi builds one of India’s most audacious financial frauds.',
          status: 'Watched',
          rating: 5
        },
        ...extraScamParts
      ];
      scam.updatedAt = now;
    }

    // Remove the unrequested Favourite entries from watchedAndLoved
    if (state.profileMemory && Array.isArray(state.profileMemory.watchedAndLoved)) {
      const removeKeys = new Set([
        'the family man',
        'scam 1992: the harshad mehta story',
        'scam 2003: the telgi story',
        'scam'
      ]);
      state.profileMemory.watchedAndLoved = state.profileMemory.watchedAndLoved.filter((entry) => {
        const key = String(entry || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
        return !removeKeys.has(key);
      });
    }

    state.familyManScamFixV2 = true;
    mutated = true;
    vaultMutated = true;
  }

  // 1i. One-time library standardization: Genres & Moods across all cards (keeping Offbeat) + 4 swipeable card cleanups
  if (!state.standardizeLibraryV1) {
    const CORE_G = [
      'Action & Adventure', 'Thriller & Mystery', 'Crime & Detective', 'Fantasy & Mythology',
      'Horror Comedy', 'Drama', 'Comedy & Satire', 'Comedy Thriller', 'Romance',
      'Documentary & True Crime', 'Anime & Animation', 'Historical & Period',
      'Biopic & Sports', 'Family', 'Indian Army & Historical War', 'Book Adaptation'
    ];
    const CORE_M = [
      'Light & Feel-Good', 'Romantic / Heartwarming', 'Mind-Bending / Smart', 'Dark & Gritty',
      'Emotional / Tearjerker', 'Laugh-Out-Loud Comedy', 'Cozy / Comfort Watch',
      'Epic / High-Scale', 'Slow-Burn / Atmospheric', 'Fast-Paced / Bingeable', 'Nostalgic'
    ];
    const EXTRA_G = Array.isArray(state.profileMemory?.extraGenres) ? state.profileMemory.extraGenres : [];
    const EXTRA_M = Array.isArray(state.profileMemory?.extraMoods) ? state.profileMemory.extraMoods : [];
    const G_MAP = new Map([...CORE_G, ...EXTRA_G].map((g) => [String(g).trim().toLowerCase(), String(g).trim()]));
    const M_MAP = new Map([...CORE_M, ...EXTRA_M].map((m) => [String(m).trim().toLowerCase(), String(m).trim()]));
    const NOISE = new Set([
      'holiday', 'christmas', 'festive', 'solo', 'solo watch', 'date night', 'family night',
      'watched & loved', 'royal rom-com', 'festive rom-com', 'slapstick', 'warm', 'witty',
      'edge-of-seat / tense', 'edge-of-seat', 'tense', 'solo / late night', 'solo / date night / family', 'late night'
    ]);
    const G_ALIAS = {
      'action': ['Action & Adventure'], 'adventure': ['Action & Adventure'],
      'action & thriller': ['Action & Adventure', 'Thriller & Mystery'],
      'thriller': ['Thriller & Mystery'], 'mystery': ['Thriller & Mystery'],
      'crime': ['Crime & Detective'], 'detective': ['Crime & Detective'],
      'fantasy': ['Fantasy & Mythology'], 'mythology': ['Fantasy & Mythology'],
      'fantasy & family': ['Fantasy & Mythology', 'Family'],
      'comedy': ['Comedy & Satire'], 'satire': ['Comedy & Satire'],
      'comedy & romance': ['Comedy & Satire', 'Romance'], 'rom-com': ['Comedy & Satire', 'Romance'], 'romcom': ['Comedy & Satire', 'Romance'],
      'drama & mystery': ['Drama', 'Thriller & Mystery'],
      'animation': ['Anime & Animation'], 'anime': ['Anime & Animation'],
      'documentary': ['Documentary & True Crime'], 'true crime': ['Documentary & True Crime'],
      'historical': ['Historical & Period'], 'period': ['Historical & Period'],
      'biopic': ['Biopic & Sports'], 'biography': ['Biopic & Sports'], 'sports': ['Biopic & Sports'],
      'war': ['Indian Army & Historical War'],
      'book adapted': ['Book Adaptation'], 'book adaption': ['Book Adaptation'], 'novel adaptation': ['Book Adaptation'], 'based on a book': ['Book Adaptation'], 'literary adaptation': ['Book Adaptation'],
      'spy': ['Thriller & Mystery'], 'espionage': ['Thriller & Mystery'], 'spy / espionage': ['Thriller & Mystery']
    };
    const M_ALIAS = {
      'feel-good': 'Light & Feel-Good', 'feel good': 'Light & Feel-Good', 'lighthearted': 'Light & Feel-Good', 'light & feel-good': 'Light & Feel-Good',
      'romantic': 'Romantic / Heartwarming', 'heartwarming': 'Romantic / Heartwarming', 'romantic / heartwarming': 'Romantic / Heartwarming',
      'mind-bending': 'Mind-Bending / Smart', 'smart': 'Mind-Bending / Smart',
      'dark': 'Dark & Gritty', 'gritty': 'Dark & Gritty',
      'emotional': 'Emotional / Tearjerker', 'tearjerker': 'Emotional / Tearjerker',
      'laugh-out-loud': 'Laugh-Out-Loud Comedy',
      'cozy': 'Cozy / Comfort Watch', 'comfort watch': 'Cozy / Comfort Watch',
      'epic': 'Epic / High-Scale', 'high-scale': 'Epic / High-Scale',
      'slow-burn': 'Slow-Burn / Atmospheric', 'atmospheric': 'Slow-Burn / Atmospheric',
      'fast-paced': 'Fast-Paced / Bingeable', 'bingeable': 'Fast-Paced / Bingeable',
      'gripping': 'Fast-Paced / Bingeable', 'gripping & intense': 'Fast-Paced / Bingeable', 'edge-of-the-seat': 'Fast-Paced / Bingeable',
      'nostalgic': 'Nostalgic'
    };

    const stdGenres = (raw) => {
      const list = Array.isArray(raw) ? raw : raw ? String(raw).split(',') : [];
      const out = [];
      const seen = new Set();
      const push = (v) => { const k = v.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(v); } };
      for (const item of list) {
        const clean = String(item || '').trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (NOISE.has(low)) continue;
        if (G_MAP.has(low)) { push(G_MAP.get(low)); continue; }
        if (G_ALIAS[low]) { G_ALIAS[low].forEach((m) => push(m)); continue; }
      }
      return out;
    };

    const stdMoods = (raw) => {
      const tokens = [];
      (Array.isArray(raw) ? raw : raw ? [raw] : []).forEach((m) => {
        String(m || '').split(',').forEach((seg) => { const s = seg.trim(); if (s) tokens.push(s); });
      });
      const out = [];
      const seen = new Set();
      const push = (v) => { const k = v.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(v); } };
      for (const clean of tokens) {
        const low = clean.toLowerCase();
        if (NOISE.has(low)) continue;
        if (M_MAP.has(low)) { push(M_MAP.get(low)); continue; }
        if (M_ALIAS[low] && M_MAP.has(M_ALIAS[low].toLowerCase())) { push(M_MAP.get(M_ALIAS[low].toLowerCase())); continue; }
      }
      return out;
    };

    // Standardize genres & moods across every watchlist & recommended item
    for (const item of [...watchlist, ...recommended]) {
      const nextG = stdGenres(item.genres);
      const nextM = stdMoods(item.mood);
      if (nextG.length) item.genres = nextG;
      if (nextM.length) item.mood = nextM;
      item.updatedAt = now;
    }

    // Cleanup 1: The Princess Switch full titles for Part 2 & Part 3
    const ps = watchlist.find((w) => /^the princess switch$/i.test(String(w.title || '').trim()));
    if (ps && Array.isArray(ps.parts)) {
      ps.parts.forEach((pt, idx) => {
        if (idx === 1 || /^switched again$/i.test(String(pt.title || '').trim())) {
          pt.title = 'The Princess Switch: Switched Again';
        }
        if (idx === 2 || /^romancing the star$/i.test(String(pt.title || '').trim())) {
          pt.title = 'The Princess Switch 3: Romancing the Star';
        }
      });
      ps.updatedAt = now;
    }

    // Cleanup 2: Dhurandhar Part 2 official subtitle
    const dh = watchlist.find((w) => /^dhurandhar$/i.test(String(w.title || '').trim()));
    if (dh && Array.isArray(dh.parts)) {
      dh.parts.forEach((pt, idx) => {
        if (idx === 1 || /^dhurandhar\s*2$/i.test(String(pt.title || '').trim())) {
          pt.title = 'Dhurandhar: The Revenge';
        }
      });
      dh.updatedAt = now;
    }

    // Cleanup 3, 4 & 5: Fetch TMDB season years/posters for Young Sheldon, Gram Chikitsalay, and The Rookie
    const syncSeriesSeasons = async (titleRegex, queryTitle, queryYear, expectedCleanRuntime) => {
      const target = watchlist.find((w) => titleRegex.test(String(w.title || '').trim()));
      if (!target) return;
      try {
        const info = await fetchTmdbIndiaInfo(queryTitle, queryYear, 'series');
        const tmdbSeasons = Array.isArray(info.seasonList) ? info.seasonList : [];
        if (tmdbSeasons.length >= 2) {
          const existingParts = Array.isArray(target.parts) ? target.parts : [];
          if (existingParts.length >= 2) {
            target.parts = existingParts.map((pt, idx) => {
              const sNum = idx + 1;
              const match = tmdbSeasons.find((s) => Number(s.seasonNumber) === sNum) || tmdbSeasons[idx];
              return {
                ...pt,
                year: pt.year || match?.year || '',
                runtime: pt.runtime || (match?.episodeCount ? `${match.episodeCount} Episodes` : ''),
                poster: pt.poster || match?.poster || ''
              };
            });
          } else {
            target.parts = tmdbSeasons.map((s) => ({
              label: s.label || `S${s.seasonNumber}`,
              title: s.title || `Season ${s.seasonNumber}`,
              year: s.year || '',
              runtime: s.episodeCount ? `${s.episodeCount} Episodes` : '',
              poster: s.poster || '',
              note: s.overview || '',
              status: target.status === 'Watched' ? 'Watched' : 'To Watch'
            }));
          }
          const yrs = target.parts.map((pt) => String(pt.year || '').match(/\d{4}/)?.[0]).filter(Boolean).sort();
          if (yrs.length >= 2) target.year = `${yrs[0]}–${yrs[yrs.length - 1]}`;
          target.runtime = expectedCleanRuntime || `${target.parts.length} Seasons`;
          target.updatedAt = now;
        } else if (expectedCleanRuntime) {
          target.runtime = expectedCleanRuntime;
          target.updatedAt = now;
        }
      } catch {}
    };

    await Promise.all([
      syncSeriesSeasons(/^young sheldon$/i, 'Young Sheldon', '2017', '7 Seasons'),
      syncSeriesSeasons(/^gram chikitsalay$/i, 'Gram Chikitsalay', '2025', '2 Seasons'),
      syncSeriesSeasons(/^the rookie$/i, 'The Rookie', '2018', '')
    ]);

    state.standardizeLibraryV1 = true;
    mutated = true;
    vaultMutated = true;
  }

  // 2. Heal missing or IMPAwards posters using official TMDB posters
  const toHeal = watchlist.filter(w => !w.poster || /impawards\.com|filmaffinity\.com|keralatv\.in|aguamenti\.news/i.test(String(w.poster))).slice(0, 12);
  if (toHeal.length) {
    await Promise.all(toHeal.map(async (item) => {
      const tmdb = await fetchTmdbIndiaInfo(item.title, item.year, item.type || 'auto');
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

  // Heal Pride and Prejudice (2026) seed premiere date typo (premiered Dec 3, 2026 on Netflix India)
  const pnp = watchlist.find(w => w.id === 'pride-prejudice-2026' && w.releaseDate === '2026-12-18');
  if (pnp) {
    pnp.releaseDate = '2026-12-03';
    pnp.updatedAt = now;
    mutated = true;
  }

  state.watchlist = watchlist;
  return { mutated, vaultMutated };
}
