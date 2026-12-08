import type { WatchlistItem, RecommendedItem, ProfileMemory } from './types';
import { normalizeGenresForDisplay, normalizeMoodsForDisplay } from './formatChat';
import { getEffectiveRating } from './tasteDna';

export interface ExplainableSignal {
  label: string;
  detail: string;
  weight: string;
  tone: 'gold' | 'emerald' | 'neutral';
}

export interface ExplainableMatch {
  score: number;
  signals: ExplainableSignal[];
}

function compactTag(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function extractCastNames(item: Partial<WatchlistItem>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw?: string) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  };
  if (Array.isArray(item.castProfiles)) {
    for (const cp of item.castProfiles) add(cp?.name);
  }
  if (Array.isArray(item.cast)) {
    for (const c of item.cast) add(c);
  }
  return out;
}

function cleanTitleNorm(s?: string): string {
  return String(s || '')
    .replace(/\s*\(\d{4}.*?\)\s*$/, '')
    .trim()
    .toLowerCase();
}

export function computeExplainableMatch(
  item: WatchlistItem,
  opts: {
    watchlist: WatchlistItem[];
    profileMemory?: ProfileMemory | null;
    timeOpt?: string;
    settingOpt?: string;
    genreOpt?: string;
    moodOpt?: string;
  }
): ExplainableMatch {
  const { watchlist, profileMemory, timeOpt = 'any', settingOpt = 'any', genreOpt = 'any', moodOpt = 'any' } = opts;
  const extraG = profileMemory?.extraGenres || [];
  const extraM = profileMemory?.extraMoods || [];

  const normItemGenres = normalizeGenresForDisplay(item.genres, extraG, false);
  const normItemMoods = normalizeMoodsForDisplay(item.mood, extraM, false);
  const rawItemGenres = (item.genres || []).map((g) => String(g || '').trim()).filter(Boolean);
  const rawItemMoods = (Array.isArray(item.mood) ? item.mood : item.mood ? [item.mood] : [])
    .map((m) => String(m || '').trim())
    .filter(Boolean);

  const itemGenresForMatch = normItemGenres.length ? normItemGenres : rawItemGenres;
  const itemMoodsForMatch = normItemMoods.length ? normItemMoods : rawItemMoods;
  const fullBlobLower = `${item.title || ''} ${itemGenresForMatch.join(' ')} ${rawItemGenres.join(' ')} ${itemMoodsForMatch.join(' ')} ${rawItemMoods.join(' ')} ${item.hook || ''} ${item.runtime || ''}`.toLowerCase();
  const fullBlobCompact = compactTag(fullBlobLower);

  // =========================================================================
  // 1. VAULT & GOAT DNA (0–35%): All 4★+ Watched Vault titles + 3.5× GOAT
  // =========================================================================
  const genreWeights: Record<string, number> = {};
  const moodWeights: Record<string, number> = {};
  const goatGenres = new Set<string>();
  const goatMoods = new Set<string>();
  const actorVaultCounts: Record<string, { name: string; count: number }> = {};

  for (const w of watchlist) {
    const watchedParts = Array.isArray(w.parts) ? w.parts.filter((p) => p.status === 'Watched') : [];
    const isWatched = w.status === 'Watched' || watchedParts.length > 0;
    if (!isWatched) continue;

    const effRating = getEffectiveRating(w);
    const hasGoat = Boolean(w.isMasterpiece || watchedParts.some((p) => p.isMasterpiece));
    if (effRating < 4.0 && !hasGoat) continue;

    // 4.0★ = 3.0, 4.5★ = 4.0, 5.0★ = 5.0; GOAT Crown = 3.5× boost
    const baseW = effRating >= 5 ? 5.0 : effRating >= 4.5 ? 4.0 : 3.0;
    const weight = hasGoat ? baseW * 3.5 : baseW;

    const wGenres = normalizeGenresForDisplay(w.genres, extraG, false);
    for (const g of wGenres.length ? wGenres : w.genres || []) {
      const k = compactTag(g);
      if (!k) continue;
      genreWeights[k] = (genreWeights[k] || 0) + weight;
      if (hasGoat) goatGenres.add(k);
    }

    const wMoods = normalizeMoodsForDisplay(w.mood, extraM, false);
    const wMoodList = wMoods.length ? wMoods : Array.isArray(w.mood) ? w.mood : w.mood ? [w.mood] : [];
    for (const m of wMoodList) {
      const k = compactTag(m);
      if (!k) continue;
      moodWeights[k] = (moodWeights[k] || 0) + weight;
      if (hasGoat) goatMoods.add(k);
    }

    // Track actors/actresses from all 4★+ Vault titles (both castProfiles & cast)
    for (const actorName of extractCastNames(w)) {
      const ak = actorName.toLowerCase();
      if (!actorVaultCounts[ak]) actorVaultCounts[ak] = { name: actorName, count: 0 };
      actorVaultCounts[ak].count += 1;
    }
  }

  const maxGenreW = Math.max(1, ...Object.values(genreWeights));
  const maxMoodW = Math.max(1, ...Object.values(moodWeights));

  const matchedVaultGenres: { label: string; w: number; goat: boolean }[] = [];
  for (const g of itemGenresForMatch) {
    const k = compactTag(g);
    const w = genreWeights[k] || 0;
    if (w > 0) matchedVaultGenres.push({ label: g, w, goat: goatGenres.has(k) });
  }
  matchedVaultGenres.sort((a, b) => b.w - a.w);

  const matchedVaultMoods: { label: string; w: number; goat: boolean }[] = [];
  for (const m of itemMoodsForMatch) {
    const k = compactTag(m);
    const w = moodWeights[k] || 0;
    if (w > 0) matchedVaultMoods.push({ label: m, w, goat: goatMoods.has(k) });
  }
  matchedVaultMoods.sort((a, b) => b.w - a.w);

  let genrePts = 0;
  if (matchedVaultGenres.length > 0) {
    const top1 = matchedVaultGenres[0].w / maxGenreW;
    const top2 = matchedVaultGenres[1] ? matchedVaultGenres[1].w / maxGenreW : 0;
    const gRatio = Math.min(1, top1 * 0.72 + top2 * 0.35 + (matchedVaultGenres.some((x) => x.goat) ? 0.12 : 0));
    genrePts = Math.round(gRatio * 22);
  }

  let moodPts = 0;
  if (matchedVaultMoods.length > 0) {
    const top1 = matchedVaultMoods[0].w / maxMoodW;
    const top2 = matchedVaultMoods[1] ? matchedVaultMoods[1].w / maxMoodW : 0;
    const mRatio = Math.min(1, top1 * 0.75 + top2 * 0.3 + (matchedVaultMoods.some((x) => x.goat) ? 0.12 : 0));
    moodPts = Math.round(mRatio * 13);
  }

  const vaultPts = Math.min(35, genrePts + moodPts);
  const hitGoat = matchedVaultGenres.some((x) => x.goat) || matchedVaultMoods.some((x) => x.goat);
  const topVaultLabels = [
    ...matchedVaultGenres.slice(0, 2).map((x) => x.label),
    ...matchedVaultMoods.slice(0, 1).map((x) => x.label)
  ].slice(0, 2);

  const vaultDetail =
    vaultPts > 0 && topVaultLabels.length > 0
      ? `Matches your ${hitGoat ? '4★+ Vault & GOAT' : '4★+ Vault'} (${topVaultLabels.join(', ')})`
      : 'New territory outside your 4★+ Vault';

  // =========================================================================
  // 2. TONIGHT'S CONTEXT FIT (0–30%): Strictly verify every selected filter
  // =========================================================================
  const selectedChecks: { label: string; matched: boolean }[] = [];

  if (timeOpt !== 'any') {
    const tLabel = timeOpt === 'short' ? '<45m / Ep' : timeOpt === 'movie' ? '~2 Hr Movie' : 'Weekend Binge';
    let ok = false;
    if (timeOpt === 'movie') {
      ok = item.type !== 'series';
    } else if (timeOpt === 'short') {
      if (item.type === 'series') ok = true;
      else {
        const rt = String(item.runtime || '');
        if (/\bep(?:isode)?s?\b/i.test(rt)) ok = true;
        else if (!/\d+\s*h/i.test(rt)) {
          const m = rt.match(/(\d+)\s*(?:m|min)/i);
          ok = Boolean(m && Number(m[1]) < 60);
        }
      }
    } else if (timeOpt === 'binge') {
      ok = item.type === 'series' || /trilogy|parts|2 films|seasons|episodes/i.test(fullBlobLower);
    }
    selectedChecks.push({ label: tLabel, matched: ok });
  }

  if (settingOpt !== 'any') {
    const sMap: Record<string, string> = {
      solo: 'Solo',
      date: 'Date Night',
      friends: 'Friends / Group',
      latenight: 'Late Night',
      dinner: 'Dinner / Light'
    };
    const sLabel = sMap[settingOpt] || settingOpt;
    let ok = false;
    if (settingOpt === 'date') {
      ok =
        /romance|romantic|heartwarming|cozy|comfort|comedy|feel-good|couple|love|holiday/.test(fullBlobLower) &&
        !/serial killer|slasher|gory|war/.test(fullBlobLower);
    } else if (settingOpt === 'solo') {
      ok = /thriller|mystery|crime|detective|dark|gritty|mind-bending|action|fast-paced|slow-burn|intense|heist|suspense|drama/.test(
        fullBlobLower
      );
    } else if (settingOpt === 'friends') {
      ok = /action|adventure|comedy|laugh-out-loud|heist|fast-paced|thriller|horror comedy|satire|fun/.test(fullBlobLower);
    } else if (settingOpt === 'latenight') {
      ok = /thriller|mystery|slow-burn|atmospheric|cozy|comfort|fast-paced|bingeable|dark|mind-bending/.test(fullBlobLower);
    } else if (settingOpt === 'dinner') {
      ok =
        /light|feel-good|cozy|comfort|laugh-out-loud|comedy|heartwarming|family|nostalgic/.test(fullBlobLower) &&
        !/dark & gritty|tearjerker|serial killer|violent/.test(fullBlobLower);
    }
    selectedChecks.push({ label: sLabel, matched: ok });
  }

  if (genreOpt !== 'any') {
    const gc = compactTag(genreOpt);
    const ok =
      itemGenresForMatch.some((g) => compactTag(g) === gc || compactTag(g).includes(gc)) ||
      rawItemGenres.some((g) => compactTag(g).includes(gc)) ||
      fullBlobCompact.includes(gc);
    selectedChecks.push({ label: genreOpt, matched: ok });
  }

  if (moodOpt !== 'any') {
    const mc = compactTag(moodOpt);
    const isComedyMood = mc.includes('laughoutloud') || mc === 'comedy';
    const ok =
      itemMoodsForMatch.some((m) => compactTag(m) === mc || compactTag(m).includes(mc)) ||
      rawItemMoods.some((m) => compactTag(m).includes(mc)) ||
      fullBlobCompact.includes(mc) ||
      (isComedyMood && /comedy|satire|rom-?com|funny|humor/.test(fullBlobLower));
    selectedChecks.push({ label: moodOpt, matched: ok });
  }

  let contextPts = 15;
  let contextDetail = 'Open pick (no filters set)';
  if (selectedChecks.length > 0) {
    const hits = selectedChecks.filter((c) => c.matched).map((c) => c.label);
    const misses = selectedChecks.filter((c) => !c.matched).map((c) => c.label);
    contextPts = Math.round((hits.length / selectedChecks.length) * 30);
    if (hits.length === selectedChecks.length) {
      contextDetail = `Matched ${hits.slice(0, 3).join(' + ')}`;
    } else if (hits.length > 0) {
      contextDetail = `Matched ${hits.slice(0, 2).join(', ')} • Relaxed ${misses[0]}`;
    } else {
      contextDetail = `Relaxed ${misses.slice(0, 2).join(', ')} (closest pick)`;
    }
  }

  // =========================================================================
  // 3. CRAFT & RATING (0–20%): Honest TMDB scaling (unrated = neutral 10%)
  // =========================================================================
  const ratingNum = parseFloat(String(item.voteAverage || '0'));
  const ratingSrc = String((item as any).reviewSource || 'TMDB').trim() || 'TMDB';
  let craftPts = 10;
  let craftDetail = 'No TMDB or web reviews yet (neutral)';
  if (Number.isFinite(ratingNum) && ratingNum > 0) {
    if (ratingNum >= 8.5) craftPts = 20;
    else if (ratingNum >= 8.0) craftPts = 18;
    else if (ratingNum >= 7.5) craftPts = 15;
    else if (ratingNum >= 7.0) craftPts = 12;
    else if (ratingNum >= 6.5) craftPts = 9;
    else if (ratingNum >= 6.0) craftPts = 6;
    else craftPts = Math.max(2, Math.round(ratingNum));

    const tierLabel =
      ratingNum >= 7.8 ? 'Acclaimed craft' : ratingNum >= 6.8 ? 'Strong crowd-pleaser' : 'Mixed reception';
    craftDetail = `${ratingSrc} ★${ratingNum.toFixed(1)} • ${tierLabel}`;
  }

  // =========================================================================
  // 4. FAVOURITES & CAST EDGE (0–15%): 4 honest scenarios, zero forced text
  // =========================================================================
  const lovedTitleSet = new Set((profileMemory?.watchedAndLoved || []).map((t) => cleanTitleNorm(t)).filter(Boolean));
  const itemTagSet = new Set([...itemGenresForMatch, ...itemMoodsForMatch].map((t) => compactTag(t)).filter(Boolean));

  const favMatches: { title: string; overlap: number }[] = [];
  for (const w of watchlist) {
    if (w.id === item.id) continue;
    const isFav = Boolean((w as any).isFavorite || lovedTitleSet.has(cleanTitleNorm(w.title)));
    if (!isFav) continue;
    const wTags = new Set(
      [
        ...normalizeGenresForDisplay(w.genres, extraG, false),
        ...normalizeMoodsForDisplay(w.mood, extraM, false)
      ]
        .map((t) => compactTag(t))
        .filter(Boolean)
    );
    let overlap = 0;
    itemTagSet.forEach((t) => {
      if (wTags.has(t)) overlap += 1;
    });
    // Tight threshold (>= 2 shared tags with a specific Favourite) avoids double-counting Box 1
    if (overlap >= 2) {
      favMatches.push({ title: w.title, overlap });
    }
  }
  favMatches.sort((a, b) => b.overlap - a.overlap);

  let favPts = 0;
  if (favMatches.length >= 2 || (favMatches[0]?.overlap || 0) >= 3) favPts = 8;
  else if (favMatches.length === 1) favPts = 6;

  // Cast Affinity against all 4★+ Vault actors/actresses
  const matchedActors: { name: string; count: number }[] = [];
  for (const actorName of extractCastNames(item)) {
    const hit = actorVaultCounts[actorName.toLowerCase()];
    if (hit && hit.count > 0) {
      matchedActors.push(hit);
    }
  }
  matchedActors.sort((a, b) => b.count - a.count);

  let castPts = 0;
  if (matchedActors.length > 0) {
    if (matchedActors[0].count >= 2 || matchedActors.length >= 2) castPts = 7;
    else castPts = 5;
  }

  const edgePts = Math.min(15, favPts + castPts);
  const topFavNames = favMatches.slice(0, 2).map((f) => f.title).join(', ');
  const topActor = matchedActors[0];

  let edgeDetail = 'Fresh cast & vibe outside your Favourites';
  if (favPts > 0 && castPts > 0 && topActor) {
    edgeDetail = `Echoes ${favMatches[0].title} • Stars ${topActor.name}`;
  } else if (favPts > 0) {
    edgeDetail = `Similar vibe to Favourites (${topFavNames})`;
  } else if (castPts > 0 && topActor) {
    edgeDetail = `Stars ${topActor.name} (${topActor.count} ${topActor.count === 1 ? 'title' : 'titles'} in 4★+ Vault)`;
  }

  // Honest total score — NO artificial 84% floor
  const score = Math.min(99, Math.max(0, vaultPts + contextPts + craftPts + edgePts));

  return {
    score,
    signals: [
      { label: 'Vault & GOAT DNA', detail: vaultDetail, weight: `+${vaultPts}%`, tone: vaultPts > 0 ? 'gold' : 'neutral' },
      { label: 'Context Fit', detail: contextDetail, weight: `+${contextPts}%`, tone: contextPts >= 15 ? 'emerald' : 'neutral' },
      { label: 'Craft & Rating', detail: craftDetail, weight: `+${craftPts}%`, tone: craftPts >= 12 ? 'gold' : 'neutral' },
      { label: 'Favourites & Cast', detail: edgeDetail, weight: `+${edgePts}%`, tone: edgePts > 0 ? 'emerald' : 'neutral' }
    ]
  };
}

// Read-only sample batch shown ONLY in Guest Preview Mode when live Cinepicks queue is 0 (₹0 API cost)
export const GUEST_DEMO_CINEPICKS: RecommendedItem[] = [
  {
    id: 'demo-pick-1',
    type: 'series',
    title: 'Dark Matter',
    year: '2024',
    summary:
      'A Chicago physicist is abducted into an alternate version of his own life and must navigate a labyrinth of parallel realities to return to his family.',
    genres: ['Sci-Fi', 'Thriller & Mystery', 'Drama'],
    mood: ['Mind-Bending / Smart', 'Fast-Paced / Bingeable'],
    language: 'English • Hindi Dub',
    ott: 'Apple TV+',
    ottTag: 'Included',
    runtime: '9 Episodes • 50m',
    finalBossReason: 'High-concept sci-fi thriller verified on Apple TV+ India with crisp 9-episode pacing.',
    badge: 'Preview Pick',
    poster: 'https://image.tmdb.org/t/p/w500/c6MRUtHz0n3UCRW09T7s2B9lG1U.jpg',
    backdrop: 'https://image.tmdb.org/t/p/w1280/96RT2A47UdzWlUfvIERFyBsLhL2.jpg',
    voteAverage: '7.8',
    url: 'https://tv.apple.com/in/search?term=Dark%20Matter'
  },
  {
    id: 'demo-pick-2',
    type: 'movie',
    title: 'Maharaja',
    year: '2024',
    summary:
      'A quiet barber reports a seemingly bizarre theft to the police, gradually unraveling a razor-sharp non-linear mystery packed with twists.',
    genres: ['Thriller & Mystery', 'Action & Adventure', 'Drama'],
    mood: ['Mind-Bending / Smart', 'Dark & Gritty'],
    language: 'Hindi Dub • Tamil',
    ott: 'Netflix',
    ottTag: 'Included',
    runtime: '2h 21m',
    finalBossReason: 'Precision screenplay with an unforgettable payoff—verified streaming on Netflix India in Hindi.',
    badge: 'Preview Pick',
    poster: 'https://image.tmdb.org/t/p/w500/3W0v956XxSG5xgm7LB6qu8ExYJ2.jpg',
    backdrop: 'https://image.tmdb.org/t/p/w1280/sA8n403jA3N9S5zE9R4w8p9s0nF.jpg',
    voteAverage: '8.4',
    url: 'https://www.netflix.com/search?q=Maharaja'
  },
  {
    id: 'demo-pick-3',
    type: 'series',
    title: 'Panchayat',
    year: '2020',
    summary:
      'An engineering graduate reluctantly takes a village secretary job in rural Uttar Pradesh, discovering warmth, dry humor, and unexpected purpose.',
    genres: ['Comedy & Satire', 'Drama'],
    mood: ['Cozy / Comfort Watch', 'Romantic / Heartwarming'],
    language: 'Hindi',
    ott: 'Prime Video',
    ottTag: 'Included',
    runtime: '4 Seasons • 35m',
    finalBossReason: 'Effortless comfort binge verified on Prime Video India—ideal for light evenings or family watch.',
    badge: 'Preview Pick',
    poster: 'https://image.tmdb.org/t/p/w500/2j8pT0xJ0P5V7hW0w2T2x5P2r6h.jpg',
    voteAverage: '8.9',
    url: 'https://www.primevideo.com/search/ref=atv_nb_sr?phrase=Panchayat'
  }
];

export interface GuestChatDemo {
  id: string;
  prompt: string;
  tag: string;
  reply: string;
}

export const GUEST_CHAT_SHOWCASE: GuestChatDemo[] = [
  {
    id: 'demo-hallucination',
    prompt: 'How does CineMate prevent India OTT hallucinations?',
    tag: 'AI Architecture',
    reply:
      'Every candidate generated by **Gemini AI** passes through a strict **Verify-Before-Render** gate against live **TMDB India Watch Providers (`region=IN`)** before it ever reaches the UI.\n\n• **Provider Check:** Confirms active subscription rights on Netflix, Prime Video, JioHotstar, or Apple TV+ India.\n• **45-Day Cooldown Loop:** Titles marked *Not on India OTT* are parked for 45 days and automatically re-checked once regional rights land.\n• **Zero Cost:** Entire pipeline runs on Vercel Serverless + Upstash Redis at **₹0 / mo**.'
  },
  {
    id: 'demo-thriller',
    prompt: 'Recommend a smart Hindi-dubbed thriller on Netflix India',
    tag: 'Verified Pick',
    reply:
      '**Top Verified Match — Maharaja (2024)** · `Netflix India • Included` · `Hindi Dub Available` · `★ 8.4`\n\n**Why it fits Taste DNA:** Non-linear mystery structure, zero filler pacing (2h 21m), and high affinity with smart thriller ratings in the Watched Vault.\n\n*Preview Mode active — unlock with PIN to run live Gemini queries or save directly to your queue.*'
  },
  {
    id: 'demo-cooldown',
    prompt: 'How do the 45-Day Cooldown & Cinebell Radar work together?',
    tag: 'Retention Loop',
    reply:
      'CineMate replaces passive bookmarking with two automated state machines:\n\n1. **Cinebell 3-Tier Radar:** Tracks *Next Chapters* (`Announced` / `In Theatres`) → shifts into the gilded *Premiere Calendar* (`DAYS · HRS · MIN`) → surfaces in the 7-day *Streaming Now* feed with **5 VAPID Web Push triggers**.\n2. **45-Day Cooldown Resurfacer:** Keeps skipped picks out of your way for 45 days, then resurfaces up to **+2 bonus picks** separate from your 3 fresh Cinepicks once India streaming goes live.'
  }
];
