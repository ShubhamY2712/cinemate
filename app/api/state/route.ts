import { NextRequest, NextResponse } from 'next/server';
import {
  getRedis,
  loadState,
  saveState,
  syncWatchlistAndHealPosters,
  fetchTmdbIndiaInfo,
  fetchTmdbPartDetails,
  isYouTubeVideoPlayable,
  callGemini
} from '@/lib/curator.js';
import { routeUpcomingChapter } from '@/lib/cineradar';
import { runDiscoveryTask, scanNextChaptersForWatched } from '@/lib/discoverTask';
import { APPROVED_CORE_GENRES, APPROVED_CORE_MOODS, normalizeGenresForDisplay, normalizeMoodsForDisplay } from '@/lib/formatChat';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action');
    const title = searchParams.get('title');
    if (action === 'details' && title) {
      const info = await fetchTmdbIndiaInfo(
        title,
        searchParams.get('year') || '',
        searchParams.get('type') || 'auto'
      );
      return NextResponse.json({ ok: true, details: info }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'partDetails') {
      const itemId = searchParams.get('itemId') || '';
      const partLabel = searchParams.get('partLabel') || '';
      const parentTitle = searchParams.get('parentTitle') || '';
      const parentYear = searchParams.get('parentYear') || '';
      const partTitle = searchParams.get('partTitle') || '';
      const partYear = searchParams.get('partYear') || '';
      const mediaType = searchParams.get('type') || 'movie';
      const seasonNumber = Number(searchParams.get('seasonNumber') || 0);

      const info = await fetchTmdbPartDetails({
        parentTitle,
        parentYear,
        partTitle,
        partYear,
        type: mediaType,
        seasonNumber
      });

      const isWeakOverview = (txt?: string) => {
        const clean = String(txt || '').trim();
        if (clean.length < 55) return true;
        const low = clean.toLowerCase();
        const ptLow = partTitle.trim().toLowerCase();
        if (ptLow && (low === ptLow || ptLow.includes(low))) return true;
        if (/^(?:premiered|streaming|officially announced|auto-queued|drops on|releasing)\b/i.test(clean) && clean.length < 180) {
          return true;
        }
        return false;
      };

      if (isWeakOverview(info?.overview)) {
        try {
          const redis = getRedis();
          const state = await loadState(redis);
          const wl = Array.isArray(state.watchlist) ? state.watchlist : [];
          const parentItem = wl.find(
            (w: any) =>
              (itemId && w.id === itemId) ||
              (parentTitle && String(w.title || '').trim().toLowerCase() === parentTitle.trim().toLowerCase())
          );
          const matchedPart = Array.isArray(parentItem?.parts)
            ? parentItem.parts.find(
                (pt: any) =>
                  (partLabel && String(pt?.label || '').trim().toLowerCase() === partLabel.trim().toLowerCase()) ||
                  (partTitle && String(pt?.title || '').trim().toLowerCase() === partTitle.trim().toLowerCase())
              )
            : null;

          const cachedRich = String(matchedPart?.overview || matchedPart?.note || '').trim();
          if (!isWeakOverview(cachedRich)) {
            info.overview = cachedRich;
          } else {
            const fullSubject =
              mediaType === 'series' && /^season\s+\d+/i.test(partTitle)
                ? `${parentTitle} — ${partTitle}`
                : partTitle || `${parentTitle}${seasonNumber ? ` Season ${seasonNumber}` : ''}`;
            const synPrompt = [
              `Use live Google Search to verify the exact storyline of "${fullSubject}" (${partYear || parentYear || 'recent/upcoming'} ${mediaType === 'series' ? 'web series season/installment' : 'movie'}).`,
              'Write a rich 3-5 sentence spoiler-free storyline and setup covering the world/setting, main characters, central conflict, stakes, and tone so the viewer clearly understands what this specific season or installment is about (do not cap at 2 lines).',
              'Do NOT include spoilers, markdown, headings, bullet points, or bare release-date filler. Return ONLY the clean synopsis paragraph.'
            ].join('\n');
            const rawSyn = await callGemini({
              parts: [{ text: synPrompt }],
              temperature: 0.3,
              jsonMode: false,
              model: 'gemini-4-hydrogen',
              useSearch: true,
              thinkingBudget: 512
            });
            const cleanedSyn = String(rawSyn || '')
              .replace(/^["'`]+|["'`]+$/g, '')
              .replace(/\s+/g, ' ')
              .trim();
            if (cleanedSyn.length >= 60) {
              info.overview = cleanedSyn;
              if (matchedPart) {
                matchedPart.overview = cleanedSyn;
                matchedPart.note = cleanedSyn;
                if (parentItem) parentItem.updatedAt = new Date().toISOString();
                await saveState(redis, state);
              }
            }
          }
        } catch {}
      }

      return NextResponse.json({ ok: true, details: info }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const redis = getRedis();
    const state = await loadState(redis);
    const { mutated } = await syncWatchlistAndHealPosters(state);
    let stateDirty = Boolean(mutated);
    if (!state.vaultCastBackfillV1) {
      const watchedItems = (state.watchlist || []).filter(
        (x: any) =>
          x.status === 'Watched' ||
          (Array.isArray(x.parts) && x.parts.some((p: any) => p?.status === 'Watched'))
      );
      const targets = watchedItems.filter(
        (x: any) => !Array.isArray(x.castProfiles) || x.castProfiles.length === 0 || !x.poster || !x.watchedAt
      );
      const batchSize = 12;
      for (let i = 0; i < targets.length; i += batchSize) {
        const batch = targets.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (item: any) => {
            try {
              if (!item.watchedAt) {
                item.watchedAt = String(item.updatedAt || item.addedAt || new Date().toISOString()).slice(0, 10);
              }
              if (!Array.isArray(item.castProfiles) || item.castProfiles.length === 0 || !item.poster) {
                const meta: any = await fetchTmdbIndiaInfo(item.title, item.year || '', item.type || 'auto');
                if (Array.isArray(meta?.castProfiles) && meta.castProfiles.length > 0) {
                  item.castProfiles = meta.castProfiles;
                }
                if ((!Array.isArray(item.cast) || item.cast.length === 0) && Array.isArray(meta?.cast) && meta.cast.length > 0) {
                  item.cast = meta.cast;
                }
                if (!item.poster && meta?.poster) item.poster = meta.poster;
                if (!item.backdrop && meta?.backdrop) item.backdrop = meta.backdrop;
                if (!item.trailerKey && meta?.trailerKey) item.trailerKey = meta.trailerKey;
              }
            } catch {}
          })
        );
      }
      state.vaultCastBackfillV1 = true;
      stateDirty = true;
    }
    if (!state.goatSeedV1) {
      const goatIds = new Set([
        'chat_rqeocfen',
        'chat_hmbg9mlc',
        'chat_e645xe4x',
        'loved_musafir-cafe',
        'chat_4bs1gimy'
      ]);
      for (const item of state.watchlist || []) {
        if (goatIds.has(String(item.id))) {
          item.isMasterpiece = true;
          if (String(item.id) === 'chat_rqeocfen' && Array.isArray(item.parts)) {
            item.parts = item.parts.map((p: any) => ({ ...p, isMasterpiece: true }));
          }
        }
      }
      state.goatSeedV1 = true;
      stateDirty = true;
    }
    if (!state.pickMoodCleanV1) {
      const fixMoodTag = (m: string) =>
        String(m || '').replace(/laugh-out-loudcomedy/gi, 'Laugh-Out-Loud Comedy').trim();
      if (state.profileMemory && Array.isArray(state.profileMemory.extraMoods)) {
        state.profileMemory.extraMoods = Array.from(
          new Set(
            state.profileMemory.extraMoods
              .map(fixMoodTag)
              .filter((m: string) => m && m.toLowerCase() !== 'laugh-out-loud comedy')
          )
        );
      }
      for (const coll of [state.watchlist || [], state.recommended || []]) {
        for (const item of coll) {
          if (Array.isArray(item.mood)) {
            item.mood = Array.from(new Set(item.mood.map(fixMoodTag).filter(Boolean)));
          } else if (typeof item.mood === 'string' && /laugh-out-loudcomedy/i.test(item.mood)) {
            item.mood = fixMoodTag(item.mood);
          }
        }
      }
      state.pickMoodCleanV1 = true;
      stateDirty = true;
    }
    if (!state.pickTagNormV1) {
      const fixTag = (t: string) =>
        String(t || '')
          .replace(/Comedy\s*&\s*Satire/gi, 'Comedy & Satire')
          .replace(/Cozy\s*\/\s*Comfort Watch/gi, 'Cozy / Comfort Watch')
          .replace(/Emotional\s*\/\s*Tearjerker/gi, 'Emotional / Tearjerker')
          .replace(/Fast-Paced\s*\/\s*Bingeable/gi, 'Fast-Paced / Bingeable')
          .trim();
      for (const coll of [state.watchlist || [], state.recommended || []]) {
        for (const item of coll) {
          if (Array.isArray(item.genres)) {
            item.genres = Array.from(new Set(item.genres.map(fixTag).filter(Boolean)));
          }
          if (Array.isArray(item.mood)) {
            item.mood = Array.from(new Set(item.mood.map(fixTag).filter(Boolean)));
          } else if (typeof item.mood === 'string' && item.mood) {
            item.mood = fixTag(item.mood);
          }
        }
      }
      state.pickTagNormV1 = true;
      stateDirty = true;
    }
    if (!state.tmdbRatingsBackfillV1) {
      const targets = (state.watchlist || []).filter(
        (x: any) =>
          x.section !== 'future' &&
          ((x.status || 'To Watch') === 'To Watch' || x.status === 'Half-Watched') &&
          (!x.voteAverage || parseFloat(String(x.voteAverage)) <= 0)
      );
      const BATCH = 10;
      for (let i = 0; i < targets.length; i += BATCH) {
        const chunk = targets.slice(i, i + BATCH);
        await Promise.all(
          chunk.map(async (item: any) => {
            try {
              const info = await fetchTmdbIndiaInfo(item.title, item.year || '', item.type || 'auto');
              if (info?.voteAverage && parseFloat(String(info.voteAverage)) > 0) {
                item.voteAverage = String(info.voteAverage);
                item.reviewSource = 'TMDB';
              }
              if ((!Array.isArray(item.cast) || !item.cast.length) && Array.isArray(info?.cast) && info.cast.length) {
                item.cast = info.cast;
              }
              if ((!Array.isArray(item.castProfiles) || !item.castProfiles.length) && Array.isArray(info?.castProfiles) && info.castProfiles.length) {
                item.castProfiles = info.castProfiles;
              }
            } catch {}
          })
        );
      }
      state.tmdbRatingsBackfillV1 = true;
      stateDirty = true;
    }
    if (!state.seriesRuntimeBackfillV1) {
      const seriesTargets = (state.watchlist || []).filter((x: any) => x.type === 'series');
      const BATCH = 8;
      for (let i = 0; i < seriesTargets.length; i += BATCH) {
        const chunk = seriesTargets.slice(i, i + BATCH);
        await Promise.all(
          chunk.map(async (item: any) => {
            try {
              const hasMultiParts = Array.isArray(item.parts) && item.parts.length >= 2;
              const info = await fetchTmdbIndiaInfo(item.title, item.year || '', 'series');
              if (!hasMultiParts && info?.runtime && /Season 1/i.test(info.runtime)) {
                item.runtime = info.runtime;
              }
              if (info?.trailerKey) {
                item.trailerKey = info.trailerKey;
              } else if (item.trailerKey && !(await isYouTubeVideoPlayable(item.trailerKey))) {
                item.trailerKey = '';
              }
            } catch {}
          })
        );
      }
      state.seriesRuntimeBackfillV1 = true;
      stateDirty = true;
    }
    if (!state.vaultCastBackfillV2) {
      const missingCastWatched = (state.watchlist || []).filter(
        (x: any) =>
          (x.status === 'Watched' || (Array.isArray(x.parts) && x.parts.some((p: any) => p?.status === 'Watched'))) &&
          (!Array.isArray(x.castProfiles) || x.castProfiles.length === 0 || !Array.isArray(x.cast) || x.cast.length === 0)
      );
      const BATCH = 8;
      for (let i = 0; i < missingCastWatched.length; i += BATCH) {
        const chunk = missingCastWatched.slice(i, i + BATCH);
        await Promise.all(
          chunk.map(async (item: any) => {
            try {
              let meta: any = await fetchTmdbIndiaInfo(item.title, item.year || '', item.type || 'auto');
              if ((!meta?.castProfiles || !meta.castProfiles.length) && /[a-z][A-Z]/.test(String(item.title || ''))) {
                const spaced = String(item.title).replace(/([a-z])([A-Z])/g, '$1 $2').trim();
                meta = await fetchTmdbIndiaInfo(spaced, item.year || '', item.type || 'auto');
              }
              if (Array.isArray(meta?.castProfiles) && meta.castProfiles.length) {
                item.castProfiles = meta.castProfiles;
              }
              if (Array.isArray(meta?.cast) && meta.cast.length) {
                item.cast = meta.cast;
              }
              if ((!item.voteAverage || parseFloat(String(item.voteAverage)) <= 0) && meta?.voteAverage) {
                item.voteAverage = String(meta.voteAverage);
              }
              if (!item.poster && meta?.poster) item.poster = meta.poster;
              if (!item.backdrop && meta?.backdrop) item.backdrop = meta.backdrop;
            } catch {}
          })
        );
      }
      state.vaultCastBackfillV2 = true;
      stateDirty = true;
    }
    if (!state.genreAuditCleanupV1) {
      const GENRE_FIXES: Record<string, string[]> = {
        "a dog's perfect christmas": ['Drama', 'Family'],
        'klaus': ['Anime & Animation', 'Comedy & Satire', 'Drama', 'Family'],
        'the holdovers': ['Drama', 'Comedy & Satire'],
        'the christmas switch': ['Comedy & Satire', 'Romance', 'Drama'],
        'oh. what. fun.': ['Comedy & Satire', 'Romance', 'Drama'],
        'christmas under the northern lights': ['Comedy & Satire', 'Romance', 'Drama'],
        'last christmas': ['Comedy & Satire', 'Romance', 'Drama'],
        'let it snow': ['Comedy & Satire', 'Romance', 'Drama'],
        'home for christmas': ['Comedy & Satire', 'Romance', 'Drama'],
        'o saathi re': ['Comedy & Satire', 'Romance', 'Drama'],
        'the chronicles of narnia: the lion, the witch and the wardrobe': [
          'Fantasy & Mythology',
          'Family',
          'Action & Adventure',
          'Book Adaptation'
        ],
        'red one': ['Action & Adventure', 'Comedy & Satire', 'Fantasy & Mythology', 'Family'],
        'the man with the bag': ['Action & Adventure', 'Comedy & Satire', 'Family'],
        'diary of a wimpy kid christmas: the getaway': ['Anime & Animation', 'Comedy & Satire', 'Family'],
        'that christmas': ['Anime & Animation', 'Comedy & Satire', 'Fantasy & Mythology', 'Family'],
        'the grinch': ['Anime & Animation', 'Comedy & Satire', 'Fantasy & Mythology', 'Family'],
        'elf': ['Comedy & Satire', 'Fantasy & Mythology', 'Family'],
        'christmas with the kranks': ['Comedy & Satire', 'Family'],
        'candy cane lane': ['Comedy & Satire', 'Fantasy & Mythology', 'Family'],
        'the christmas chronicles': ['Fantasy & Mythology', 'Family', 'Comedy & Satire'],
        'man vs baby': ['Comedy & Satire', 'Family'],
        'the princess switch': ['Comedy & Satire', 'Romance', 'Family'],
        '1971': ['Indian Army & Historical War', 'Historical & Period', 'Thriller & Mystery', 'Drama'],
        'the test case': ['Indian Army & Historical War', 'Action & Adventure', 'Drama'],
        'mission majnu': ['Action & Adventure', 'Thriller & Mystery', 'Indian Army & Historical War', 'Drama'],
        "harry potter and the philosopher's stone (hbo series)": ['Fantasy & Mythology', 'Family', 'Book Adaptation'],
        'the polar express': ['Anime & Animation', 'Fantasy & Mythology', 'Family', 'Book Adaptation'],
        'a boy called christmas': ['Fantasy & Mythology', 'Family', 'Book Adaptation'],
        'the night manager': ['Thriller & Mystery', 'Crime & Detective', 'Action & Adventure', 'Drama', 'Book Adaptation'],
        'slow horses': ['Thriller & Mystery', 'Comedy Thriller', 'Crime & Detective', 'Book Adaptation']
      };
      for (const item of state.watchlist || []) {
        if (Array.isArray(item.genres)) {
          item.genres = item.genres.map((g: any) =>
            String(g || '').trim() === 'Thriller& Mystery' ? 'Thriller & Mystery' : String(g || '').trim()
          );
        }
        const key = String(item.title || '').trim().toLowerCase();
        if (GENRE_FIXES[key]) {
          item.genres = [...GENRE_FIXES[key]];
        }
      }
      state.genreAuditCleanupV1 = true;
      stateDirty = true;
    }
    if (!state.seriesAndTagCleanupV1) {
      const PART_RUNTIME_FIXES: Record<string, Record<string, string>> = {
        'home for christmas': { S1: '6 Eps · ~30m/ep', S2: '6 Eps · ~30m/ep', S3: '8 Eps · ~30m/ep' },
        'slow horses': {
          S1: '6 Eps · ~45m/ep',
          S2: '6 Eps · ~45m/ep',
          S3: '6 Eps · ~45m/ep',
          S4: '6 Eps · ~45m/ep',
          S5: '6 Eps · ~45m/ep',
          S6: '6 Eps · ~45m/ep'
        },
        panchayat: {
          S1: '8 Eps · ~35m/ep',
          S2: '8 Eps · ~35m/ep',
          S3: '8 Eps · ~35m/ep',
          S4: '8 Eps · ~35m/ep',
          S5: '8 Eps · ~35m/ep'
        },
        'young sheldon': {
          S1: '22 Eps · ~20m/ep',
          S2: '22 Eps · ~20m/ep',
          S3: '21 Eps · ~20m/ep',
          S4: '18 Eps · ~20m/ep',
          S5: '22 Eps · ~20m/ep',
          S6: '22 Eps · ~20m/ep',
          S7: '14 Eps · ~20m/ep'
        },
        'the rookie': {
          S1: '20 Eps · ~43m/ep',
          S2: '20 Eps · ~43m/ep',
          S3: '14 Eps · ~43m/ep',
          S4: '22 Eps · ~43m/ep',
          S5: '22 Eps · ~43m/ep',
          S6: '10 Eps · ~43m/ep',
          S7: '18 Eps · ~43m/ep',
          S8: '18 Eps · ~43m/ep',
          S9: '1 Ep · ~43m/ep'
        },
        'the family man': {
          S1: '10 Eps · ~45m/ep',
          S2: '9 Eps · ~45m/ep',
          S3: '7 Eps · ~45m/ep'
        },
        scam: {
          'Scam 1992': '10 Eps · ~52m/ep',
          'Scam 2003': '10 Eps · ~50m/ep',
          'Scam 2010': '8 Eps · ~50m/ep'
        },
        'gram chikitsalay': { S1: '5 Eps · ~35m/ep', S2: '5 Eps · ~35m/ep' },
        'special ops': {
          'Season 1': '8 Eps · ~48m/ep',
          'Spin-Off': '4 Eps · ~45m/ep',
          'Season 2': '8 Eps · ~45m/ep'
        },
        'state of siege': { 'Part 1 (Series)': '8 Eps · ~35m/ep' },
        'avrodh: the siege within': { S1: '9 Eps · ~35m/ep', S2: '9 Eps · ~35m/ep' },
        'code m': { S1: '8 Eps · ~30m/ep', S2: '8 Eps · ~30m/ep' },
        'matka king': { S1: '8 Eps · ~52m/ep', S2: '8 Eps · ~52m/ep' }
      };

      for (const item of state.watchlist || []) {
        const rawTitle = String(item.title || '').trim();
        if (rawTitle === 'TheFreelancer') {
          item.title = 'The Freelancer';
        }
        if (Array.isArray(item.mood)) {
          item.mood = item.mood.map((m: any) => {
            const s = String(m || '').trim();
            if (s === 'Light &Feel-Good') return 'Light & Feel-Good';
            if (s === 'Dark &Gritty') return 'Dark & Gritty';
            return s;
          });
        }

        const key = String(item.title || '').trim().toLowerCase();
        if (key === 'little house on the prairie') {
          item.runtime = 'Season 1 · 8 Eps · ~50m/ep';
        } else if (key === 'avrodh: the siege within' && item.runtime === '2Seasons') {
          item.runtime = '2 Seasons';
        }
        if (PART_RUNTIME_FIXES[key] && Array.isArray(item.parts)) {
          const map = PART_RUNTIME_FIXES[key];
          item.parts = item.parts.map((pt: any) => {
            const lbl = String(pt?.label || pt?.title || '').trim();
            return map[lbl] ? { ...pt, runtime: map[lbl] } : pt;
          });
        }
      }
      state.seriesAndTagCleanupV1 = true;
      stateDirty = true;
    }
    if (stateDirty) await saveState(redis, state);

    // Auto-resume a missed Friday 9:00 PM IST Cinepicks + New Chapters run (only inside Friday 9 PM–midnight IST window)
    if (state.pendingDiscoveryRetry) {
      const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000);
      const isFridayNightIst = nowIst.getUTCDay() === 5 && nowIst.getUTCHours() >= 21;
      const lastTry = state.pendingDiscoveryLastAttemptAt ? new Date(state.pendingDiscoveryLastAttemptAt).getTime() : 0;
      if (isFridayNightIst && (!lastTry || Date.now() - lastTry >= 15 * 60 * 1000)) {
        try {
          await runDiscoveryTask(redis);
          const refreshed = await loadState(redis);
          Object.assign(state, refreshed);
        } catch {}
      }
    }

    const expectedPin = String(process.env.EDIT_PIN || '1234');
    const providedPin = String(req.headers.get('x-cinemate-pin') || '');
    const isUnlocked = Boolean(providedPin && providedPin === expectedPin);

    return NextResponse.json(
      {
        ok: true,
        backend: 'nextjs-vercel-upstash',
        initialized: state.initialized,
        watchlist: state.watchlist,
        recommended: state.recommended,
        dismissed: state.dismissed,
        cineradar: state.cineradar || [],
        chatHistory: isUnlocked ? state.chatHistory : [],
        chatLocked: !isUnlocked,
        profileMemory: state.profileMemory,
        lastDiscoveryAt: state.lastDiscoveryAt
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

function promoteAndNormalizeTasteTags(state: any, rawGenres: unknown, rawMood: unknown) {
  const pm: any = state.profileMemory || {};
  const existingExtraGenres: string[] = Array.isArray(pm.extraGenres) ? [...pm.extraGenres] : [];
  const existingExtraMoods: string[] = Array.isArray(pm.extraMoods) ? [...pm.extraMoods] : [];

  const cleanedGenres = normalizeGenresForDisplay(rawGenres, existingExtraGenres, true);
  const cleanedMoods = normalizeMoodsForDisplay(rawMood, existingExtraMoods, true);

  const knownGenreKeys = new Set([...APPROVED_CORE_GENRES, ...existingExtraGenres].map((g) => g.toLowerCase()));
  const knownMoodKeys = new Set([...APPROVED_CORE_MOODS, ...existingExtraMoods].map((m) => m.toLowerCase()));

  cleanedGenres.forEach((g) => {
    if (!knownGenreKeys.has(g.toLowerCase())) {
      knownGenreKeys.add(g.toLowerCase());
      existingExtraGenres.push(g);
    }
  });
  cleanedMoods.forEach((m) => {
    if (!knownMoodKeys.has(m.toLowerCase())) {
      knownMoodKeys.add(m.toLowerCase());
      existingExtraMoods.push(m);
    }
  });

  state.profileMemory = {
    watchedAndLoved: Array.isArray(pm.watchedAndLoved) ? pm.watchedAndLoved : [],
    watchedRatings: pm.watchedRatings || {},
    extraGenres: existingExtraGenres,
    extraMoods: existingExtraMoods,
    tasteNotes: pm.tasteNotes || ''
  };

  return { cleanedGenres, cleanedMoods };
}

function formatSeasonRange(nums: number[]): string {
  const sorted = Array.from(new Set(nums.filter((n) => Number.isFinite(n) && n >= 1))).sort((a, b) => a - b);
  if (!sorted.length) return '';
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `S${start}` : `S${start}–S${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `S${start}` : `S${start}–S${prev}`);
  return ranges.join(', ');
}

function getFranchiseBaseTitle(rawTitle: string): string {
  let s = String(rawTitle || '').trim();
  s = s.replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '').trim();
  s = s.replace(/\s*[:–—-]\s+.*$/, '').trim();
  s = s.replace(/\s+(?:part|chapter|vol\.?|volume|episode)\s*(?:\d+|[ivx]+)$/i, '').trim();
  s = s.replace(/\s+(?:\d+|[ivx]{1,4})$/i, '').trim();
  return s;
}

function hasSequelOrPartIndicator(rawTitle: string, parts?: any[]): boolean {
  if (Array.isArray(parts) && parts.length >= 2) return true;
  const s = String(rawTitle || '')
    .replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '')
    .trim();
  return (
    /\s*[:–—-]\s+\S/.test(s) ||
    /\s+(?:part|chapter|vol\.?|volume|episode)\s*(?:\d+|[ivx]+)$/i.test(s) ||
    /\s+(?:[2-9]|1\d|ii|iii|iv|v)$/i.test(s)
  );
}

function normalizePartTitleKey(rawTitle: string): string {
  return String(rawTitle || '')
    .replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
}

function findMatchingFranchiseMovie(watchlist: any[], incoming: any): any | null {
  if (String(incoming?.type || 'movie').toLowerCase() === 'series') return null;
  const incTitle = String(incoming?.title || '').trim();
  const incBase = getFranchiseBaseTitle(incTitle);
  const incBaseLow = incBase.toLowerCase();
  const incKey = normalizePartTitleKey(incTitle);
  if (!incBaseLow || incBaseLow.length < 4) return null;

  for (const w of watchlist) {
    if (String(w?.type || 'movie').toLowerCase() === 'series') continue;
    const wTitle = String(w?.title || '').trim();
    const wBase = getFranchiseBaseTitle(wTitle);
    const wBaseLow = wBase.toLowerCase();
    const wKey = normalizePartTitleKey(wTitle);

    // Exact title match is handled separately; also check if incoming matches one of w's parts
    if (Array.isArray(w.parts) && w.parts.some((pt: any) => normalizePartTitleKey(pt?.title) === incKey)) {
      return w;
    }
    if (wBaseLow === incBaseLow && wKey !== incKey) {
      if (hasSequelOrPartIndicator(incTitle, incoming?.parts) || hasSequelOrPartIndicator(wTitle, w.parts)) {
        return w;
      }
    }
  }
  return null;
}

function mergeFranchiseMovieIntoExisting(existing: any, incoming: any, nowIso: string): any {
  const baseTitle = getFranchiseBaseTitle(existing.title || incoming.title) || existing.title || incoming.title;
  const toPart = (item: any, idx: number) => ({
    label: `Part ${idx + 1}`,
    title: String(item.title || '').trim(),
    year: String(item.year || '').trim(),
    runtime: String(item.runtime || '').trim(),
    ott: String(item.ott || '').trim(),
    note: String(item.hook || item.summary || '').trim(),
    status: String(item.status || 'To Watch'),
    ...(item.rating !== undefined && item.rating !== null && Number(item.rating) > 0
      ? { rating: Number(item.rating) }
      : {})
  });

  const existingParts: any[] =
    Array.isArray(existing.parts) && existing.parts.length >= 2
      ? existing.parts.map((pt: any) => ({ ...pt }))
      : [toPart(existing, 0)];

  const incomingParts: any[] =
    Array.isArray(incoming.parts) && incoming.parts.length >= 2
      ? incoming.parts.map((pt: any) => ({ ...pt }))
      : [toPart(incoming, existingParts.length)];

  const mergedParts = [...existingParts];
  for (const incPt of incomingParts) {
    const key = normalizePartTitleKey(incPt.title);
    const matchIdx = mergedParts.findIndex((p) => normalizePartTitleKey(p.title) === key);
    if (matchIdx >= 0) {
      mergedParts[matchIdx] = {
        ...mergedParts[matchIdx],
        ...incPt,
        year: incPt.year || mergedParts[matchIdx].year || '',
        runtime: incPt.runtime || mergedParts[matchIdx].runtime || '',
        ott:
          incPt.ott && !/^check ott$/i.test(incPt.ott)
            ? incPt.ott
            : mergedParts[matchIdx].ott || incPt.ott || '',
        note: incPt.note || mergedParts[matchIdx].note || '',
        status: incPt.status || mergedParts[matchIdx].status || 'To Watch',
        ...(incPt.rating !== undefined
          ? { rating: incPt.rating }
          : mergedParts[matchIdx].rating !== undefined
          ? { rating: mergedParts[matchIdx].rating }
          : {})
      };
    } else {
      mergedParts.push(incPt);
    }
  }

  // Sort chronologically by 4-digit year when available, then relabel Part 1, Part 2...
  mergedParts.sort((a, b) => {
    const ya = Number(String(a.year || '').match(/\d{4}/)?.[0] || 9999);
    const yb = Number(String(b.year || '').match(/\d{4}/)?.[0] || 9999);
    return ya - yb;
  });
  mergedParts.forEach((p, idx) => {
    p.label = `Part ${idx + 1}`;
  });

  const years = mergedParts
    .map((p) => String(p.year || '').match(/\d{4}/)?.[0])
    .filter(Boolean)
    .sort() as string[];
  const yearRange =
    years.length >= 2 && years[0] !== years[years.length - 1]
      ? `${years[0]}–${years[years.length - 1]}`
      : years[0] || existing.year || incoming.year || '';

  const ottList: string[] = [];
  for (const p of mergedParts) {
    const segs = String(p.ott || '')
      .split(/\s*\/\s*/)
      .map((s) => s.trim())
      .filter((s) => s && !/^check ott$/i.test(s));
    for (const s of segs) {
      if (!ottList.includes(s)) ottList.push(s);
    }
  }
  const combinedOtt = ottList.length ? ottList.join(' / ') : existing.ott || incoming.ott || 'Check OTT';

  const watchedCount = mergedParts.filter((p) => p.status === 'Watched').length;
  const nextStatus =
    watchedCount === mergedParts.length
      ? 'Watched'
      : watchedCount > 0
      ? 'Half-Watched'
      : 'To Watch';
  const unwatchedLabels = mergedParts.filter((p) => p.status !== 'Watched').map((p) => p.label);
  const progressNote =
    nextStatus === 'Half-Watched' && unwatchedLabels.length ? `Up Next: ${unwatchedLabels.join(', ')}` : '';

  const ratings = mergedParts
    .map((p) => Number(p.rating))
    .filter((r) => Number.isFinite(r) && r > 0);
  const avgRating = ratings.length
    ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 2) / 2
    : existing.rating || incoming.rating;

  existing.title = baseTitle;
  existing.year = yearRange;
  existing.runtime = `${mergedParts.length} Movies`;
  existing.ott = combinedOtt;
  existing.status = nextStatus;
  existing.progressNote = progressNote;
  existing.parts = mergedParts;
  if (avgRating) existing.rating = avgRating;
  if (!existing.poster && incoming.poster) existing.poster = incoming.poster;
  if (!existing.backdrop && incoming.backdrop) existing.backdrop = incoming.backdrop;
  if (!existing.trailerKey && incoming.trailerKey) existing.trailerKey = incoming.trailerKey;
  if (!existing.url && incoming.url) existing.url = incoming.url;
  if (nextStatus === 'Watched' && !existing.watchedAt) {
    existing.watchedAt = incoming.watchedAt || nowIso.slice(0, 10);
  }
  existing.updatedAt = nowIso;
  return existing;
}

function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim().slice(0, 64);
  return (req.headers.get('x-real-ip') || 'unknown').trim().slice(0, 64);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const redis = getRedis();
    const expectedPin = String(process.env.EDIT_PIN || '1234');
    const ip = getClientIp(req);
    const rlKey = `cinemate:pin_rl:${ip}`;

    // Rate limit: max 2 failed PIN attempts per hour per IP
    const currentFails = Number((await redis.get(rlKey)) || 0);
    if (currentFails >= 2) {
      return NextResponse.json(
        { ok: false, error: 'Too many wrong PIN attempts. Locked for 1 hour.' },
        { status: 429 }
      );
    }

    if (String(body.pin || '') !== expectedPin) {
      const nextFails = await redis.incr(rlKey);
      if (nextFails === 1) {
        await redis.expire(rlKey, 3600);
      }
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

    // Valid PIN resets rate-limit counter for this IP
    if (currentFails > 0) {
      await redis.del(rlKey).catch(() => {});
    }

    if (body.action === 'verifyPin') {
      return NextResponse.json({ ok: true });
    }
    const state = await loadState(redis);
    const action = body.action;

    if (action === 'seedBatch') {
      const existing = new Set(state.watchlist.map((x: any) => String(x.id)));
      let added = 0;
      for (const item of body.items || []) {
        if (!existing.has(String(item.id))) {
          state.watchlist.push(item);
          existing.add(String(item.id));
          added++;
        }
      }
      if (Array.isArray(body.recommended) && !state.initialized) {
        state.recommended = body.recommended;
      }
      await saveState(redis, state);
      return NextResponse.json({ ok: true, added });
    }

    if (action === 'backfillVaultCast') {
      const watchedItems = (state.watchlist || []).filter(
        (x: any) =>
          x.status === 'Watched' ||
          (Array.isArray(x.parts) && x.parts.some((p: any) => p?.status === 'Watched'))
      );
      const targets = watchedItems.filter(
        (x: any) => !Array.isArray(x.castProfiles) || x.castProfiles.length === 0 || !x.poster || !x.watchedAt
      );
      const limit = Math.min(targets.length, Number(body.limit) || 40);
      const slice = targets.slice(0, limit);
      let updated = 0;
      const batchSize = 8;
      for (let i = 0; i < slice.length; i += batchSize) {
        const batch = slice.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (item: any) => {
            try {
              if (!item.watchedAt) {
                item.watchedAt = String(item.updatedAt || item.addedAt || new Date().toISOString()).slice(0, 10);
                updated += 1;
              }
              if (!Array.isArray(item.castProfiles) || item.castProfiles.length === 0 || !item.poster) {
                const meta: any = await fetchTmdbIndiaInfo(item.title, item.year || '', item.type || 'auto');
                if (Array.isArray(meta?.castProfiles) && meta.castProfiles.length > 0) {
                  item.castProfiles = meta.castProfiles;
                  updated += 1;
                }
                if ((!Array.isArray(item.cast) || item.cast.length === 0) && Array.isArray(meta?.cast) && meta.cast.length > 0) {
                  item.cast = meta.cast;
                }
                if (!item.poster && meta?.poster) item.poster = meta.poster;
                if (!item.backdrop && meta?.backdrop) item.backdrop = meta.backdrop;
                if (!item.trailerKey && meta?.trailerKey) item.trailerKey = meta.trailerKey;
              }
            } catch {}
          })
        );
      }
      await saveState(redis, state);
      const remaining = watchedItems.filter(
        (x: any) => !Array.isArray(x.castProfiles) || x.castProfiles.length === 0
      ).length;
      return NextResponse.json({ ok: true, processed: slice.length, updated, remaining });
    }

    if (action === 'updateStatus') {
      const item = state.watchlist.find((x: any) => String(x.id) === String(body.id));
      if (!item) return NextResponse.json({ ok: false, error: 'Title not found in Watchlist' }, { status: 404 });
      if (body.status !== undefined) item.status = body.status;
      if (body.section === 'active' || body.section === 'future') item.section = body.section;
      if (body.progressNote !== undefined) item.progressNote = body.progressNote;
      if (body.dropReason !== undefined) item.dropReason = body.dropReason;
      if (body.parts !== undefined) item.parts = body.parts;
      if (body.addedAt !== undefined) item.addedAt = body.addedAt;
      if (body.rating !== undefined) {
        item.rating = body.rating;
        const pm: any = state.profileMemory || {};
        state.profileMemory = {
          watchedAndLoved: Array.isArray(pm.watchedAndLoved) ? pm.watchedAndLoved : [],
          watchedRatings: { ...(pm.watchedRatings || {}), [item.title]: Number(body.rating) },
          extraGenres: Array.isArray(pm.extraGenres) ? pm.extraGenres : [],
          extraMoods: Array.isArray(pm.extraMoods) ? pm.extraMoods : [],
          tasteNotes: pm.tasteNotes || ''
        };
      }
      if (body.userReview !== undefined) item.userReview = body.userReview;
      if (body.watchedAt !== undefined) item.watchedAt = body.watchedAt;
      if (body.watchedVia === 'theatre' || body.watchedVia === 'ott') item.watchedVia = body.watchedVia;
      if (body.isMasterpiece !== undefined) item.isMasterpiece = Boolean(body.isMasterpiece);
      const becameWatched =
        item.status === 'Watched' ||
        (Array.isArray(item.parts) && item.parts.some((p: any) => p?.status === 'Watched'));
      if (becameWatched && (!Array.isArray(item.castProfiles) || item.castProfiles.length === 0)) {
        try {
          const meta: any = await fetchTmdbIndiaInfo(item.title, item.year || '', item.type || 'auto');
          if (Array.isArray(meta?.castProfiles) && meta.castProfiles.length > 0) {
            item.castProfiles = meta.castProfiles;
          }
          if ((!Array.isArray(item.cast) || item.cast.length === 0) && Array.isArray(meta?.cast) && meta.cast.length > 0) {
            item.cast = meta.cast;
          }
          if (!item.poster && meta?.poster) item.poster = meta.poster;
          if (!item.trailerKey && meta?.trailerKey) item.trailerKey = meta.trailerKey;
        } catch {}
      }
      item.updatedAt = new Date().toISOString();
      await saveState(redis, state);
      return NextResponse.json({ ok: true, watchlist: state.watchlist });
    }

    if (action === 'approve') {
      const idx = state.recommended.findIndex((x: any) => String(x.id) === String(body.id));
      let rec: any = null;
      if (idx >= 0) {
        rec = state.recommended.splice(idx, 1)[0];
      } else if (body.item) {
        rec = body.item;
      }
      if (!rec) return NextResponse.json({ ok: false, error: 'Recommended item not found' }, { status: 404 });

      // Strictly on approval: standardize and promote any genuinely new Genre or Mood into Taste Profile
      const { cleanedGenres, cleanedMoods } = promoteAndNormalizeTasteTags(state, rec.genres, rec.mood);

      const singlePartLabel = String(body.partLabel || '').trim();
      const singlePartTitle = String(body.partTitle || '').trim();
      const parentRec = body.parentItem && typeof body.parentItem === 'object' ? body.parentItem : null;
      const isSinglePartAdd = Boolean((singlePartLabel || singlePartTitle) && parentRec);

      if (isSinglePartAdd) {
        const parentTitleClean = String(parentRec.title || rec.title || '').trim();
        const nowIsoSingle = new Date().toISOString();
        const targetSection = body.section === 'future' ? 'future' : 'active';
        const newPartObj = {
          label: singlePartLabel || 'Part',
          title: singlePartTitle || String(rec.title || '').trim(),
          year: String(rec.year || ''),
          runtime: String(rec.runtime || ''),
          ott: String(rec.ott || parentRec.ott || ''),
          poster: String(rec.poster || ''),
          backdrop: String(rec.backdrop || ''),
          note: String(rec.summary || rec.hook || ''),
          status: 'To Watch'
        };
        const normP = parentTitleClean.replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '').trim().toLowerCase();
        const existingParent = state.watchlist.find(
          (x: any) =>
            String(x.id) === String(parentRec.id) ||
            String(x.title || '').replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '').trim().toLowerCase() === normP
        );
        if (existingParent) {
          const prevParts: any[] = Array.isArray(existingParent.parts) ? [...existingParent.parts] : [];
          const matchIdx = prevParts.findIndex(
            (pt: any) =>
              (newPartObj.title && String(pt?.title || '').trim().toLowerCase() === newPartObj.title.toLowerCase()) ||
              (newPartObj.label && String(pt?.label || '').trim().toLowerCase() === newPartObj.label.toLowerCase())
          );
          if (matchIdx >= 0) {
            prevParts[matchIdx] = { ...prevParts[matchIdx], ...newPartObj, status: 'To Watch' };
          } else {
            prevParts.push(newPartObj);
          }
          existingParent.parts = prevParts;
          const wParts = prevParts.filter((p: any) => String(p?.status || '').toLowerCase() === 'watched');
          const uParts = prevParts.filter((p: any) => String(p?.status || '').toLowerCase() !== 'watched');
          existingParent.section = targetSection;
          existingParent.status = wParts.length > 0 && uParts.length > 0 ? 'Half-Watched' : 'To Watch';
          existingParent.progressNote =
            wParts.length > 0 && uParts.length > 0
              ? `Watched ${wParts.map((p: any) => p.label).join(', ')} • Up Next: ${uParts.map((p: any) => p.label).join(', ')}`
              : '';
          existingParent.updatedAt = nowIsoSingle;
        } else {
          state.watchlist.push({
            id: parentRec.id || rec.id,
            type: parentRec.type || rec.type || 'movie',
            section: targetSection,
            title: parentTitleClean,
            year: parentRec.year || rec.year || '',
            ott: parentRec.ott || rec.ott || '',
            ottTag: parentRec.ottTag || rec.ottTag || 'Included',
            runtime: parentRec.runtime || rec.runtime || '',
            genres: cleanedGenres,
            language: parentRec.language || rec.language || 'English',
            mood: cleanedMoods,
            hook: parentRec.summary || parentRec.hook || rec.summary || '',
            poster: parentRec.poster || rec.poster || '',
            backdrop: parentRec.backdrop || rec.backdrop || '',
            trailerKey: parentRec.trailerKey || rec.trailerKey || '',
            url: parentRec.url || rec.url || '',
            status: 'To Watch',
            progressNote: '',
            dropReason: '',
            parts: [newPartObj],
            releaseDate: rec.releaseDate || parentRec.releaseDate || '',
            theatricalDate: rec.theatricalDate || parentRec.theatricalDate || '',
            expectedLabel: rec.expectedLabel || parentRec.expectedLabel || '',
            addedAt: nowIsoSingle
          });
        }
        await saveState(redis, state);
        return NextResponse.json({
          ok: true,
          watchlist: state.watchlist,
          recommended: state.recommended,
          profileMemory: state.profileMemory
        });
      }

      const totalSeasons = Number(body.totalSeasons || 0);
      const selectedSeasons: number[] = Array.isArray(body.selectedSeasons)
        ? body.selectedSeasons.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n >= 1)
        : [];
      const isPartialAdd = totalSeasons >= 2 && selectedSeasons.length > 0 && selectedSeasons.length < totalSeasons;
      const selectedSet = new Set(selectedSeasons);
      const addProgressNote = isPartialAdd ? `Up Next: ${formatSeasonRange(selectedSeasons)}` : '';
      const addParts =
        totalSeasons >= 2
          ? Array.from({ length: totalSeasons }, (_, i) => {
              const s = i + 1;
              return {
                label: `S${s}`,
                title: `Season ${s}`,
                status: isPartialAdd ? (selectedSet.has(s) ? 'To Watch' : 'Watched') : 'To Watch'
              };
            })
          : Array.isArray(rec.parts) && rec.parts.length >= 2
          ? rec.parts.map((pt: any, idx: number) => ({
              label: String(pt?.label || `Part ${idx + 1}`),
              title: String(pt?.title || `${rec.title} ${idx + 1}`),
              year: String(pt?.year || ''),
              runtime: String(pt?.runtime || ''),
              ott: String(pt?.ott || ''),
              note: String(pt?.note || ''),
              status: String(pt?.status || 'To Watch')
            }))
          : [];

      const existingWl = state.watchlist.find(
        (x: any) =>
          String(x.id) === String(rec.id) ||
          String(x.title || '').toLowerCase() === String(rec.title || '').toLowerCase()
      );
      const franchiseMatch = !existingWl ? findMatchingFranchiseMovie(state.watchlist, rec) : null;
      const nowIso = new Date().toISOString();
      if (franchiseMatch) {
        mergeFranchiseMovieIntoExisting(
          franchiseMatch,
          {
            ...rec,
            status: 'To Watch',
            parts: addParts
          },
          nowIso
        );
      } else if (!existingWl) {
        state.watchlist.push({
          id: rec.id,
          type: rec.type || 'movie',
          section: body.section === 'future' ? 'future' : 'active',
          title: rec.title,
          year: rec.year || '',
          ott: rec.ott || '',
          ottTag: rec.ottTag || 'Included',
          runtime: rec.runtime || '',
          genres: cleanedGenres,
          language: rec.language || 'English',
          mood: cleanedMoods,
          hook: rec.summary || rec.hook || '',
          poster: rec.poster || '',
          backdrop: rec.backdrop || '',
          trailerKey: rec.trailerKey || '',
          url: rec.url || '',
          status: 'To Watch',
          progressNote: addProgressNote,
          dropReason: '',
          parts: addParts,
          releaseDate: rec.releaseDate || '',
          theatricalDate: rec.theatricalDate || '',
          expectedLabel: rec.expectedLabel || '',
          addedAt: nowIso
        });
      } else if (isPartialAdd) {
        existingWl.section = body.section === 'future' ? 'future' : 'active';
        existingWl.status = existingWl.status === 'Watched' ? 'Half-Watched' : existingWl.status || 'To Watch';
        existingWl.progressNote = addProgressNote;
        existingWl.parts = addParts;
        existingWl.updatedAt = nowIso;
      } else if (addParts.length >= 2 && (!Array.isArray(existingWl.parts) || existingWl.parts.length < 2)) {
        existingWl.parts = addParts;
        existingWl.updatedAt = nowIso;
      }
      await saveState(redis, state);
      return NextResponse.json({
        ok: true,
        watchlist: state.watchlist,
        recommended: state.recommended,
        profileMemory: state.profileMemory
      });
    }

    if (action === 'removeFromWatchlist') {
      const idx = state.watchlist.findIndex((x: any) => String(x.id) === String(body.id));
      if (idx >= 0) {
        const target = state.watchlist[idx];
        const rmLabel = String(body.partLabel || '').trim().toLowerCase();
        const rmTitle = String(body.partTitle || '').trim().toLowerCase();
        if ((rmLabel || rmTitle) && Array.isArray(target?.parts) && target.parts.length > 0) {
          const remaining = target.parts.filter((pt: any) => {
            const ptLbl = String(pt?.label || '').trim().toLowerCase();
            const ptTit = String(pt?.title || '').trim().toLowerCase();
            const isMatch = (rmTitle && ptTit === rmTitle) || (rmLabel && ptLbl === rmLabel);
            if (isMatch && String(pt?.status || '').toLowerCase() !== 'watched') return false;
            return true;
          });
          if (remaining.length === 0) {
            state.watchlist.splice(idx, 1);
          } else {
            target.parts = remaining;
            const wParts = remaining.filter((p: any) => String(p?.status || '').toLowerCase() === 'watched');
            const uParts = remaining.filter((p: any) => String(p?.status || '').toLowerCase() !== 'watched');
            if (uParts.length === 0 && wParts.length > 0) {
              target.status = 'Watched';
              target.progressNote = '';
              target.releaseDate = '';
            } else if (wParts.length > 0 && uParts.length > 0) {
              target.status = 'Half-Watched';
              target.progressNote = `Watched ${wParts.map((p: any) => p.label).join(', ')} • Up Next: ${uParts.map((p: any) => p.label).join(', ')}`;
            } else {
              target.status = 'To Watch';
              target.progressNote = '';
            }
            target.updatedAt = new Date().toISOString();
          }
        } else {
          const hasWatchedParts =
            Array.isArray(target?.parts) &&
            target.parts.some((pt: any) => String(pt?.status || '').toLowerCase() === 'watched');
          if (target?.status === 'Half-Watched' && hasWatchedParts) {
            const kept = target.parts.filter((pt: any) => String(pt?.status || '').toLowerCase() === 'watched');
            target.parts = kept;
            target.status = 'Watched';
            target.progressNote = '';
            target.releaseDate = '';
            target.updatedAt = new Date().toISOString();
          } else {
            state.watchlist.splice(idx, 1);
          }
        }
        await saveState(redis, state);
      }
      return NextResponse.json({ ok: true, watchlist: state.watchlist });
    }

    if (action === 'dropFromWatchlist' || action === 'dismiss') {
      const isFromWatchlist = action === 'dropFromWatchlist';
      const idx = isFromWatchlist
        ? state.watchlist.findIndex((x: any) => String(x.id) === String(body.id))
        : state.recommended.findIndex((x: any) => String(x.id) === String(body.id));
      const target =
        idx >= 0
          ? isFromWatchlist
            ? state.watchlist.splice(idx, 1)[0]
            : state.recommended.splice(idx, 1)[0]
          : body.item;

      const reasonStr = String(body.reason || (isFromWatchlist ? 'Dropped from Cinelounge' : 'Skip'));
      const isTheatreWatch = /^watched in theatre/i.test(reasonStr) || body.watchedVia === 'theatre';
      const isAlreadyWatched = /^(already watched|watched in theatre)/i.test(reasonStr);
      const isUnavailableIn = /not available on india ott/i.test(reasonStr);
      const isLater = /recommend later|\blater\b|not right now|sometime later/i.test(reasonStr);

      if (target && isAlreadyWatched) {
        const rating = Math.max(1, Math.min(5, Number(body.rating) || 4));
        const review = String(body.review || '').trim();
        const watchedAt = new Date().toISOString().slice(0, 10);
        const watchedVia = isTheatreWatch ? 'theatre' : 'ott';
        let enrichedCast = Array.isArray(target.cast) ? target.cast : [];
        let enrichedCastProfiles = Array.isArray(target.castProfiles) ? target.castProfiles : [];
        let enrichedPoster = target.poster || '';
        let enrichedTrailer = target.trailerKey || '';
        if (enrichedCastProfiles.length === 0) {
          try {
            const meta: any = await fetchTmdbIndiaInfo(target.title, target.year || '', target.type || 'auto');
            if (Array.isArray(meta?.castProfiles) && meta.castProfiles.length > 0) enrichedCastProfiles = meta.castProfiles;
            if (enrichedCast.length === 0 && Array.isArray(meta?.cast) && meta.cast.length > 0) enrichedCast = meta.cast;
            if (!enrichedPoster && meta?.poster) enrichedPoster = meta.poster;
            if (!enrichedTrailer && meta?.trailerKey) enrichedTrailer = meta.trailerKey;
          } catch {}
        }
        const { cleanedGenres: watchedGenres, cleanedMoods: watchedMoods } = promoteAndNormalizeTasteTags(
          state,
          target.genres,
          target.mood
        );
        const existingIdx = state.watchlist.findIndex(
          (w: any) => String(w.title || '').toLowerCase().trim() === String(target.title || '').toLowerCase().trim()
        );
        const franchiseMatch = existingIdx < 0 ? findMatchingFranchiseMovie(state.watchlist, target) : null;
        if (franchiseMatch) {
          mergeFranchiseMovieIntoExisting(
            franchiseMatch,
            {
              ...target,
              status: 'Watched',
              rating,
              watchedAt
            },
            new Date().toISOString()
          );
        } else if (existingIdx >= 0) {
          state.watchlist[existingIdx] = {
            ...state.watchlist[existingIdx],
            section: 'active',
            status: 'Watched',
            watchedVia,
            rating,
            userReview: review || state.watchlist[existingIdx].userReview || '',
            cast: enrichedCast.length ? enrichedCast : state.watchlist[existingIdx].cast || [],
            castProfiles: enrichedCastProfiles.length ? enrichedCastProfiles : state.watchlist[existingIdx].castProfiles || [],
            poster: enrichedPoster || state.watchlist[existingIdx].poster || '',
            trailerKey: enrichedTrailer || state.watchlist[existingIdx].trailerKey || '',
            watchedAt,
            updatedAt: new Date().toISOString()
          };
        } else {
          state.watchlist.push({
            id: target.id || 'wl_' + Math.random().toString(36).slice(2, 10),
            type: target.type || 'movie',
            section: 'active',
            title: target.title,
            year: target.year || '',
            ott: target.ott || '',
            ottTag: target.ottTag || 'Included',
            runtime: target.runtime || '',
            genres: watchedGenres,
            language: target.language || 'English',
            mood: watchedMoods,
            hook: target.summary || target.hook || '',
            poster: enrichedPoster,
            backdrop: target.backdrop || '',
            trailerKey: enrichedTrailer,
            voteAverage: target.voteAverage || '',
            cast: enrichedCast,
            castProfiles: enrichedCastProfiles,
            url: target.url || '',
            status: 'Watched',
            watchedVia,
            rating,
            userReview: review,
            watchedAt,
            addedAt: target.addedAt || new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        }
        const pm: any = state.profileMemory || { watchedAndLoved: [], watchedRatings: {}, extraGenres: [], extraMoods: [], tasteNotes: '' };
        pm.watchedRatings = { ...(pm.watchedRatings || {}), [target.title]: rating };
        if (rating >= 4) {
          const loved: string[] = Array.isArray(pm.watchedAndLoved) ? [...pm.watchedAndLoved] : [];
          if (!loved.some((t) => String(t).toLowerCase().trim() === String(target.title).toLowerCase().trim())) {
            loved.push(target.title);
          }
          pm.watchedAndLoved = loved;
        }
        state.profileMemory = pm;
        await saveState(redis, state);
        return NextResponse.json({
          ok: true,
          savedToVault: true,
          watchedVia,
          watchlist: state.watchlist,
          recommended: state.recommended,
          profileMemory: state.profileMemory
        });
      }

      if (target) {
        const cleanTitle = String(target.title || '').toLowerCase().trim();
        state.dismissed = (state.dismissed || []).filter(
          (d: any) => String(d.title || '').toLowerCase().trim() !== cleanTitle
        );
        const revisitType = isUnavailableIn ? 'unavailable_in' : isLater ? 'later' : '';
        const snoozeUntil = revisitType ? new Date(Date.now() + 45 * 86400000).toISOString() : '';
        state.dismissed.push({
          id: target.id,
          title: target.title,
          year: target.year || '',
          reason: reasonStr,
          dismissedAt: new Date().toISOString(),
          ...(revisitType
            ? {
                revisitType,
                snoozeUntil,
                itemSnapshot: {
                  type: target.type || 'movie',
                  title: target.title,
                  year: target.year || '',
                  summary: target.summary || target.hook || '',
                  genres: Array.isArray(target.genres) ? target.genres : [],
                  mood: Array.isArray(target.mood) ? target.mood : target.mood ? [String(target.mood)] : [],
                  language: target.language || 'English',
                  ott: target.ott || '',
                  ottTag: target.ottTag || 'Included',
                  runtime: target.runtime || '',
                  poster: target.poster || '',
                  backdrop: target.backdrop || '',
                  trailerKey: target.trailerKey || '',
                  voteAverage: target.voteAverage || '',
                  cast: Array.isArray(target.cast) ? target.cast : [],
                  url: target.url || ''
                }
              }
            : {})
        });
      }
      await saveState(redis, state);
      return NextResponse.json({
        ok: true,
        watchlist: state.watchlist,
        recommended: state.recommended,
        dismissed: state.dismissed
      });
    }

    if (action === 'markWatchedFromChat') {
      const rec = body.item || {};
      const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating || 5) * 2) / 2));
      const isGoat = rating === 5 && Boolean(body.isMasterpiece);
      const cleanTitle = String(rec.title || '').trim();
      if (!cleanTitle) return NextResponse.json({ ok: false, error: 'Missing title' }, { status: 400 });
      const now = new Date().toISOString();
      const watchedAt = now.slice(0, 10);

      const rawPartIdx = body.partIndex;
      const hasSinglePart =
        rawPartIdx !== undefined &&
        rawPartIdx !== null &&
        Number.isInteger(Number(rawPartIdx)) &&
        Number(rawPartIdx) >= 0 &&
        Array.isArray(rec.parts) &&
        rec.parts.length >= 2;
      const singlePartIdx = hasSinglePart ? Number(rawPartIdx) : -1;

      const existingForMerge = state.watchlist.find(
        (x: any) => String(x.title || '').trim().toLowerCase() === cleanTitle.toLowerCase()
      );

      const totalSeasons = Number(body.totalSeasons || 0);
      const watchedSeasons: number[] = Array.isArray(body.watchedSeasons)
        ? body.watchedSeasons.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n >= 1)
        : [];

      let nextParts: any[] = [];
      let isPartial = false;
      let nextStatus = 'Watched';
      let nextProgress = '';

      if (hasSinglePart) {
        const existingParts = Array.isArray(existingForMerge?.parts) ? existingForMerge.parts : [];
        const targetPt = rec.parts[singlePartIdx] || {};
        const targetLabel = String(targetPt?.label || `Part ${singlePartIdx + 1}`).trim();
        const targetTitle = String(targetPt?.title || `${cleanTitle} ${singlePartIdx + 1}`).trim();

        const findPrev = (pt: any, idx: number) => {
          const lbl = String(pt?.label || `Part ${idx + 1}`).trim().toLowerCase();
          const tit = String(pt?.title || '').trim().toLowerCase();
          return existingParts.find(
            (ep: any) =>
              (tit && String(ep?.title || '').trim().toLowerCase() === tit) ||
              (lbl && String(ep?.label || '').trim().toLowerCase() === lbl)
          );
        };

        nextParts = [];
        rec.parts.forEach((pt: any, idx: number) => {
          const prev = findPrev(pt, idx);
          const isTarget = idx === singlePartIdx;
          if (!isTarget && !prev) return; // Never auto-add untouched parts to Watchlist
          nextParts.push({
            label: String(pt?.label || prev?.label || `Part ${idx + 1}`),
            title: String(pt?.title || prev?.title || `${cleanTitle} ${idx + 1}`),
            year: String(pt?.year || prev?.year || ''),
            runtime: String(pt?.runtime || prev?.runtime || ''),
            ott: String(pt?.ott || prev?.ott || ''),
            poster: String(pt?.poster || prev?.poster || ''),
            backdrop: String(pt?.backdrop || prev?.backdrop || ''),
            note: String(pt?.note || prev?.note || ''),
            status: isTarget ? 'Watched' : String(prev?.status || 'Watched'),
            ...(isTarget
              ? { rating, isMasterpiece: isGoat }
              : {
                  ...(prev?.rating !== undefined ? { rating: prev.rating } : {}),
                  ...(prev?.isMasterpiece !== undefined ? { isMasterpiece: Boolean(prev.isMasterpiece) } : {})
                })
          });
        });

        // Also preserve any previously saved parts not present in rec.parts
        for (const ep of existingParts) {
          const epLbl = String(ep?.label || '').trim().toLowerCase();
          const epTit = String(ep?.title || '').trim().toLowerCase();
          const already = nextParts.some(
            (np: any) =>
              (epTit && String(np.title || '').trim().toLowerCase() === epTit) ||
              (epLbl && String(np.label || '').trim().toLowerCase() === epLbl)
          );
          if (!already && (epLbl !== targetLabel.toLowerCase() || epTit !== targetTitle.toLowerCase())) {
            nextParts.push(ep);
          }
        }

        const watchedLabels = nextParts.filter((p) => p.status === 'Watched').map((p) => p.label);
        const remainingLabels = nextParts.filter((p) => p.status !== 'Watched').map((p) => p.label);
        isPartial = remainingLabels.length > 0;
        nextStatus = isPartial ? 'Half-Watched' : 'Watched';
        nextProgress = isPartial
          ? `Watched ${watchedLabels.join(', ')} • Up Next: ${remainingLabels.join(', ')}`
          : '';
      } else {
        isPartial = totalSeasons >= 2 && watchedSeasons.length > 0 && watchedSeasons.length < totalSeasons;
        const watchedSet = new Set(watchedSeasons);
        const remainingSeasons = isPartial
          ? Array.from({ length: totalSeasons }, (_, i) => i + 1).filter((s) => !watchedSet.has(s))
          : [];
        nextStatus = isPartial ? 'Half-Watched' : 'Watched';
        nextProgress = isPartial
          ? `Watched ${formatSeasonRange(watchedSeasons)} • Up Next: ${formatSeasonRange(remainingSeasons)}`
          : '';
        nextParts =
          totalSeasons >= 2
            ? Array.from({ length: totalSeasons }, (_, i) => {
                const s = i + 1;
                const prev = Array.isArray(existingForMerge?.parts) ? existingForMerge.parts[i] : null;
                const sWatched = isPartial ? watchedSet.has(s) : true;
                return {
                  label: `S${s}`,
                  title: `Season ${s}`,
                  status: sWatched ? 'Watched' : String(prev?.status === 'Watched' ? 'Watched' : 'To Watch'),
                  ...(sWatched
                    ? { rating, isMasterpiece: isGoat }
                    : {
                        ...(prev?.rating !== undefined ? { rating: prev.rating } : {}),
                        ...(prev?.isMasterpiece !== undefined ? { isMasterpiece: Boolean(prev.isMasterpiece) } : {})
                      })
                };
              })
            : Array.isArray(rec.parts) && rec.parts.length >= 2
            ? rec.parts.map((pt: any, idx: number) => ({
                label: String(pt?.label || `Part ${idx + 1}`),
                title: String(pt?.title || `${cleanTitle} ${idx + 1}`),
                year: String(pt?.year || ''),
                runtime: String(pt?.runtime || ''),
                ott: String(pt?.ott || ''),
                note: String(pt?.note || ''),
                status: 'Watched',
                rating,
                isMasterpiece: isGoat
              }))
            : [];
      }

      // Standardize & promote any genuinely new Genre or Mood into Taste Profile + save rating into Taste DNA
      const { cleanedGenres: chatWatchedGenres, cleanedMoods: chatWatchedMoods } = promoteAndNormalizeTasteTags(
        state,
        rec.genres,
        rec.mood
      );
      const ratingKey = hasSinglePart && nextParts[singlePartIdx]?.title
        ? String(nextParts[singlePartIdx].title).trim()
        : cleanTitle;
      state.profileMemory.watchedRatings = { ...(state.profileMemory.watchedRatings || {}), [ratingKey]: rating };

      // Ensure cast, castProfiles & voteAverage are populated in real time for Top Cast & Most Watched Stars
      let resolvedCast: string[] = Array.isArray(rec.cast) ? rec.cast.filter(Boolean) : [];
      let resolvedCastProfiles: any[] = Array.isArray(rec.castProfiles) ? rec.castProfiles : [];
      let resolvedVoteAvg: string = String(rec.voteAverage || '');
      let resolvedPoster: string = String(rec.poster || '');
      let resolvedBackdrop: string = String(rec.backdrop || '');
      if (!resolvedCastProfiles.length || !resolvedCast.length) {
        try {
          let meta: any = await fetchTmdbIndiaInfo(cleanTitle, String(rec.year || ''), rec.type || 'auto');
          if ((!meta?.castProfiles || !meta.castProfiles.length) && /[a-z][A-Z]/.test(cleanTitle)) {
            meta = await fetchTmdbIndiaInfo(
              cleanTitle.replace(/([a-z])([A-Z])/g, '$1 $2').trim(),
              String(rec.year || ''),
              rec.type || 'auto'
            );
          }
          if (!resolvedCast.length && Array.isArray(meta?.cast) && meta.cast.length) resolvedCast = meta.cast;
          if (!resolvedCastProfiles.length && Array.isArray(meta?.castProfiles) && meta.castProfiles.length) {
            resolvedCastProfiles = meta.castProfiles;
          }
          if (!resolvedVoteAvg && meta?.voteAverage) resolvedVoteAvg = String(meta.voteAverage);
          if (!resolvedPoster && meta?.poster) resolvedPoster = meta.poster;
          if (!resolvedBackdrop && meta?.backdrop) resolvedBackdrop = meta.backdrop;
        } catch {}
      }

      const existing = state.watchlist.find(
        (x: any) => String(x.title || '').trim().toLowerCase() === cleanTitle.toLowerCase()
      );
      const franchiseMatch = !existing ? findMatchingFranchiseMovie(state.watchlist, { ...rec, title: cleanTitle }) : null;
      if (franchiseMatch) {
        if ((!Array.isArray(franchiseMatch.cast) || !franchiseMatch.cast.length) && resolvedCast.length) {
          franchiseMatch.cast = resolvedCast;
        }
        if ((!Array.isArray(franchiseMatch.castProfiles) || !franchiseMatch.castProfiles.length) && resolvedCastProfiles.length) {
          franchiseMatch.castProfiles = resolvedCastProfiles;
        }
        mergeFranchiseMovieIntoExisting(
          franchiseMatch,
          {
            ...rec,
            title: cleanTitle,
            status: nextStatus,
            rating,
            watchedAt: isPartial ? '' : watchedAt,
            parts: nextParts
          },
          now
        );
      } else if (existing) {
        existing.section = 'active';
        existing.status = nextStatus;
        existing.rating = rating;
        existing.isMasterpiece = nextParts.length
          ? nextParts.some((p: any) => p.status === 'Watched' && Boolean(p.isMasterpiece))
          : isGoat;
        existing.progressNote = nextProgress;
        if (nextParts.length) existing.parts = nextParts;
        if (!isPartial) existing.watchedAt = existing.watchedAt || watchedAt;
        if ((!Array.isArray(existing.cast) || !existing.cast.length) && resolvedCast.length) existing.cast = resolvedCast;
        if ((!Array.isArray(existing.castProfiles) || !existing.castProfiles.length) && resolvedCastProfiles.length) {
          existing.castProfiles = resolvedCastProfiles;
        }
        if (!existing.voteAverage && resolvedVoteAvg) existing.voteAverage = resolvedVoteAvg;
        existing.updatedAt = now;
      } else {
        state.watchlist.push({
          id: rec.id || 'chat_w_' + Math.random().toString(36).slice(2, 10),
          type: rec.type || 'movie',
          section: 'active',
          title: cleanTitle,
          year: String(rec.year || ''),
          ott: rec.ott || 'Check OTT',
          ottTag: rec.ottTag || 'Included',
          runtime: rec.runtime || '',
          genres: chatWatchedGenres,
          language: rec.language || 'English',
          mood: chatWatchedMoods,
          hook: rec.summary || rec.hook || '',
          poster: resolvedPoster,
          backdrop: resolvedBackdrop,
          trailerKey: rec.trailerKey || '',
          voteAverage: resolvedVoteAvg,
          cast: resolvedCast,
          castProfiles: resolvedCastProfiles,
          url: rec.url || '',
          status: nextStatus,
          rating,
          isMasterpiece: nextParts.length
            ? nextParts.some((p: any) => p.status === 'Watched' && Boolean(p.isMasterpiece))
            : isGoat,
          watchedAt: isPartial ? '' : watchedAt,
          addedAt: now,
          progressNote: nextProgress,
          dropReason: '',
          parts: nextParts
        });
      }

      await saveState(redis, state);
      return NextResponse.json({
        ok: true,
        watchlist: state.watchlist,
        cineradar: state.cineradar || [],
        profileMemory: state.profileMemory,
        partialSummary: nextProgress
      });
    }

    if (action === 'toggleFavourite') {
      const title = String(body.title || '').trim();
      const year = String(body.year || '').trim();
      if (!title) return NextResponse.json({ ok: false, error: 'Missing title' }, { status: 400 });
      const baseLow = title.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
      const label = year && !/\(\d{4}\)/.test(title) ? `${title} (${year})` : title;
      const list = Array.isArray(state.profileMemory?.watchedAndLoved) ? [...state.profileMemory.watchedAndLoved] : [];
      const idx = list.findIndex(
        (x: string) => String(x || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === baseLow
      );
      let isFavourite = false;
      if (idx >= 0) {
        list.splice(idx, 1);
        isFavourite = false;
      } else {
        list.push(label);
        isFavourite = true;
      }
      state.profileMemory = {
        watchedAndLoved: list,
        watchedRatings: state.profileMemory?.watchedRatings || {},
        extraGenres: state.profileMemory?.extraGenres || [],
        extraMoods: state.profileMemory?.extraMoods || [],
        tasteNotes: state.profileMemory?.tasteNotes || ''
      };
      await saveState(redis, state);
      return NextResponse.json({ ok: true, isFavourite, profileMemory: state.profileMemory });
    }

    if (action === 'updateProfile') {
      const pm = body.profileMemory || {};
      state.profileMemory = {
        watchedAndLoved: Array.isArray(pm.watchedAndLoved) ? pm.watchedAndLoved : state.profileMemory?.watchedAndLoved || [],
        watchedRatings: pm.watchedRatings && typeof pm.watchedRatings === 'object' ? pm.watchedRatings : state.profileMemory?.watchedRatings || {},
        extraGenres: Array.isArray(pm.extraGenres) ? pm.extraGenres : state.profileMemory?.extraGenres || [],
        extraMoods: Array.isArray(pm.extraMoods) ? pm.extraMoods : state.profileMemory?.extraMoods || [],
        tasteNotes: typeof pm.tasteNotes === 'string' ? pm.tasteNotes : state.profileMemory?.tasteNotes || ''
      };
      await syncWatchlistAndHealPosters(state);
      await saveState(redis, state);
      return NextResponse.json({ ok: true, profileMemory: state.profileMemory, watchlist: state.watchlist });
    }

    if (action === 'clearChat') {
      state.chatHistory = [];
      await saveState(redis, state);
      return NextResponse.json({ ok: true });
    }

    if (action === 'dismissRadar') {
      const radarId = String(body.id || '').trim();
      const target = (state.cineradar || []).find((r: any) => String(r.id) === radarId);
      state.cineradar = (state.cineradar || []).filter((r: any) => String(r.id) !== radarId);
      if (target?.title) {
        state.dismissed = Array.isArray(state.dismissed) ? state.dismissed : [];
        state.dismissed.push({ title: target.title, reason: 'Dismissed from Cineradar', dismissedAt: new Date().toISOString() });
      }
      await saveState(redis, state);
      return NextResponse.json({ ok: true, cineradar: state.cineradar });
    }

    if (action === 'checkRadarDate') {
      const radarId = String(body.id || '').trim();
      const target = (state.cineradar || []).find((r: any) => String(r.id) === radarId);
      if (!target) return NextResponse.json({ ok: false, error: 'Cineradar item not found.' }, { status: 404 });

      const todayIst = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
      const prompt = [
        `Today is ${todayIst} (India). Check via live Google Search if an official release date has been announced for "${target.title}" (related to "${target.parentTitle}").`,
        'Distinguish carefully between Indian theatrical release date vs confirmed India OTT streaming release date.',
        'Return ONLY a valid JSON object:',
        '{"officialTitle":"","theatricalDate":"YYYY-MM-DD or empty","ottDate":"YYYY-MM-DD or empty","ottPlatform":"Netflix/Prime Video/JioHotstar/etc. or empty","note":"1 short verified sentence"}'
      ].join('\n');
      const raw = await callGemini({
        parts: [{ text: prompt }],
        temperature: 0.2,
        jsonMode: true,
        model: 'gemini-4-neon',
        useSearch: true,
        thinkingBudget: 512
      });
      let info: any = null;
      try {
        info = JSON.parse(raw);
      } catch {
        const m = String(raw || '').match(/\{[\s\S]*\}/);
        if (m) try { info = JSON.parse(m[0]); } catch {}
      }
      const parentItem = (state.watchlist || []).find(
        (w: any) => String(w.id) === String(target.parentId) || String(w.title || '').toLowerCase() === String(target.parentTitle || '').toLowerCase()
      );
      const route = routeUpcomingChapter(state, parentItem, {
        title: String(info?.officialTitle || target.title).trim(),
        kind: target.kind || 'sequel',
        ott: String(info?.ottPlatform || target.ott || '').trim(),
        releaseDate: String(info?.ottDate || '').trim(),
        theatricalDate: String(info?.theatricalDate || '').trim(),
        isTheatrical: Boolean(info?.theatricalDate && !info?.ottDate),
        note: String(info?.note || target.note || '').trim(),
        poster: target.poster || '',
        backdrop: target.backdrop || ''
      });
      await saveState(redis, state);
      return NextResponse.json({
        ok: true,
        route,
        watchlist: state.watchlist,
        cineradar: state.cineradar || [],
        note: info?.note || ''
      });
    }

    if (action === 'scanWatchedVault') {
      await scanNextChaptersForWatched(state);
      await saveState(redis, state);
      return NextResponse.json({
        ok: true,
        watchlist: state.watchlist,
        cineradar: state.cineradar || []
      });
    }

    if (action === 'triggerDiscovery') {
      const result = await runDiscoveryTask(redis);
      const refreshed = await loadState(redis);
      return NextResponse.json({
        ok: true,
        ...result,
        recommended: refreshed.recommended,
        watchlist: refreshed.watchlist,
        cineradar: refreshed.cineradar || []
      });
    }

    return NextResponse.json({ ok: false, error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
