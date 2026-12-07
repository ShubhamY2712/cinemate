import { NextRequest, NextResponse } from 'next/server';
import {
  getRedis,
  loadState,
  buildProfilePrompt,
  callGemini,
  fetchTmdbIndiaInfo
} from '@/lib/curator.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function slugify(s: string) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

function parseJsonObject(raw: string): any {
  const m = String(raw || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

function parseJsonArray(raw: string): any[] {
  const m = String(raw || '').match(/\[[\s\S]*\]/);
  if (!m) return [];
  try {
    const arr = JSON.parse(m[0]);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function fetchTmdbIndiaTheatrical() {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return [];
  const today = new Date();
  const past90 = new Date(today.getTime() - 90 * 86400000).toISOString().slice(0, 10);
  const next30 = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const url =
    `https://api.themoviedb.org/3/discover/movie?api_key=${encodeURIComponent(apiKey)}` +
    `&region=IN&sort_by=popularity.desc&without_genres=878,27` +
    `&primary_release_date.gte=${past90}&primary_release_date.lte=${next30}&page=1`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).slice(0, 16).map((r: any) => ({
      title: r.title || r.original_title || '',
      year: String(r.release_date || '').slice(0, 4),
      releaseDate: r.release_date || '',
      lang: r.original_language || '',
      rating: r.vote_average ? Number(r.vote_average).toFixed(1) : '',
      poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : '',
      overview: String(r.overview || '').slice(0, 220)
    }));
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  try {
    const action = req.nextUrl.searchParams.get('action') || '';
    const force = req.nextUrl.searchParams.get('force') === '1';

    if (action === 'theatreRadar') {
      const redis = getRedis();
      const cacheKey = 'cinemate:theatre_radar:v1';
      if (!force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (Array.isArray(parsed?.items) && parsed.items.length) {
            return NextResponse.json({ ok: true, cached: true, ...parsed });
          }
        }
      }

      const state = await loadState(redis);
      const tmdbMovies = await fetchTmdbIndiaTheatrical();
      const catalogText = tmdbMovies
        .map(
          (m: any) =>
            `- ${m.title} (${m.year}, theatrical=${m.releaseDate}, lang=${m.lang}, TMDB=${m.rating}): ${m.overview}`
        )
        .join('\n');

      const prompt = [
        buildProfilePrompt(state),
        '',
        'RECENT & UPCOMING INDIAN THEATRICAL RELEASES (TMDB India, Sci-Fi & Pure Horror excluded):',
        catalogText || '(Use your latest knowledge of major Indian Bollywood, South Indian Hindi-dubbed, and Hollywood theatrical releases heading to Indian OTT platforms.)',
        '',
        'Task: Select 5 standout theatrical movies that fit this user profile and are heading to Indian OTT platforms soon (typically 4–8 weeks after Indian theatrical release).',
        'For South Indian films, note expected Hindi Dubbed audio availability.',
        'Return ONLY a valid JSON array of 5 objects with keys:',
        'title, year, theatricalDate (YYYY-MM-DD), expectedOtt (e.g. "Netflix", "Amazon Prime Video", "JioHotstar", "ZEE5", "SonyLIV"),',
        'ottWindow (e.g. "Expected Late Dec 2026" or "Streaming Window Open"), countdownLabel (e.g. "~3 Weeks to OTT" or "Dropping Soon"),',
        'language (e.g. "Hindi" or "Tamil (Hindi Dubbed)"), genres (array of strings), hook (2-3 sentence spoiler-free storyline), whyWaitForIt (1 crisp sentence).'
      ].join('\n');

      let picks: any[] = [];
      try {
        const raw = await callGemini({ parts: [{ text: prompt }], temperature: 0.4, jsonMode: true, model: 'gemini-4-neon', useSearch: true, thinkingBudget: 1024 });
        picks = parseJsonArray(raw).slice(0, 6);
      } catch {
        // Graceful fallback to live TMDB India theatrical releases with 6-week OTT window estimate
        const langMap: Record<string, string> = {
          hi: 'Hindi',
          en: 'English',
          ta: 'Tamil (Hindi Dubbed)',
          te: 'Telugu (Hindi Dubbed)',
          ml: 'Malayalam (Hindi Dubbed)',
          kn: 'Kannada (Hindi Dubbed)',
          mr: 'Marathi'
        };
        picks = tmdbMovies.slice(0, 5).map((m: any) => {
          const relMs = m.releaseDate ? new Date(m.releaseDate).getTime() : Date.now();
          const estOttMs = relMs + 45 * 86400000;
          const daysLeft = Math.round((estOttMs - Date.now()) / 86400000);
          const estDate = new Date(estOttMs).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
          return {
            title: m.title,
            year: m.year,
            theatricalDate: m.releaseDate,
            expectedOtt: 'Netflix / Prime Video',
            ottWindow: daysLeft <= 0 ? 'Streaming Now' : `Expected ${estDate}`,
            countdownLabel: daysLeft <= 0 ? 'Dropping Any Day' : `~${Math.max(1, Math.ceil(daysLeft / 7))} Weeks to OTT`,
            language: langMap[m.lang] || 'Hindi / English',
            genres: ['Theatrical Hit'],
            hook: m.overview || 'Major theatrical release heading to Indian OTT platforms.',
            whyWaitForIt: m.rating ? `Rated ★ ${m.rating} on TMDB during its Indian theatrical run.` : 'Trending Indian theatrical release.'
          };
        });
      }

      const enriched = await Promise.all(
        picks.map(async (p: any) => {
          const fromList = tmdbMovies.find(
            (m: any) => String(m.title || '').toLowerCase() === String(p.title || '').toLowerCase()
          );
          let poster = fromList?.poster || '';
          let tmdbLink = '';
          let runtime = '';
          if (!poster) {
            const info = await fetchTmdbIndiaInfo(p.title, p.year, 'movie').catch(() => ({} as any));
            poster = info.poster || '';
            tmdbLink = info.tmdbLink || '';
            runtime = info.runtime || '';
          }
          return {
            id: `theatre_${slugify(p.title)}_${p.year || ''}`,
            type: 'movie',
            title: p.title || '',
            year: String(p.year || fromList?.year || ''),
            theatricalDate: p.theatricalDate || fromList?.releaseDate || '',
            ott: p.expectedOtt || 'Check OTT',
            ottTag: 'Included',
            ottWindow: p.ottWindow || 'Expected Soon on OTT',
            countdownLabel: p.countdownLabel || 'OTT Soon',
            language: p.language || 'Hindi / English',
            genres: Array.isArray(p.genres) ? p.genres : [],
            runtime,
            hook: p.hook || fromList?.overview || '',
            whyWaitForIt: p.whyWaitForIt || '',
            poster,
            url: tmdbLink
          };
        })
      );

      const payload = { updatedAt: new Date().toISOString(), items: enriched };
      if (enriched.length) {
        await redis.set(cacheKey, JSON.stringify(payload), { ex: 86400 });
      }
      return NextResponse.json({ ok: true, cached: false, ...payload });
    }

    return NextResponse.json({ ok: false, error: 'Unknown GET action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const title = String(body.title || '').trim();
    const year = String(body.year || '').trim();
    const type = String(body.type || 'movie').trim();

    if (!title) {
      return NextResponse.json({ ok: false, error: 'Title is required' }, { status: 400 });
    }

    const redis = getRedis();
    const state = await loadState(redis);
    const slug = slugify(`${title}-${year}`);

    if (action === 'deepVerdict') {
      const cacheKey = `cinemate:insight:verdict:${slug}`;
      if (!body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (parsed?.matchScore) return NextResponse.json({ ok: true, cached: true, verdict: parsed });
        }
      }

      const prompt = [
        buildProfilePrompt(state),
        '',
        `TARGET TITLE: "${title}" (${year || 'N/A'}) [${type === 'series' ? 'Web Series' : 'Movie'}]`,
        body.ott ? `India OTT: ${body.ott}` : '',
        body.genres?.length ? `Genres: ${body.genres.join(', ')}` : '',
        body.hook ? `Synopsis: ${body.hook}` : '',
        '',
        'Task: Give a brutally honest, deeply personalized, SPOILER-FREE "Worth Your Time?" verdict for this exact user.',
        'Return ONLY a valid JSON object with keys:',
        '{',
        '  "matchScore": 55-99 integer based on their Watched Vault ratings & dealbreakers,',
        '  "matchLabel": "Core Taste Match" | "Strong Fit" | "Solid Weekend Pick" | "Mood-Dependent" | "Risky Pick",',
        '  "hookSpeed": "Instant Hook" | "Builds Fast (15-20m)" | "Slow Burn",',
        '  "endingPayoff": "Satisfying Payoff" | "Jaw-Dropping Twist" | "Emotional & Lingering" | "Open-Ended" | "Divisive Ending",',
        '  "bestWatchMode": "Short practical tip e.g. Late-Night Solo • Hindi Dubbed or Weekend Binge • Original + Subs",',
        '  "whyItFits": "2 sharp, personalized sentences connecting this title to their Watched Vault & taste profile without spoilers.",',
        '  "watchOut": "1 honest caveat (pacing, tone, language, or minor weakness) or \'No major dealbreakers for your profile.\'"',
        '}'
      ]
        .filter(Boolean)
        .join('\n');

      const raw = await callGemini({ parts: [{ text: prompt }], temperature: 0.4, jsonMode: true, model: 'gemini-4-carbon', thinkingBudget: 1024 });
      const verdict = parseJsonObject(raw);
      if (!verdict) {
        return NextResponse.json({ ok: false, error: 'Could not generate Deep Verdict right now.' }, { status: 500 });
      }
      await redis.set(cacheKey, JSON.stringify(verdict), { ex: 7 * 86400 });
      return NextResponse.json({ ok: true, cached: false, verdict });
    }

    if (action === 'postWatch') {
      const cacheKey = `cinemate:insight:postwatch:${slug}`;
      if (!body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (parsed?.endingExplained) return NextResponse.json({ ok: true, cached: true, deepDive: parsed });
        }
      }

      const prompt = [
        `The user HAS ALREADY FINISHED watching "${title}" (${year || 'N/A'}) [${type === 'series' ? 'Web Series' : 'Movie'}] and clicked "Ending Explained & Hidden Details" in their Watched Vault.`,
        'SPOILERS ARE EXPLICITLY ALLOWED AND EXPECTED. Give an insightful, cinema-lover post-watch breakdown.',
        'Return ONLY a valid JSON object with keys:',
        '{',
        '  "endingExplained": "Clear, insightful 3-5 sentence explanation of the ending, final twist, or thematic resolution.",',
        '  "hiddenDetails": ["3 to 4 crisp Easter eggs, foreshadowing clues, or subtle details most viewers miss on first watch"],',
        '  "realInspiration": "1-2 sentences on true-story roots, symbolism, or notable filmmaking trivia.",',
        '  "sequelStatus": "1 crisp sentence on whether a Season 2 / sequel is officially confirmed, rumored, or complete as a standalone story."',
        '}'
      ].join('\n');

      const raw = await callGemini({ parts: [{ text: prompt }], temperature: 0.45, jsonMode: true, model: 'gemini-4-carbon', thinkingBudget: 1024 });
      const deepDive = parseJsonObject(raw);
      if (!deepDive) {
        return NextResponse.json({ ok: false, error: 'Could not generate Post-Watch Deep Dive right now.' }, { status: 500 });
      }
      await redis.set(cacheKey, JSON.stringify(deepDive), { ex: 30 * 86400 });
      return NextResponse.json({ ok: true, cached: false, deepDive });
    }

    return NextResponse.json({ ok: false, error: 'Unknown POST action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
