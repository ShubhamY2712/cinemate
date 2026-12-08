import { NextRequest, NextResponse } from 'next/server';
import { getRedis, loadState, saveState, fetchTmdbIndiaInfo, callGemini } from '@/lib/curator.js';
import { normalizeGenresForDisplay, normalizeMoodsForDisplay } from '@/lib/formatChat';
import { computeExplainableMatch } from '@/lib/guestShowcase';

export const dynamic = 'force-dynamic';
export const maxDuration = 45;

function parseJsonObject(raw: string): any {
  const m = String(raw || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

function getTimeOfDayLabel(hour?: number): string {
  const h = typeof hour === 'number' && Number.isFinite(hour) ? hour : new Date().getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'late night';
}

function textBlob(item: any): string {
  const genres = Array.isArray(item.genres) ? item.genres.join(' ') : '';
  const moods = Array.isArray(item.mood) ? item.mood.join(' ') : String(item.mood || '');
  return `${item.title || ''} ${genres} ${moods} ${item.hook || ''} ${item.runtime || ''}`.toLowerCase();
}

const SETTING_LABELS: Record<string, string> = {
  any: 'Any Setting',
  solo: 'Solo (gripping, intense, smart, or atmospheric)',
  date: 'Date Night (romantic, witty chemistry, warm or cozy)',
  friends: 'Friends / Group (high-energy, laugh-out-loud, action or heist crowd-pleasers)',
  latenight: 'Late Night (atmospheric, bingeable, intriguing or easy comfort)',
  dinner: 'Dinner / Light (breezy, low-stress, zero heavy brainwork)'
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const timeOpt = String(body.timeOpt || 'any');
    const settingOpt = String(body.settingOpt || body.vibeOpt || 'any');
    const genreOpt = String(body.genreOpt || 'any');
    const moodOpt = String(body.moodOpt || 'any');
    const excludeIds = new Set<string>(Array.isArray(body.excludeIds) ? body.excludeIds.map(String) : []);
    const localHour = typeof body.localHour === 'number' ? body.localHour : undefined;

    const redis = getRedis();
    const state = await loadState(redis);
    const watchlist: any[] = Array.isArray(state?.watchlist) ? state.watchlist : [];

    // 1. Build Taste DNA weights from Watched Vault
    const watched = watchlist.filter((x) => x.status === 'Watched');
    const genreWeights: Record<string, number> = {};
    const moodWeights: Record<string, number> = {};
    for (const w of watched) {
      const ratingMult = Math.max(1, Number(w.userRating || w.rating || 4));
      const favBonus = w.isFavorite ? 2.5 : 0;
      const weight = ratingMult + favBonus;
      for (const g of w.genres || []) {
        const key = String(g).toLowerCase().trim();
        if (key) genreWeights[key] = (genreWeights[key] || 0) + weight;
      }
      const mList = Array.isArray(w.mood) ? w.mood : w.mood ? [w.mood] : [];
      for (const m of mList) {
        const key = String(m).toLowerCase().trim();
        if (key) moodWeights[key] = (moodWeights[key] || 0) + weight;
      }
    }

    // 2. Base eligible queue: active To Watch + Paused (Half-Watched) titles in Cinephile
    const extraGenres: string[] = Array.isArray(state?.profileMemory?.extraGenres) ? state.profileMemory.extraGenres : [];
    const extraMoods: string[] = Array.isArray(state?.profileMemory?.extraMoods) ? state.profileMemory.extraMoods : [];
    const baseQueue = watchlist.filter(
      (x) => x.section !== 'future' && ((x.status || 'To Watch') === 'To Watch' || x.status === 'Half-Watched')
    );
    if (!baseQueue.length) {
      return NextResponse.json({ ok: false, error: 'Your active To Watch queue is empty.' }, { status: 200 });
    }

    // Filter out recently shown picks unless we've exhausted the pool
    let pool = baseQueue.filter((x) => !excludeIds.has(String(x.id)));
    if (!pool.length) pool = [...baseQueue];

    // Time filter
    const filterByTime = (list: any[]) => {
      if (timeOpt === 'movie') return list.filter((x) => x.type !== 'series');
      if (timeOpt === 'short') {
        return list.filter((x) => {
          if (x.type === 'series') return true;
          const rt = String(x.runtime || '');
          if (/\bep(?:isode)?s?\b/i.test(rt)) return true;
          if (/\d+\s*h/i.test(rt)) return false;
          const m = rt.match(/(\d+)\s*(?:m|min)/i);
          return Boolean(m && Number(m[1]) < 60);
        });
      }
      if (timeOpt === 'binge') {
        return list.filter(
          (x) => x.type === 'series' || /trilogy|parts|2 films|seasons|episodes/i.test(textBlob(x))
        );
      }
      return list;
    };

    // Setting / Occasion filter
    const filterBySetting = (list: any[]) => {
      if (settingOpt === 'date') {
        return list.filter((x) => {
          const blob = textBlob(x);
          const isRomantic = /romance|romantic|heartwarming|cozy|comfort|comedy|feel-good|couple|love|holiday/.test(blob);
          const isDark = /serial killer|slasher|gory|war/.test(blob);
          return isRomantic && !isDark;
        });
      }
      if (settingOpt === 'solo') {
        return list.filter((x) =>
          /thriller|mystery|crime|detective|dark|gritty|mind-bending|action|fast-paced|slow-burn|intense|heist|suspense|drama/.test(
            textBlob(x)
          )
        );
      }
      if (settingOpt === 'friends') {
        return list.filter((x) =>
          /action|adventure|comedy|laugh-out-loud|heist|fast-paced|thriller|horror comedy|satire|fun/.test(
            textBlob(x)
          )
        );
      }
      if (settingOpt === 'latenight') {
        return list.filter((x) =>
          /thriller|mystery|slow-burn|atmospheric|cozy|comfort|fast-paced|bingeable|dark|mind-bending/.test(
            textBlob(x)
          )
        );
      }
      if (settingOpt === 'dinner') {
        return list.filter((x) => {
          const blob = textBlob(x);
          const isEasy = /light|feel-good|cozy|comfort|laugh-out-loud|comedy|heartwarming|family|nostalgic/.test(blob);
          const isHeavy = /dark & gritty|tearjerker|serial killer|violent/.test(blob);
          return isEasy && !isHeavy;
        });
      }
      return list;
    };

    const compact = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    // Genre filter (includes alias-normalized genres)
    const filterByGenre = (list: any[]) => {
      if (!genreOpt || genreOpt === 'any') return list;
      const needle = genreOpt.toLowerCase();
      const needleC = compact(genreOpt);
      return list.filter((x) => {
        const normG = normalizeGenresForDisplay(x.genres, extraGenres, false);
        return (
          normG.some((g: string) => compact(g) === needleC || compact(g).includes(needleC)) ||
          (x.genres || []).some((g: string) => {
            const gl = String(g).toLowerCase();
            return gl.includes(needle) || compact(gl).includes(needleC);
          }) ||
          compact(textBlob(x)).includes(needleC)
        );
      });
    };

    // Mood filter (normalizes aliases/spaces/hyphens + matches Comedy genres when Laugh-Out-Loud Comedy is picked)
    const filterByMood = (list: any[]) => {
      if (!moodOpt || moodOpt === 'any') return list;
      const needle = moodOpt.toLowerCase();
      const needleC = compact(moodOpt);
      const isComedyMood = needleC.includes('laughoutloud') || needleC === 'comedy';
      return list.filter((x) => {
        const mList = Array.isArray(x.mood) ? x.mood : x.mood ? [x.mood] : [];
        const normM = normalizeMoodsForDisplay(x.mood, extraMoods, false);
        const moodHit =
          normM.some((m: string) => compact(m) === needleC || compact(m).includes(needleC)) ||
          mList.some((m: string) => {
            const ml = String(m).toLowerCase();
            return ml.includes(needle) || compact(ml).includes(needleC);
          });
        if (moodHit || compact(textBlob(x)).includes(needleC)) return true;
        if (isComedyMood) {
          const normG = normalizeGenresForDisplay(x.genres, extraGenres, false);
          const gStr = [...normG, ...(x.genres || [])].join(' ').toLowerCase();
          if (/comedy|satire|rom-?com|funny|humor/.test(gStr) || /comedy|laugh-out-loud|hilarious|slapstick/.test(textBlob(x))) {
            return true;
          }
        }
        return false;
      });
    };

    // Prioritize Genre + Mood first so Time/Setting never forces an off-mood fallback
    let narrowed = pool;
    let exactMoodMatched = true;
    let exactGenreMatched = true;

    const afterGenre = filterByGenre(narrowed);
    if (genreOpt !== 'any') {
      if (afterGenre.length) narrowed = afterGenre;
      else exactGenreMatched = false;
    }

    const afterMood = filterByMood(narrowed);
    if (moodOpt !== 'any') {
      if (afterMood.length) {
        narrowed = afterMood;
      } else {
        // Retry mood across full pool before falling back
        const moodAcrossPool = filterByMood(pool);
        if (moodAcrossPool.length) {
          narrowed = moodAcrossPool;
        } else {
          exactMoodMatched = false;
        }
      }
    }

    const afterTime = filterByTime(narrowed);
    if (afterTime.length) narrowed = afterTime;

    const afterSetting = filterBySetting(narrowed);
    if (afterSetting.length) narrowed = afterSetting;

    // 3. Score candidates using the exact 4-box honest Taste DNA formula (+ tiny variety jitter for tie rotation)
    const scored = narrowed
      .map((item) => {
        const exp = computeExplainableMatch(item, {
          watchlist,
          profileMemory: state?.profileMemory || null,
          timeOpt,
          settingOpt,
          genreOpt,
          moodOpt
        });
        const matchedGenres = (item.genres || []).filter((g: string) => (genreWeights[String(g).toLowerCase().trim()] || 0) > 0);
        const rankScore = exp.score + Math.random() * 1.5;
        return { item, score: rankScore, matchScore: exp.score, signals: exp.signals, matchedGenres };
      })
      .sort((a, b) => b.score - a.score);

    const topCandidates = scored.slice(0, 8);
    const fallbackBest = topCandidates[0];

    // 4. Ask fast Gemini Concierge to break ties among top candidates and write a vivid 1-line "Why Tonight" verdict
    const timeOfDay = getTimeOfDayLabel(localHour);
    const favTitles = watched
      .filter((w) => w.isFavorite)
      .map((w) => w.title)
      .slice(0, 6);

    const candidateLines = topCandidates
      .map(
        ({ item, matchScore, signals }) =>
          `- id="${item.id}" | ${matchScore}% Match | ${item.title} (${item.year || ''}) | ${item.type || 'movie'} | ${item.ott || 'OTT'} | ${item.runtime || 'TBA'} | Genres: ${(item.genres || []).join(', ')} | Moods: ${(Array.isArray(item.mood) ? item.mood : item.mood ? [item.mood] : []).join(', ')} | Edge: ${signals[3]?.detail || ''} | Hook: ${String(item.hook || '').slice(0, 120)}`
      )
      .join('\n');

    const goatTitles = watched
      .filter((w) => w.isMasterpiece || (Array.isArray(w.parts) && w.parts.some((p: any) => p.status === 'Watched' && p.isMasterpiece)))
      .map((w) => w.title)
      .slice(0, 6);

    const prompt = [
      'You are CineMate, a sharp private cinema concierge for an Indian OTT viewer.',
      `GOAT 5★+ BENCHMARKS: ${goatTitles.length ? goatTitles.join(', ') : 'None yet'}`,
      `USER FAVOURITES: ${favTitles.length ? favTitles.join(', ') : 'None yet'}`,
      `TONIGHT: ${timeOfDay} | Time: ${timeOpt} | Setting: ${SETTING_LABELS[settingOpt] || settingOpt} | Genre: ${genreOpt} | Mood: ${moodOpt}`,
      '',
      'TOP RANKED CANDIDATES (already scored honestly out of 100%):',
      candidateLines,
      '',
      'Pick the SINGLE best candidate id for tonight (prefer top-scoring unless a close runner-up clearly fits tonight’s nuance better).',
      'Return ONLY valid JSON: {"id":"<exact id>","whyTonight":"<1 vivid spoiler-free sentence max 22 words explaining why THIS title fits tonight, citing a real Favourite/GOAT or cast link if present — no generic filler>","pacingLabel":"<e.g. 2h 10m Movie or ~45m/ep Easy Binge>"}'
    ].join('\n');

    let chosenItem = fallbackBest.item;
    let whyTonight = '';
    let pacingLabel = '';
    let aiPowered = false;
    let aiDebug = 'ok';

    try {
      const raw = await Promise.race([
        callGemini({ parts: [{ text: prompt }], temperature: 0.45, jsonMode: true, model: 'gemini-4-hydrogen', thinkingBudget: 0, timeoutMs: 22000 }),
        new Promise<string>((_, reject) => setTimeout(() => reject(new Error('concierge_timeout_22s')), 22000))
      ]);
      const parsed = parseJsonObject(raw);
      if (parsed?.id) {
        const found = topCandidates.find((c) => String(c.item.id) === String(parsed.id));
        if (found) {
          chosenItem = found.item;
          whyTonight = String(parsed.whyTonight || '').trim();
          pacingLabel = String(parsed.pacingLabel || '').trim();
          aiPowered = true;
        } else {
          aiDebug = `id_mismatch:${String(parsed.id)}`;
        }
      } else {
        aiDebug = 'empty_json';
      }
    } catch (err: any) {
      aiDebug = String(err?.message || err || 'unknown_error').slice(0, 180);
    }

    // Tier 1 (TMDB) -> Tier 2 (Gemini Google Search reviews) rating fallback if chosenItem lacks a rating
    const curRating = parseFloat(String(chosenItem?.voteAverage || '0'));
    if (chosenItem && (!Number.isFinite(curRating) || curRating <= 0)) {
      let updatedRating = false;
      try {
        const info = await fetchTmdbIndiaInfo(chosenItem.title, chosenItem.year || '', chosenItem.type || 'auto');
        if (info?.voteAverage && parseFloat(String(info.voteAverage)) > 0) {
          chosenItem.voteAverage = String(info.voteAverage);
          chosenItem.reviewSource = 'TMDB';
          updatedRating = true;
        }
      } catch {}

      if (!updatedRating) {
        try {
          const revPrompt = `Search for the IMDb or audience/critic review score (on a 0 to 10 scale) for the ${chosenItem.type || 'movie'} "${chosenItem.title}" (${chosenItem.year || ''}). Return ONLY valid JSON: {"rating": 7.4, "source": "IMDb"} or {"rating": 0, "source": ""} if no real reviews exist yet.`;
          const revRaw = await Promise.race([
            callGemini({ parts: [{ text: revPrompt }], temperature: 0.2, jsonMode: true, useSearch: true, model: 'gemini-4-hydrogen', thinkingBudget: 0, timeoutMs: 12000 }),
            new Promise<string>((_, reject) => setTimeout(() => reject(new Error('review_search_timeout')), 12000))
          ]);
          const revParsed = parseJsonObject(revRaw);
          const num = Number(revParsed?.rating || 0);
          if (Number.isFinite(num) && num > 0 && num <= 10) {
            chosenItem.voteAverage = num.toFixed(1);
            chosenItem.reviewSource = String(revParsed?.source || 'Web Reviews').trim() || 'Web Reviews';
            updatedRating = true;
          }
        } catch {}
      }

      if (updatedRating) {
        try {
          const targetInState = watchlist.find((w) => String(w.id) === String(chosenItem.id));
          if (targetInState) {
            targetInState.voteAverage = chosenItem.voteAverage;
            targetInState.reviewSource = chosenItem.reviewSource;
            await saveState(redis, state);
          }
        } catch {}
      }
    }

    if (!whyTonight) {
      const settingTag = settingOpt !== 'any' ? `a ${SETTING_LABELS[settingOpt]?.split(' (')[0] || settingOpt} watch` : 'tonight';
      const topGenre = genreOpt !== 'any' && exactGenreMatched ? genreOpt : fallbackBest.matchedGenres[0] || (chosenItem.genres || [])[0] || 'your watchlist';
      whyTonight = `Tailored for ${settingTag} with your ${topGenre} taste—ready to stream on ${chosenItem.ott || 'OTT'}.`;
    }
    if (!exactMoodMatched && moodOpt !== 'any') {
      whyTonight = `No exact "${moodOpt}" title left in queue — closest high-match: ${whyTonight}`;
    } else if (!exactGenreMatched && genreOpt !== 'any') {
      whyTonight = `No exact "${genreOpt}" title left in queue — closest high-match: ${whyTonight}`;
    }

    return NextResponse.json({
      ok: true,
      pick: chosenItem,
      whyTonight,
      pacingLabel: pacingLabel || chosenItem.runtime || (chosenItem.type === 'series' ? 'Series Binge' : 'Feature Film'),
      aiPowered,
      aiDebug
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Could not generate tonight’s pick.' },
      { status: 500 }
    );
  }
}
