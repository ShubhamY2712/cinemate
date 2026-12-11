import { NextRequest, NextResponse } from 'next/server';
import { normalizeGenresForDisplay, normalizeMoodsForDisplay } from '@/lib/formatChat';
import {
  getRedis,
  loadState,
  saveState,
  mergeProfileMemory,
  buildProfilePrompt,
  callGemini,
  callGeminiStream,
  fetchTmdbIndiaInfo,
  lookupTmdbFromQuery,
  syncWatchlistAndHealPosters
} from '@/lib/curator.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim().slice(0, 64);
  return (req.headers.get('x-real-ip') || 'unknown').trim().slice(0, 64);
}

function normalizeOttString(raw: any): string {
  const str = String(raw || '').trim();
  if (!str || /^(check ott|tba|unknown|n\/a|none)$/i.test(str)) return '';
  const parts = str
    .split(/\s*(?:\/|\||,|&|\band\b)\s*/i)
    .map((seg) => seg.trim())
    .filter(Boolean)
    .map((seg) => {
      const low = seg.toLowerCase();
      if (low.includes('prime') || low.includes('amazon video') || low === 'amazon') return 'Prime Video';
      if (low.includes('netflix')) return 'Netflix';
      if (low.includes('hotstar') || low.includes('jiohotstar')) return 'JioHotstar';
      if (low.includes('sony')) return 'SonyLIV';
      if (low.includes('zee5') || low.includes('zee 5')) return 'ZEE5';
      if (low.includes('apple')) return 'Apple TV+';
      if (low.includes('mx')) return 'Amazon MX Player';
      if (low.includes('xstream') || low.includes('airtel')) return 'Airtel Xstream';
      return seg;
    });
  return Array.from(new Set(parts)).join(' / ');
}

function cleanTitleKey(t: any): string {
  return String(t || '')
    .replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '')
    .trim()
    .toLowerCase();
}

async function applyChatActions(state: any, actions: any[], recommendations: any[]): Promise<string[]> {
  if (!Array.isArray(actions) || !actions.length) return [];
  state.watchlist = Array.isArray(state.watchlist) ? state.watchlist : [];
  const applied: string[] = [];
  const nowIso = new Date().toISOString();

  for (const act of actions.slice(0, 8)) {
    const kind = String(act?.type || '').toLowerCase().trim();
    const rawTitle = String(act?.title || '').trim();
    const key = cleanTitleKey(rawTitle);
    if (!kind || !key) continue;

    let existingIdx = state.watchlist.findIndex((w: any) => cleanTitleKey(w.title) === key);
    const recMatch = recommendations.find((r: any) => cleanTitleKey(r.title) === key);

    if (kind === 'remove_from_watchlist') {
      if (existingIdx >= 0) {
        const removed = state.watchlist[existingIdx];
        state.watchlist.splice(existingIdx, 1);
        applied.push(`Removed ${removed.title}`);
      }
      continue;
    }

    if (kind === 'update_ott') {
      const nextOtt = normalizeOttString(act.ott);
      if (existingIdx >= 0 && nextOtt) {
        state.watchlist[existingIdx].ott = nextOtt;
        if (act.ottTag) state.watchlist[existingIdx].ottTag = String(act.ottTag);
        state.watchlist[existingIdx].updatedAt = nowIso;
        applied.push(`Updated ${state.watchlist[existingIdx].title} OTT → ${nextOtt}`);
      }
      continue;
    }

    if (kind === 'move_to_cinelounge' || kind === 'park_in_cinelounge') {
      if (existingIdx >= 0) {
        state.watchlist[existingIdx].section = 'future';
        state.watchlist[existingIdx].updatedAt = nowIso;
        applied.push(`Parked ${state.watchlist[existingIdx].title} in Cinelounge`);
      }
      continue;
    }

    if (kind === 'move_to_cinephile') {
      if (existingIdx >= 0) {
        state.watchlist[existingIdx].section = 'active';
        state.watchlist[existingIdx].updatedAt = nowIso;
        applied.push(`Moved ${state.watchlist[existingIdx].title} to Cinephile`);
      }
      continue;
    }

    // Ensure item exists for add_to_watchlist / add_to_cinebell / mark_watched
    if (existingIdx < 0) {
      const mediaType = act.mediaType === 'series' || recMatch?.type === 'series' ? 'series' : 'movie';
      const tmdb = recMatch ? null : await fetchTmdbIndiaInfo(rawTitle, act.year || '', mediaType);
      const validOtt = normalizeOttString(act.ott) || recMatch?.ott || tmdb?.ott || 'Check OTT';
      const newItem: any = {
        id: 'chat_' + Math.random().toString(36).slice(2, 10),
        type: mediaType,
        section: kind === 'add_to_cinebell' || act.section === 'future' ? 'future' : 'active',
        title: recMatch?.title || rawTitle,
        year: String(act.year || recMatch?.year || tmdb?.year || ''),
        ott: validOtt,
        ottTag: String(act.ottTag || recMatch?.ottTag || tmdb?.ottTag || 'Included'),
        runtime: String(recMatch?.runtime || tmdb?.runtime || (tmdb?.seasons ? `${tmdb.seasons}` : '')),
        genres: (() => {
          const extraG = Array.isArray(state.profileMemory?.extraGenres) ? state.profileMemory.extraGenres : [];
          const rawG =
            Array.isArray(recMatch?.genres) && recMatch.genres.length
              ? recMatch.genres
              : Array.isArray(act.genres) && act.genres.length
                ? act.genres
                : Array.isArray((tmdb as any)?.genres)
                  ? (tmdb as any).genres
                  : [];
          return normalizeGenresForDisplay(rawG, extraG, true);
        })(),
        mood: (() => {
          const extraM = Array.isArray(state.profileMemory?.extraMoods) ? state.profileMemory.extraMoods : [];
          const extraG = Array.isArray(state.profileMemory?.extraGenres) ? state.profileMemory.extraGenres : [];
          const rawM =
            Array.isArray(recMatch?.mood) && recMatch.mood.length
              ? recMatch.mood
              : Array.isArray(act.mood) && act.mood.length
                ? act.mood
                : [];
          if (rawM.length) return normalizeMoodsForDisplay(rawM, extraM, true);
          const rawG =
            Array.isArray(recMatch?.genres) && recMatch.genres.length
              ? recMatch.genres
              : Array.isArray(act.genres) && act.genres.length
                ? act.genres
                : Array.isArray((tmdb as any)?.genres)
                  ? (tmdb as any).genres
                  : [];
          const normG = normalizeGenresForDisplay(rawG, extraG, true).join(' ').toLowerCase();
          const ov = String(recMatch?.summary || tmdb?.overview || '').toLowerCase();
          const inferred: string[] = [];
          if (/comedy|satire|horror comedy/.test(normG)) inferred.push('Laugh-Out-Loud Comedy');
          if (/thriller|mystery|action/.test(normG)) inferred.push('Fast-Paced / Bingeable');
          if (/crime|detective/.test(normG)) inferred.push('Mind-Bending / Smart');
          if (/romance/.test(normG)) inferred.push('Romantic / Heartwarming');
          if (/family/.test(normG)) inferred.push('Light & Feel-Good');
          if (/drama|biopic/.test(normG) && !inferred.includes('Emotional / Tearjerker')) inferred.push('Emotional / Tearjerker');
          if (/dark|gritty|murder|serial killer/.test(ov)) inferred.push('Dark & Gritty');
          return normalizeMoodsForDisplay(inferred.slice(0, 2), extraM, true);
        })(),
        language: recMatch?.language || 'English / Hindi',
        hook: recMatch?.summary || tmdb?.overview || '',
        poster: recMatch?.poster || tmdb?.poster || '',
        backdrop: recMatch?.backdrop || tmdb?.backdrop || '',
        trailerKey: recMatch?.trailerKey || tmdb?.trailerKey || '',
        voteAverage: recMatch?.voteAverage || tmdb?.voteAverage || '',
        cast: recMatch?.cast || tmdb?.cast || [],
        castProfiles: recMatch?.castProfiles || tmdb?.castProfiles || [],
        url: recMatch?.url || tmdb?.tmdbLink || '',
        releaseDate: String(act.releaseDate || recMatch?.releaseDate || tmdb?.indiaDigitalDate || tmdb?.firstAirDate || ''),
        status: kind === 'mark_watched' ? 'Watched' : 'To Watch',
        addedAt: nowIso,
        updatedAt: nowIso
      };
      if (kind === 'mark_watched') {
        const ratingNum = act.rating ? Math.max(1, Math.min(5, Math.round(Number(act.rating) * 2) / 2)) : 4.5;
        newItem.rating = ratingNum;
        newItem.watchedAt = nowIso;
        if (Array.isArray(act.watchedSeasons) && act.watchedSeasons.length) {
          newItem.watchedSeasons = act.watchedSeasons;
        }
        applied.push(`Marked ${newItem.title} Watched · ${ratingNum.toFixed(1)}★`);
      } else if (kind === 'add_to_cinebell' || act.section === 'future') {
        applied.push(`Added ${newItem.title} to Cinebell`);
      } else {
        applied.push(`Added ${newItem.title} to Cinephile`);
      }
      state.watchlist.unshift(newItem);
    } else {
      const target = state.watchlist[existingIdx];
      if (kind === 'mark_watched') {
        const ratingNum = act.rating
          ? Math.max(1, Math.min(5, Math.round(Number(act.rating) * 2) / 2))
          : Number(target.rating || 4.5);
        target.status = 'Watched';
        target.rating = ratingNum;
        target.watchedAt = target.watchedAt || nowIso;
        target.updatedAt = nowIso;
        if (Array.isArray(act.watchedSeasons) && act.watchedSeasons.length) {
          target.watchedSeasons = act.watchedSeasons;
        }
        applied.push(`Marked ${target.title} Watched · ${ratingNum.toFixed(1)}★`);
      } else if (kind === 'add_to_cinebell') {
        target.section = 'future';
        if (act.releaseDate) target.releaseDate = String(act.releaseDate);
        target.updatedAt = nowIso;
        applied.push(`Moved ${target.title} to Cinebell`);
      } else if (kind === 'add_to_watchlist') {
        target.section = act.section === 'future' ? 'future' : 'active';
        if (target.status === 'Dropped') target.status = 'To Watch';
        target.updatedAt = nowIso;
        applied.push(`Updated ${target.title} in Cinephile`);
      }
    }
  }

  return applied;
}

async function processRawGeminiOutput({
  rawText,
  state,
  redis,
  message,
  mediaList
}: {
  rawText: string;
  state: any;
  redis: any;
  message: string;
  mediaList: any[];
}) {
  let reply = rawText;
  let recommendations: any[] = [];
  let followUps: { label: string; prompt: string }[] = [];
  let profileSaved = false;
  let parsedActions: any[] = [];

  const jsonBlockMatch = rawText.match(/```json\s*([\s\S]*?)```/i);
  if (jsonBlockMatch) {
    reply = rawText.replace(jsonBlockMatch[0], '').trim();
    try {
      const parsed = JSON.parse(jsonBlockMatch[1].trim());
      const recList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.recommendations)
        ? parsed.recommendations
        : [];
      if (Array.isArray(parsed?.actions)) {
        parsedActions = parsed.actions;
      }
      if (Array.isArray(parsed?.followUps)) {
        followUps = parsed.followUps
          .map((f: any) => ({
            label: String(f?.label || '').trim().slice(0, 34),
            prompt: String(f?.prompt || '').trim().slice(0, 220)
          }))
          .filter((f: any) => f.label && f.prompt)
          .slice(0, 3);
      }
      if (recList.length) {
        recommendations = await Promise.all(
          recList.map(async (p: any) => {
            const tmdb = await fetchTmdbIndiaInfo(p.title, p.year, p.type);
            return {
              id: 'chat_' + Math.random().toString(36).slice(2, 10),
              type: p.type || tmdb.mediaType || 'movie',
              title: p.title || '',
              year: String(p.year || tmdb.year || ''),
              summary: p.summary || tmdb.overview || '',
              genres: Array.isArray(p.genres) ? p.genres : [],
              mood: Array.isArray(p.mood) ? p.mood : p.mood ? [p.mood] : [],
              setting: p.setting || 'Solo Watch',
              language: p.language || 'English',
              ott: normalizeOttString(p.ott) || tmdb.ott || 'Check OTT',
              ottTag: p.ottTag || tmdb.ottTag || 'Included',
              runtime: p.runtime || tmdb.runtime || '',
              finalBossReason: p.finalBossReason || '',
              badge: p.badge || 'Chat Pick',
              poster: tmdb.poster || '',
              backdrop: tmdb.backdrop || '',
              trailerKey: tmdb.trailerKey || '',
              voteAverage: tmdb.voteAverage || '',
              cast: tmdb.cast || [],
              castProfiles: tmdb.castProfiles || [],
              url: p.url || tmdb.tmdbLink || '',
              releaseDate: p.releaseDate || '',
              alreadyWatched: Boolean(p.alreadyWatched),
              parts:
                Array.isArray(p.parts) && p.parts.length >= 2
                  ? p.parts.map((pt: any, idx: number) => ({
                      label: String(pt?.label || `Part ${idx + 1}`),
                      title: String(pt?.title || `${p.title || 'Part'} ${idx + 1}`),
                      year: String(pt?.year || ''),
                      runtime: String(pt?.runtime || ''),
                      ott: normalizeOttString(pt?.ott) || '',
                      note: String(pt?.note || ''),
                      status: String(pt?.status || (p.alreadyWatched ? 'Watched' : 'To Watch'))
                    }))
                  : [],
              createdAt: new Date().toISOString()
            };
          })
        );
      }
      if (parsed && !Array.isArray(parsed) && parsed.profileUpdate) {
        profileSaved = mergeProfileMemory(state, parsed.profileUpdate);
      }
    } catch {
      recommendations = [];
    }
  }

  if (!recommendations.length && reply) {
    const titleMatches = Array.from(
      reply.matchAll(
        /\*\*([^*\n(]+?)(?:\s*\((\d{4})[^)]*\))?\*\*\s*(?:—|–|-)\s*(Movie|Web Series|Series|Documentary|Limited Series|Mini-Series|Anime)/gi
      )
    );
    const seenTitles = new Set<string>();
    const candidates: any[] = [];
    for (const m of titleMatches) {
      const t = (m[1] || '').trim();
      const y = (m[2] || '').trim();
      const kind = /series|anime/i.test(m[3] || '') ? 'series' : 'movie';
      if (t && !seenTitles.has(t.toLowerCase())) {
        seenTitles.add(t.toLowerCase());
        candidates.push({ title: t, year: y, type: kind });
      }
    }
    if (candidates.length) {
      const lovedSet = new Set(
        (state.profileMemory?.watchedAndLoved || []).map((x: any) =>
          String(x).replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase()
        )
      );
      recommendations = await Promise.all(
        candidates.slice(0, 4).map(async (c) => {
          const tmdb = await fetchTmdbIndiaInfo(c.title, c.year, c.type);
          return {
            id: 'chat_' + Math.random().toString(36).slice(2, 10),
            type: c.type,
            title: c.title,
            year: c.year || tmdb.year || '',
            summary: tmdb.overview || '',
            genres: [],
            mood: [],
            setting: 'Watchlist Pick',
            language: 'English / Hindi',
            ott: tmdb.ott || 'Check OTT',
            ottTag: tmdb.ottTag || 'Included',
            runtime: tmdb.runtime || (tmdb.seasons ? `${tmdb.seasons}` : ''),
            finalBossReason: '',
            badge: 'Chat Pick',
            poster: tmdb.poster || '',
            backdrop: tmdb.backdrop || '',
            trailerKey: tmdb.trailerKey || '',
            voteAverage: tmdb.voteAverage || '',
            cast: tmdb.cast || [],
            url: tmdb.tmdbLink || '',
            releaseDate: '',
            alreadyWatched: lovedSet.has(c.title.toLowerCase()),
            createdAt: new Date().toISOString()
          };
        })
      );
    }
  }

  let vaultSaved = false;
  if (profileSaved || recommendations.some((r) => r.alreadyWatched)) {
    const syncRes = await syncWatchlistAndHealPosters(state, recommendations);
    vaultSaved = Boolean(syncRes && syncRes.vaultMutated);
  }

  const appliedActions = await applyChatActions(state, parsedActions, recommendations);
  if (appliedActions.length) vaultSaved = true;

  // Auto-sync OTT corrections from Curator Chat cards into existing Cinephile / Watched Vault items
  if (recommendations.length && Array.isArray(state.watchlist)) {
    const nowIso = new Date().toISOString();
    for (const rec of recommendations) {
      const recKey = cleanTitleKey(rec.title);
      const validOtt = normalizeOttString(rec.ott);
      if (!recKey || !validOtt) continue;
      const match = state.watchlist.find((w: any) => cleanTitleKey(w.title) === recKey);
      if (match && (match.ott !== validOtt || (rec.ottTag && match.ottTag !== rec.ottTag))) {
        match.ott = validOtt;
        if (rec.ottTag) match.ottTag = rec.ottTag;
        match.updatedAt = nowIso;
        vaultSaved = true;
      }
    }
  }

  const summarizeAttached = (items: any[]) => {
    const vCounts = new Map<string, number>();
    const singles: string[] = [];
    for (const m of items) {
      if (m?.sourceVideo) vCounts.set(String(m.sourceVideo), (vCounts.get(String(m.sourceVideo)) || 0) + 1);
      else singles.push(String(m?.name || 'media'));
    }
    const out: string[] = [];
    vCounts.forEach((cnt, vName) => out.push(`${vName} (${cnt} keyframes)`));
    out.push(...singles);
    return out.join(', ');
  };
  const userText =
    message +
    (mediaList.length ? `\n[Attached: ${summarizeAttached(mediaList)}]` : '');
  state.chatHistory = [
    ...(state.chatHistory || []),
    { role: 'user', text: userText, createdAt: new Date().toISOString() },
    {
      role: 'assistant',
      text: reply,
      recommendations,
      followUps,
      profileSaved,
      vaultSaved,
      appliedActions,
      createdAt: new Date().toISOString()
    }
  ].slice(-60);
  await saveState(redis, state);

  return {
    ok: true,
    reply,
    recommendations,
    followUps,
    profileSaved,
    vaultSaved,
    appliedActions,
    profileMemory: state.profileMemory,
    watchlist: state.watchlist
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const redis = getRedis();
    const expectedPin = String(process.env.EDIT_PIN || '1234');
    const providedPin = String(req.headers.get('x-cinemate-pin') || body.pin || '').trim();
    const ip = getClientIp(req);
    const rlKey = `cinemate:pin_rl:${ip}`;

    const currentFails = Number((await redis.get(rlKey)) || 0);
    if (currentFails >= 2) {
      return NextResponse.json(
        { ok: false, error: 'Too many wrong PIN attempts. Locked for 1 hour.' },
        { status: 429 }
      );
    }

    if (!providedPin) {
      return NextResponse.json(
        { ok: false, error: 'Unlock with your 4-digit PIN to use CineMate Chat.' },
        { status: 401 }
      );
    }

    if (providedPin !== expectedPin) {
      const nextFails = await redis.incr(rlKey);
      if (nextFails === 1) await redis.expire(rlKey, 3600);
      const locked = nextFails >= 2;
      return NextResponse.json(
        {
          ok: false,
          error: locked
            ? 'Too many wrong PIN attempts. Locked for 1 hour.'
            : 'Incorrect PIN. 1 attempt remaining this hour.'
        },
        { status: locked ? 429 : 401 }
      );
    }

    const message = String(body.message || '').trim();
    const mediaList = Array.isArray(body.mediaList)
      ? body.mediaList.filter((m: any) => m && m.dataBase64).slice(0, 16)
      : body.media && body.media.dataBase64
      ? [body.media]
      : [];

    if (!message && !mediaList.length) {
      return NextResponse.json(
        { ok: false, error: 'Please enter a message or upload Reels/screenshots.' },
        { status: 400 }
      );
    }

    const state = await loadState(redis);
    const history = (
      Array.isArray(body.history) && body.history.length ? body.history : state.chatHistory || []
    ).slice(-10);
    const tmdbPre = message ? await lookupTmdbFromQuery(message) : null;
    const tmdbContext = tmdbPre
      ? `TMDB BASELINE REFERENCE FOR "${tmdbPre.title}" (${tmdbPre.type}): Year=${tmdbPre.year || 'N/A'}, Seasons=${tmdbPre.seasons || 'N/A'}, Runtime=${tmdbPre.runtime || 'N/A'}, India OTT=${tmdbPre.ott || 'Missing'} (${tmdbPre.ottTag || 'N/A'}). IMPORTANT: TMDB can be incomplete or outdated for 2026–2027 India OTT rights, Hindi dubs, and official sequel subtitles—ALWAYS cross-check with live Google Search grounding and correct or complete any wrong/missing fields.`
      : '';

    const systemInstructions = [
      buildProfilePrompt(state),
      '',
      'CHAT RESPONSE FORMAT & TONE:',
      'Use live Google Search grounding when checking India OTT rights, Hindi dubs, 2026–2027 release dates, or trending Reels/Reddit/Letterboxd titles. NEVER include disclaimers like "Because I do not have live access" or "Where the gaps are".',
      'IMPORTANT — NO DUPLICATE MOVIE BLOCKS:',
      'Whenever you recommend, discuss, or identify specific movies or web series (and include them in the trailing JSON "recommendations" array), write ONLY a brief, warm 1-2 sentence conversational intro in your reply text. DO NOT repeat the title, storyline, genres, language, OTT, runtime, or verdict in markdown — the app renders a rich unified poster card directly from your JSON "recommendations" array.',
      'Put the rich, complete details INSIDE each JSON recommendation object instead:',
      '- "summary": Rich, engaging spoiler-free storyline & setup (3-5+ sentences introducing the world/setting, characters, central conflict, stakes, and tone — never restrict to 2 lines).',
      '- "finalBossReason": Rich, insightful CineMate Verdict (3-4+ full sentences — NEVER restrict to 1-2 short lines): explain specifically why it matches the user taste DNA and past favourites, ideal watch setting (Solo / Weekend / Family), binge hours & pacing for web series, franchise watch order if applicable, and any honest heads-up.',
      '- "alreadyWatched": ALWAYS false unless the user explicitly says they already watched it or it is already in their Watched Vault.',
      'Only use structured markdown in your reply text when answering a general question with NO recommendation cards.',
      'MULTIMODAL REEL & BATCH SCREENSHOT EXTRACTOR (UP TO 10 FILES):',
      'If the user uploads Instagram Reel videos or 1–10 screenshots, identify EVERY distinct movie/series across all clips/frames, verify live India OTT availability + Hindi dubs, mark alreadyWatched=true for anything already in their Watched/Loved list, and group multi-part movies into ONE swipeable franchise card.',
      '',
      'ACTION-CAPABLE CHAT (NATURAL-LANGUAGE LIBRARY COMMANDS):',
      'If the user explicitly asks to add a title to Cinephile/Watchlist, add to Cinebell/Premiere Calendar, move/park a title in Cinelounge, move back to Cinephile, mark watched with a rating, fix an OTT tag, or remove/drop a title, include an "actions" array in the trailing JSON:',
      '[{"type":"add_to_watchlist"|"add_to_cinebell"|"move_to_cinelounge"|"move_to_cinephile"|"mark_watched"|"update_ott"|"remove_from_watchlist","title":"","year":"","mediaType":"movie"|"series","section":"active"|"future","rating":4.5,"ott":"","ottTag":"Included"|"Rent","watchedSeasons":[],"releaseDate":"YYYY-MM-DD"}]',
      '',
      'SPECIAL CURATOR MODES (ACTIVATE AUTOMATICALLY WHEN RELEVANT):',
      '1. VAGUE-MEMORY MOVIE DETECTIVE ("Find That Film"): If the user describes a half-remembered scene, plot fragment, actor vibe, twist, or clip without knowing the title, use live Google Search grounding to identify it. If confident, return the exact title card with badge "Detective Match" and briefly state which clues matched plus live India OTT availability. If 2–3 plausible candidates exist, return those top 2–3 suspects as cards (badge "Detective Match") and ask 1–2 crisp narrowing questions in your intro (e.g., language, era, or ending detail) so they can spot the right poster immediately.',
      '2. EMOTIONAL VIBE / MOOD ANTIDOTE: If the user describes their day, energy, weather, or emotional state (e.g., drained, raining, restless, nostalgic, overwhelmed, cozy), read the emotional subtext rather than robotic genre labels. Acknowledge their vibe in 1 warm, grounded sentence, then return 2–3 tonal antidotes (badge "Mood Antidote") — prioritizing standout matches already sitting in their Cinephile queue alongside 1–2 fresh India OTT picks.',
      '3. QUEUE DETOX ("Roast My Watchlist"): If the user asks to roast, detox, audit, or clean up their Cinephile watchlist, inspect the ACTIVE CINEPHILE QUEUE INVENTORY provided below against their 5★ GOATs, Watched Vault Taste DNA, TMDB ratings, and queue age. Write a witty, brutally honest, structured markdown reply with 4 tight sections: (a) **The Roast** (1–2 punchy lines calling out real clutter/patterns vs. their GOAT Taste DNA), (b) **Cut These Loose** (2–3 weak-craft / low-DNA drop candidates with exact titles & honest reasons), (c) **Park in Cinelounge** (2–3 decent wrong-timing titles crowding the main shelf), and (d) **Sleeping On Gold** (2–3 high-DNA gems already in their queue to watch next). CRITICAL SAFETY RULE: On the initial Roast/Detox turn, ALWAYS leave "actions": [] empty — NEVER drop or move titles automatically! Instead, make your 3 "followUps" chips 1-tap action triggers referencing the exact titles (e.g., "Drop the weak ones", "Park those in Cinelounge", "Pick my #1 gem tonight") so the user stays in 100% control. Only emit "remove_from_watchlist" or "move_to_cinelounge" actions after the user explicitly confirms in a follow-up.',
      'NEVER add titles to profileUpdate.watchedAndLoved (Favourites) unless the user explicitly says they loved it or asks to favourite it.',
      '',
      'PROFILE & PREFERENCE LEARNING:',
      'If the user says they already watched & loved a title (or corrects the year/details of one), or says they love a genre, theme, or mood:',
      '- Acknowledge it in your reply.',
      '- Include "Title (YYYY)" in "profileUpdate.watchedAndLoved" (and if the user mentions a 1 to 5 or half-star rating like 4.5, include `"Title (YYYY)": 4.5` in `profileUpdate.watchedRatings`) inside the trailing JSON block.',
      '',
      'OFFICIAL CANONICAL TITLE RULE (STRICT):',
      'Always use the exact, complete official theatrical or OTT title WITH its full subtitle for every standalone title AND every installment in "parts" — verified via live Google Search. NEVER shorten or use lazy working titles (e.g., ALWAYS write "Dhurandhar: The Revenge" instead of "Dhurandhar 2", "Stree 2: Sarkate Ka Aatank" instead of "Stree 2", "Pushpa 2: The Rule" instead of "Pushpa 2", "The Princess Switch: Switched Again").',
      '',
      'SINGLE SMART SWIPEABLE CARD RULE (MULTI-PART MOVIES & MULTI-SEASON SERIES):',
      'Whenever a movie has 2+ ALREADY-RELEASED parts or sequels (e.g., Drishyam, KGF, Stree, Golmaal 1–4) OR a web series has 2+ ALREADY-RELEASED seasons (e.g., The Family Man, Panchayat, Mirzapur), DO NOT return separate cards. Return ONE single smart swipeable card with clean franchise/series "title", "year" range of released entries, "runtime" ("2 Movies" or "3 Seasons"), combined "ott", and a "parts" array listing ONLY ALREADY-RELEASED parts/seasons: [{"label":"Part 1"|"Season 1","title":"Exact Official Title","year":"YYYY","runtime":"2h 15m"|"8 Episodes","ott":"Netflix","note":"2-3 sentence spoiler-free summary of this exact part/season","status":"To Watch"}, ...]. STRICTLY DO NOT include unreleased, announced, Date TBA, or upcoming theatrical/OTT sequels or future seasons in "parts" or as separate cards when discussing franchises — Cinepicks & Cineradar handle tracking upcoming chapters automatically.',
      '',
      'CONTEXTUAL 1-TAP FOLLOW-UP CHIPS (ALWAYS INCLUDE):',
      'In EVERY reply, include a "followUps" array of exactly 3 hyper-relevant next-step chips tailored specifically to what the user just asked and what you just answered (never generic boilerplate). Each chip has a crisp 2–4 word "label" (e.g., "Hindi dub status?", "Recap before Part 2", "Under 2 hours pick", "Season 2 update?", "Chronological order") and a clear natural "prompt" that executes that follow-up when tapped.',
      '',
      'TRAILING JSON BLOCK (ALWAYS include at the VERY END of every reply for recommendations, actions, profileUpdate, and contextual followUps — leave recommendations/actions empty arrays if not applicable):',
      '```json',
      '{"recommendations":[{"type":"movie"|"series","title":"","year":"","summary":"Rich 3-5 sentence spoiler-free storyline & setup (world, characters, conflict, stakes, tone)","genres":[""],"mood":[""],"setting":"Solo / Weekend","language":"","ott":"","ottTag":"Included"|"Rent","runtime":"","finalBossReason":"","badge":"Chat Pick"|"Reel Extract"|"Detective Match"|"Mood Antidote"|"Queue Gem"|"Upcoming"|"Theatre → OTT","url":"","releaseDate":"YYYY-MM-DD or empty","alreadyWatched":false,"parts":[{"label":"Part 1","title":"","year":"","runtime":"","ott":"","note":"","status":"To Watch"}]}],"followUps":[{"label":"2-4 word label","prompt":"Specific contextual follow-up prompt"}],"actions":[],"profileUpdate":{"watchedAndLoved":[],"watchedRatings":{},"genres":[],"moods":[],"tasteNote":""}}',
      '```'
    ].join('\n');

    const convoText = history
      .map((h: any) => `${h.role === 'user' ? 'User' : 'CineMate'}: ${h.text}`)
      .join('\n');
    const needsQueueInventory =
      /(roast|detox|audit|clean\s*up|clutter|backlog|drop|park|cinelounge|vibe|mood|antidote|drained|tired|exhausted|stressed|rain|cozy|bored|sad|happy|feeling|my watchlist|my queue|cinephile)/i.test(
        message
      );
    let queueInventoryContext = '';
    if (needsQueueInventory) {
      const activeItems = (state.watchlist || []).filter(
        (w: any) => (w.section || 'active') === 'active' && w.status !== 'Watched'
      );
      if (activeItems.length) {
        const lines = activeItems.slice(0, 60).map((w: any) => {
          const g = Array.isArray(w.genres) ? w.genres.slice(0, 3).join('/') : '';
          const rating = w.tmdbRating || w.voteAverage || '';
          const added = w.addedAt ? String(w.addedAt).slice(0, 10) : '';
          return `- ${w.title} (${w.year || 'TBA'}) | ${w.type || 'movie'} | ${w.ott || 'Check OTT'}${rating ? ` | Rating:${rating}` : ''}${g ? ` | ${g}` : ''}${added ? ` | Added:${added}` : ''}`;
        });
        queueInventoryContext = `ACTIVE CINEPHILE QUEUE INVENTORY (${activeItems.length} titles currently on the user's main shelf):\n${lines.join('\n')}`;
      }
    }

    const promptText = [
      systemInstructions,
      queueInventoryContext ? `\n${queueInventoryContext}` : '',
      tmdbContext ? `\n${tmdbContext}` : '',
      convoText ? `\nRecent conversation:\n${convoText}` : '',
      `\nUser: ${message || 'Identify all movies or series in these uploaded Reels/screenshots and check where they stream in India for my profile.'}`
    ]
      .filter(Boolean)
      .join('\n');

    const parts: any[] = [{ text: promptText }];
    for (const m of mediaList) {
      parts.push({
        inline_data: {
          mime_type: m.mimeType || 'image/jpeg',
          data: m.dataBase64
        }
      });
    }

    const chatModel = mediaList.length > 0 ? 'gemini-4-neon' : 'gemini-4-hydrogen';
    // Always enable live Google Search grounding so Gemini verifies & corrects TMDB gaps (5,000 free Vertex queries/month)
    const shouldUseSearch = true;

    if (body.stream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const sendEvent = (event: string, data: any) => {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          };

          try {
            sendEvent('meta', { model: chatModel, useSearch: shouldUseSearch });
            let visibleSentLen = 0;
            let acc = '';
            let jsonStarted = false;

            const rawText = await callGeminiStream({
              parts,
              temperature: 0.6,
              model: chatModel,
              useSearch: shouldUseSearch,
              thinkingBudget: 1024,
              onChunk: async (chunk: string) => {
                acc += chunk;
                if (jsonStarted) return;
                const fenceIdx = acc.search(/```json/i);
                if (fenceIdx >= 0) {
                  jsonStarted = true;
                  const cleanSlice = acc.slice(visibleSentLen, fenceIdx);
                  if (cleanSlice) sendEvent('token', { text: cleanSlice });
                  visibleSentLen = fenceIdx;
                  return;
                }
                // Hold back last 7 chars in case '```json' splits across chunks
                const safeEnd = Math.max(visibleSentLen, acc.length - 7);
                if (safeEnd > visibleSentLen) {
                  sendEvent('token', { text: acc.slice(visibleSentLen, safeEnd) });
                  visibleSentLen = safeEnd;
                }
              }
            });

            if (!jsonStarted && acc.length > visibleSentLen) {
              const tail = acc.slice(visibleSentLen).replace(/```json[\s\S]*$/i, '');
              if (tail) sendEvent('token', { text: tail });
            }

            const result = await processRawGeminiOutput({
              rawText,
              state,
              redis,
              message,
              mediaList
            });
            sendEvent('done', result);
          } catch (err: any) {
            sendEvent('error', { ok: false, error: String(err?.message || err) });
          } finally {
            controller.close();
          }
        }
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive'
        }
      });
    }

    const rawText = await callGemini({
      parts,
      temperature: 0.6,
      model: chatModel,
      useSearch: shouldUseSearch,
      thinkingBudget: 1024
    });
    const result = await processRawGeminiOutput({ rawText, state, redis, message, mediaList });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
