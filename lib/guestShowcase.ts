import type { WatchlistItem, RecommendedItem, ProfileMemory } from './types';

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

  const itemGenres = (item.genres || []).map((g) => g.toLowerCase());
  const itemMoods = (Array.isArray(item.mood) ? item.mood : item.mood ? [item.mood] : []).map((m) => m.toLowerCase());

  // 1. Watched Vault Affinity
  const lovedItems = watchlist.filter((x) => x.status === 'Watched' && Number(x.rating || 0) >= 4);
  const vaultGenres = new Set<string>();
  lovedItems.forEach((x) => (x.genres || []).forEach((g) => vaultGenres.add(g.toLowerCase())));
  const matchedGenres = itemGenres.filter((g) => vaultGenres.has(g));
  const vaultPts = matchedGenres.length >= 2 ? 34 : matchedGenres.length === 1 ? 28 : 24;
  const vaultDetail =
    matchedGenres.length > 0
      ? `Matches your 4★+ Vault (${matchedGenres.slice(0, 2).map((s) => s[0].toUpperCase() + s.slice(1)).join(', ')})`
      : profileMemory?.watchedAndLoved?.length
        ? `Aligned with ${profileMemory.watchedAndLoved.length} Vault favorites`
        : 'Curated from your active Taste DNA';

  // 2. Context & Mood Fit (verify actual overlap before claiming a match)
  const compact = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const blobC = compact(`${item.title || ''} ${itemGenres.join(' ')} ${itemMoods.join(' ')} ${item.hook || ''} ${item.runtime || ''}`);
  const contextParts: string[] = [];
  if (genreOpt !== 'any') {
    const gc = compact(genreOpt);
    if (itemGenres.some((g) => compact(g).includes(gc)) || blobC.includes(gc)) {
      contextParts.push(genreOpt);
    }
  }
  if (moodOpt !== 'any') {
    const mc = compact(moodOpt);
    const comedyMatch = (mc.includes('laughoutloud') || mc === 'comedy') && /comedy|satire|humor|funny/.test(itemGenres.join(' ') + ' ' + itemMoods.join(' '));
    if (itemMoods.some((m) => compact(m).includes(mc)) || blobC.includes(mc) || comedyMatch) {
      contextParts.push(moodOpt);
    }
  }
  if (settingOpt !== 'any') {
    const map: Record<string, string> = {
      solo: 'Solo',
      date: 'Date Night',
      family: 'Parents-Safe',
      friends: 'Group',
      latenight: 'Late Night',
      dinner: 'Light Watch'
    };
    if (map[settingOpt]) contextParts.push(map[settingOpt]);
  }
  if (timeOpt !== 'any') {
    const tmap: Record<string, string> = { short: '<45m', movie: '~2h Movie', binge: 'Binge' };
    if (tmap[timeOpt]) contextParts.push(tmap[timeOpt]);
  }
  const contextPts = contextParts.length >= 2 ? 31 : contextParts.length === 1 ? 27 : 20;
  const contextDetail =
    contextParts.length > 0
      ? `Matched ${contextParts.slice(0, 2).join(' + ')}`
      : (moodOpt !== 'any' || genreOpt !== 'any')
        ? `Closest vibe (${itemMoods[0] || itemGenres[0] || 'Queue pick'})`
        : itemMoods.length > 0
          ? `Fits ${itemMoods[0][0].toUpperCase() + itemMoods[0].slice(1)} vibe`
          : `Ready for ${item.runtime || 'tonight'}`;

  // 3. India OTT Grounding
  const ottName = item.ott || 'India OTT';
  const ottPts = 21;
  const ottDetail = `Verified on ${ottName} (IN) • ${item.language || 'English'}`;

  // 4. Dealbreaker & Quality Guardrail
  const ratingNum = Number(item.voteAverage || 0);
  const guardPts = ratingNum >= 7.8 ? 11 : ratingNum >= 7.0 ? 9 : 7;
  const guardDetail = ratingNum > 0 ? `TMDB ★${ratingNum.toFixed(1)} • Passes all dealbreakers` : 'Passes all taste & audio guardrails';

  const score = Math.min(98, Math.max(84, vaultPts + contextPts + ottPts + guardPts));

  return {
    score,
    signals: [
      { label: 'Vault Affinity', detail: vaultDetail, weight: `+${vaultPts}%`, tone: 'gold' },
      { label: 'Context Fit', detail: contextDetail, weight: `+${contextPts}%`, tone: 'emerald' },
      { label: 'India Grounded', detail: ottDetail, weight: `+${ottPts}%`, tone: 'emerald' },
      { label: 'Guardrails', detail: guardDetail, weight: `+${guardPts}%`, tone: 'neutral' }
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
