import { NextRequest, NextResponse } from 'next/server';
import { getRedis, loadState, buildProfilePrompt, callGemini } from '@/lib/curator.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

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
  family: 'Family / Parents-Safe (wholesome, clean, zero awkward scenes)',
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

    // 2. Base eligible queue: active To Watch titles (not Cinelounge, not Watched/Dropped)
    const baseQueue = watchlist.filter(
      (x) => x.section !== 'future' && (x.status || 'To Watch') === 'To Watch'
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
        return list.filter(
          (x) =>
            x.type === 'series' ||
            /\b(2\d|3\d|4\d|5\d)\s*m\b|min|ep/i.test(String(x.runtime || ''))
        );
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
      if (settingOpt === 'family') {
        return list.filter((x) => {
          const blob = textBlob(x);
          const isWarm = /family|cozy|comfort|comedy|feel-good|heartwarming|holiday|nostalgic|animation|adventure/.test(blob);
          const isDark = /dark & gritty|slasher|murder|serial killer|violent/.test(blob);
          return isWarm && !isDark;
        });
      }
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

    // Genre filter
    const filterByGenre = (list: any[]) => {
      if (!genreOpt || genreOpt === 'any') return list;
      const needle = genreOpt.toLowerCase();
      return list.filter((x) =>
        (x.genres || []).some((g: string) => String(g).toLowerCase().includes(needle)) ||
        textBlob(x).includes(needle)
      );
    };

    // Mood filter
    const filterByMood = (list: any[]) => {
      if (!moodOpt || moodOpt === 'any') return list;
      const needle = moodOpt.toLowerCase();
      return list.filter((x) => {
        const mList = Array.isArray(x.mood) ? x.mood : x.mood ? [x.mood] : [];
        return mList.some((m: string) => String(m).toLowerCase().includes(needle)) || textBlob(x).includes(needle);
      });
    };

    // Apply filters gracefully with fallback so we always return a strong match
    let narrowed = filterByTime(pool);
    if (!narrowed.length) narrowed = pool;

    const afterSetting = filterBySetting(narrowed);
    if (afterSetting.length) narrowed = afterSetting;

    const afterGenre = filterByGenre(narrowed);
    if (afterGenre.length) narrowed = afterGenre;

    const afterMood = filterByMood(narrowed);
    if (afterMood.length) narrowed = afterMood;

    // 3. Score candidates with Taste DNA + TMDB quality + slight variety jitter
    const scored = narrowed
      .map((item) => {
        let score = 0;
        const matchedGenres: string[] = [];
        for (const g of item.genres || []) {
          const w = genreWeights[String(g).toLowerCase().trim()] || 0;
          if (w > 0) {
            score += w;
            matchedGenres.push(String(g));
          }
        }
        const mList = Array.isArray(item.mood) ? item.mood : item.mood ? [item.mood] : [];
        for (const m of mList) {
          score += (moodWeights[String(m).toLowerCase().trim()] || 0) * 1.15;
        }
        const tmdb = parseFloat(String(item.voteAverage || '0'));
        if (Number.isFinite(tmdb) && tmdb > 0) score += tmdb * 1.2;
        if (item.backdrop) score += 0.5;
        score += Math.random() * 2.5;
        return { item, score, matchedGenres };
      })
      .sort((a, b) => b.score - a.score);

    const topCandidates = scored.slice(0, 10);
    const fallbackBest = topCandidates[0];

    // 4. Ask Gemini Concierge to pick the #1 match and write a 1-line "Why Tonight" verdict
    const timeOfDay = getTimeOfDayLabel(localHour);
    const favTitles = watched
      .filter((w) => w.isFavorite)
      .map((w) => w.title)
      .slice(0, 5);

    const candidateLines = topCandidates
      .map(
        ({ item }) =>
          `- id="${item.id}" | ${item.title} (${item.year || ''}) | ${item.type || 'movie'} | ${item.ott || 'OTT'} | ${item.runtime || 'TBA'} | Genres: ${(item.genres || []).join(', ')} | Moods: ${(Array.isArray(item.mood) ? item.mood : item.mood ? [item.mood] : []).join(', ')} | Hook: ${String(item.hook || '').slice(0, 140)}`
      )
      .join('\n');

    const prompt = [
      buildProfilePrompt(state),
      '',
      `USER FAVOURITES IN WATCHED VAULT: ${favTitles.length ? favTitles.join(', ') : 'None marked yet'}`,
      `CURRENT CONTEXT: ${timeOfDay} watch | Time: ${timeOpt} | Setting: ${SETTING_LABELS[settingOpt] || settingOpt} | Genre: ${genreOpt} | Mood: ${moodOpt}`,
      '',
      'ELIGIBLE CANDIDATES FROM USER ACTIVE QUEUE:',
      candidateLines,
      '',
      'Task: Act as CineMate, a sharp private cinema concierge. Pick the SINGLE best title from the candidate list above for right now.',
      'Return ONLY valid JSON: { "id": "<exact candidate id>", "whyTonight": "<1 crisp, warm, spoiler-free sentence max 18 words explaining why this fits their taste and setting>", "pacingLabel": "<e.g. 2h 10m Movie or ~45m/ep Easy Binge>", "parentsSafeHint": "Parents-Safe" | "Mild Caution" | "Best Solo" }'
    ].join('\n');

    let chosenItem = fallbackBest.item;
    let whyTonight = '';
    let pacingLabel = '';
    let parentsSafeHint = '';
    let aiPowered = false;

    try {
      const raw = await Promise.race([
        callGemini({ parts: [{ text: prompt }], temperature: 0.45, jsonMode: true, model: 'gemini-4-neon', thinkingBudget: 1024 }),
        new Promise<string>((_, reject) => setTimeout(() => reject(new Error('timeout')), 15000))
      ]);
      const parsed = parseJsonObject(raw);
      if (parsed?.id) {
        const found = topCandidates.find((c) => String(c.item.id) === String(parsed.id));
        if (found) {
          chosenItem = found.item;
          whyTonight = String(parsed.whyTonight || '').trim();
          pacingLabel = String(parsed.pacingLabel || '').trim();
          parentsSafeHint = String(parsed.parentsSafeHint || '').trim();
          aiPowered = true;
        }
      }
    } catch {
      // Seamless fallback to Taste-DNA top pick below
    }

    if (!whyTonight) {
      const settingTag = settingOpt !== 'any' ? `${SETTING_LABELS[settingOpt]?.split(' (')[0] || settingOpt} watch` : 'tonight';
      const topGenre = genreOpt !== 'any' ? genreOpt : fallbackBest.matchedGenres[0] || (chosenItem.genres || [])[0] || 'your watchlist';
      whyTonight = `Tailored for a ${settingTag} with your ${topGenre} taste—ready to stream on ${chosenItem.ott || 'OTT'}.`;
    }

    return NextResponse.json({
      ok: true,
      pick: chosenItem,
      whyTonight,
      pacingLabel: pacingLabel || chosenItem.runtime || (chosenItem.type === 'series' ? 'Series Binge' : 'Feature Film'),
      parentsSafeHint: parentsSafeHint || (settingOpt === 'family' ? 'Parents-Safe' : ''),
      aiPowered
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Could not generate tonight’s pick.' },
      { status: 500 }
    );
  }
}
