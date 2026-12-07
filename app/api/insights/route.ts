import { NextRequest, NextResponse } from 'next/server';
import {
  getRedis,
  loadState,
  buildProfilePrompt,
  callGemini,
  getVertexConfigStatus,
  callGeminiEmbedding,
  cosineSimilarity,
  buildItemEmbeddingText,
  fetchTmdbIndiaInfo,
  callGeminiTTS,
  callGeminiImage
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

    if (action === 'vertexHealth') {
      const cfgStatus = getVertexConfigStatus();
      if (!cfgStatus.ok) {
        return NextResponse.json({ ok: false, vertexConfigured: false, reason: cfgStatus.reason });
      }
      try {
        const reply = await callGemini({
          parts: [{ text: 'Reply with only the word OK.' }],
          model: 'gemini-4-hydrogen',
          thinkingBudget: 512
        });
        return NextResponse.json({
          ok: true,
          vertexConfigured: true,
          project: cfgStatus.config?.project || '',
          sample: reply.slice(0, 40)
        });
      } catch (e: any) {
        return NextResponse.json({
          ok: false,
          vertexConfigured: true,
          project: cfgStatus.config?.project || '',
          error: String(e?.message || e)
        });
      }
    }

    if (action === 'dnaMatches') {
      const redis = getRedis();
      const [state, rawEmb] = await Promise.all([
        loadState(redis),
        redis.get('cinemate:embeddings:v1')
      ]);
      const embCache: Record<string, { vec: number[] }> =
        rawEmb ? (typeof rawEmb === 'string' ? JSON.parse(rawEmb) : rawEmb) : {};
      const watchlist: any[] = Array.isArray(state.watchlist) ? state.watchlist : [];
      const favs = watchlist.filter(
        (w) => w.status === 'Watched' && Number(w.rating || 0) >= 4.5 && embCache[w.id]?.vec
      );
      if (!favs.length) {
        return NextResponse.json({ ok: true, matches: {} });
      }
      const dim = embCache[favs[0].id].vec.length;
      const centroid = new Array(dim).fill(0);
      for (const f of favs) {
        const v = embCache[f.id].vec;
        for (let i = 0; i < dim; i++) centroid[i] += Number(v[i] || 0);
      }
      for (let i = 0; i < dim; i++) centroid[i] /= favs.length;

      const matches: Record<string, number> = {};
      for (const item of watchlist) {
        const v = embCache[item.id]?.vec;
        if (!v) continue;
        const sim = cosineSimilarity(v, centroid);
        // Map typical embedding cosine range [0.45, 0.85] -> [65, 99]%
        const pct = Math.max(60, Math.min(99, Math.round(55 + (sim - 0.35) * 95)));
        matches[item.id] = pct;
      }
      return NextResponse.json({ ok: true, matches });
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

    // Phase 3: Radio CineMate — 60s Spoken Weekend Briefing (cached 12h)
    if (action === 'radioBriefing') {
      const redis = getRedis();
      const cacheKey = 'cinemate:radio:briefing:v1';
      if (!body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (parsed?.audioBase64 && parsed?.script) {
            return NextResponse.json({ ok: true, cached: true, ...parsed });
          }
        }
      }

      const state = await loadState(redis);
      const watchlist: any[] = Array.isArray(state.watchlist) ? state.watchlist : [];
      const recommended: any[] = Array.isArray(state.recommended) ? state.recommended : [];
      const toWatch = watchlist
        .filter((w) => w.section !== 'future' && (w.status || 'To Watch') === 'To Watch')
        .slice(0, 8)
        .map((w) => `${w.title} (${w.ott || 'OTT'})`);
      const picks = recommended.slice(0, 5).map((r) => `${r.title} (${r.ott || 'OTT'})`);
      const shifts = watchlist
        .filter((w) => w.ottShiftAlert)
        .slice(0, 4)
        .map((w) => `${w.title}: ${w.ottShiftAlert}`);

      const scriptPrompt = [
        'Write a crisp, charismatic 45-to-60 second spoken radio briefing (~110-135 words) for "Radio CineMate", a private cinema club in India.',
        'Use natural spoken English with warm, late-night FM cinema host energy—NO markdown, NO bullet points, NO stage directions, NO asterisks.',
        `User To-Watch highlights: ${toWatch.join(', ') || 'Queue ready for new picks'}.`,
        `Fresh Cinepicks: ${picks.join(', ') || 'None queued yet'}.`,
        shifts.length ? `OTT Radar alerts: ${shifts.join('; ')}.` : '',
        'Include 1 quick spoiler-free tonight recommendation and 1 weekend binge highlight. Keep it effortless and stylish.'
      ]
        .filter(Boolean)
        .join('\n');

      const script = (
        await callGemini({
          parts: [{ text: scriptPrompt }],
          temperature: 0.65,
          model: 'gemini-4-hydrogen',
          thinkingBudget: 256
        })
      )
        .replace(/[*#_`]/g, '')
        .trim();

      const audio = await callGeminiTTS({
        text: script,
        style: 'warm, charismatic late-night FM cinema concierge, relaxed and polished',
        voice: 'Charon'
      });

      const payload = {
        script,
        audioBase64: audio.base64,
        mimeType: audio.mimeType,
        generatedAt: new Date().toISOString()
      };
      await redis.set(cacheKey, JSON.stringify(payload), { ex: 12 * 3600 });
      return NextResponse.json({ ok: true, cached: false, ...payload });
    }

    // Phase 3: On-Demand TTS for Previously On Recaps & Curator Replies
    if (action === 'ttsSpeak') {
      const redis = getRedis();
      const text = String(body.text || '').replace(/[*#_`]/g, '').trim();
      if (!text) {
        return NextResponse.json({ ok: false, error: 'Missing text to speak.' }, { status: 400 });
      }
      const cacheKey = body.cacheKey ? `cinemate:tts:${slugify(String(body.cacheKey))}` : '';
      if (cacheKey && !body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (parsed?.audioBase64) return NextResponse.json({ ok: true, cached: true, ...parsed });
        }
      }
      const audio = await callGeminiTTS({
        text: text.slice(0, 2800),
        style: String(body.style || 'crisp, cinematic narrator, warm and clear'),
        voice: String(body.voice || 'Charon')
      });
      const payload = { audioBase64: audio.base64, mimeType: audio.mimeType };
      if (cacheKey) {
        await redis.set(cacheKey, JSON.stringify(payload), { ex: 7 * 86400 });
      }
      return NextResponse.json({ ok: true, cached: false, ...payload });
    }


    // CineMate Wrapped: AI-Crafted Luxury Cinema Persona (cached 7d)
    if (action === 'wrappedPersona') {
      const redis = getRedis();
      const topTitles = Array.isArray(body.topTitles) ? body.topTitles.slice(0, 5) : [];
      const topGenres = Array.isArray(body.topGenres) ? body.topGenres.slice(0, 3) : [];
      const crownJewel = String(body.crownJewel || '').trim();
      const avgRating = String(body.avgRating || '').trim();
      const cacheKey = `cinemate:wrapped:persona:v1:${slugify([crownJewel, ...topGenres, ...topTitles.slice(0, 2)].join('-')) || 'default'}`;

      if (!body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (parsed?.personaTitle) return NextResponse.json({ ok: true, cached: true, persona: parsed });
        }
      }

      const prompt = [
        'Craft an evocative, bespoke Private Cinema Club persona for a discerning viewer’s CineMate Wrapped.',
        `Crown Jewel (#1 Favourite): ${crownJewel || 'N/A'}`,
        `Top Loved Titles: ${topTitles.join(', ') || 'N/A'}`,
        `Signature Genres: ${topGenres.join(', ') || 'N/A'}`,
        `Average Rating: ${avgRating || 'N/A'}`,
        'Return ONLY valid JSON:',
        '{',
        '  "personaTitle": "2-4 word editorial luxury archetype (e.g. The Velvet Tactician, The Midnight Dramaturge, The Noir Connoisseur — never cheesy)",',
        '  "personaTagline": "1 crisp, deeply specific sentence (max 22 words) referencing their real taste pattern and Crown Jewel craft — zero generic clichés.",',
        '  "signatureNote": "1 ultra-short editorial stamp (max 10 words)"',
        '}'
      ].join('\n');

      const raw = await callGemini({
        parts: [{ text: prompt }],
        temperature: 0.55,
        jsonMode: true,
        model: 'gemini-4-neon',
        thinkingBudget: 512
      });
      const persona = parseJsonObject(raw);
      if (!persona?.personaTitle) {
        return NextResponse.json({ ok: false, error: 'Could not craft Wrapped Persona.' }, { status: 500 });
      }
      await redis.set(cacheKey, JSON.stringify(persona), { ex: 7 * 86400 });
      return NextResponse.json({ ok: true, cached: false, persona });
    }

    // Phase 3: Bespoke Editorial Wrapped Poster (Nano Banana 2)
    if (action === 'wrappedPoster') {
      const redis = getRedis();
      const topTitles = Array.isArray(body.topTitles) ? body.topTitles.slice(0, 4) : [];
      const topGenres = Array.isArray(body.topGenres) ? body.topGenres.slice(0, 3) : [];
      const personaTitle = String(body.personaTitle || 'The Obsidian Auteur').trim();
      const cacheSlug = slugify([personaTitle, ...topTitles].join('-')) || 'default';
      const cacheKey = `cinemate:wrapped:poster:${cacheSlug}`;

      if (!body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (parsed?.imageBase64) return NextResponse.json({ ok: true, cached: true, ...parsed });
        }
      }

      const posterPrompt = [
        'Luxury editorial cinema poster for a private velvet screening club ("CineMate Wrapped"), vertical 9:16 composition.',
        'Palette: deep obsidian black (#07090F), brushed 24k champagne gold (#D4AF37), subtle emerald shadow (#0C261E), warm tungsten rim light.',
        `Visual mood & motifs inspired by ${topGenres.join(', ') || 'noir thriller and prestige drama'} cinema, subtly evoking iconic visual elements from ${topTitles.join(', ') || 'modern prestige films'} without copying faces or copyrighted logos.`,
        `Minimalist Art-Deco geometric framing, vintage 35mm anamorphic lens flare, velvet curtains, golden light beam, zero cluttered paragraphs of text—only a refined gold title emblem reading "CINEMATE" at the top and "${personaTitle.toUpperCase()}" subtly engraved at the bottom.`
      ].join(' ');

      const img = await callGeminiImage({
        prompt: posterPrompt,
        aspectRatio: '9:16',
        imageSize: '1K'
      });

      const payload = {
        imageBase64: img.base64,
        mimeType: img.mimeType,
        model: img.model
      };
      await redis.set(cacheKey, JSON.stringify(payload), { ex: 7 * 86400 });
      return NextResponse.json({ ok: true, cached: false, ...payload });
    }

    const title = String(body.title || '').trim();
    const year = String(body.year || '').trim();
    const type = String(body.type || 'movie').trim();

    if (action === 'vibeSearch') {
      const query = String(body.query || '').trim();
      const scope = String(body.scope || 'all');
      if (!query) {
        return NextResponse.json({ ok: false, error: 'Search query is required' }, { status: 400 });
      }
      const redis = getRedis();
      const [state, rawEmb] = await Promise.all([
        loadState(redis),
        redis.get('cinemate:embeddings:v1')
      ]);
      const embCache: Record<string, { textHash: string; vec: number[] }> =
        rawEmb ? (typeof rawEmb === 'string' ? JSON.parse(rawEmb) : rawEmb) : {};
      const watchlist: any[] = Array.isArray(state.watchlist) ? state.watchlist : [];
      const pool = watchlist.filter((w) => {
        if (scope === 'watched') return w.status === 'Watched';
        if (scope === 'active') return (w.status || 'To Watch') !== 'Watched' && w.section !== 'future';
        return true;
      });

      // Lazily embed uncached items in batches of 10 (max 30 per call to stay well within timeout)
      const missing: Array<{ item: any; text: string; hash: string }> = [];
      for (const item of pool) {
        const text = buildItemEmbeddingText(item);
        const hash = `${text.length}:${text.slice(0, 48)}`;
        if (!embCache[item.id]?.vec || embCache[item.id]?.textHash !== hash) {
          missing.push({ item, text, hash });
        }
      }
      let cacheDirty = false;
      for (let i = 0; i < Math.min(missing.length, 30); i += 10) {
        const batch = missing.slice(i, i + 10);
        const vecs = await Promise.all(
          batch.map((b) => callGeminiEmbedding(b.text, { taskType: 'RETRIEVAL_DOCUMENT', dimensionality: 768 }))
        );
        batch.forEach((b, idx) => {
          if (Array.isArray(vecs[idx]) && vecs[idx]!.length) {
            embCache[b.item.id] = { textHash: b.hash, vec: vecs[idx]! };
            cacheDirty = true;
          }
        });
      }
      if (cacheDirty) {
        await redis.set('cinemate:embeddings:v1', JSON.stringify(embCache));
      }

      const qVec = await callGeminiEmbedding(query, { taskType: 'RETRIEVAL_QUERY', dimensionality: 768 });
      if (!qVec) {
        return NextResponse.json({ ok: false, error: 'Could not generate Vibe Search embedding.' }, { status: 500 });
      }

      // Compute Taste DNA centroid from 4.5+ Watched favorites
      const favs = watchlist.filter(
        (w) => w.status === 'Watched' && Number(w.rating || 0) >= 4.5 && embCache[w.id]?.vec
      );
      let centroid: number[] | null = null;
      if (favs.length) {
        const dim = qVec.length;
        centroid = new Array(dim).fill(0);
        for (const f of favs) {
          const v = embCache[f.id].vec;
          for (let i = 0; i < dim; i++) centroid[i] += Number(v[i] || 0);
        }
        for (let i = 0; i < dim; i++) centroid[i] /= favs.length;
      }

      const matches = pool
        .map((item) => {
          const v = embCache[item.id]?.vec;
          if (!v) return null;
          const sim = cosineSimilarity(qVec, v);
          const vibePct = Math.max(50, Math.min(99, Math.round(52 + (sim - 0.32) * 95)));
          const dnaPct = centroid
            ? Math.max(60, Math.min(99, Math.round(55 + (cosineSimilarity(v, centroid) - 0.35) * 95)))
            : undefined;
          return { id: item.id, score: sim, vibePct, dnaPct };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.score - a.score)
        .slice(0, 15);

      return NextResponse.json({ ok: true, matches });
    }

    if (!title) {
      return NextResponse.json({ ok: false, error: 'Title is required' }, { status: 400 });
    }

    const redis = getRedis();
    const state = await loadState(redis);
    const slug = slugify(`${title}-${year}`);

    if (action === 'deepVerdict') {
      const cacheKey = `cinemate:insight:verdict:v2:${slug}`;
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
        'Task: Act as an elite film critic who knows this exact viewer’s Watched Vault. Give a brutally honest, hyper-specific, SPOILER-FREE "Worth Your Time?" verdict for THIS exact title.',
        'STRICT QUALITY RULES:',
        '- NEVER write generic filler ("gripping watch", "worth your time", "matches your taste", "great performances", "must-watch", "edge of your seat").',
        '- Name specific craft elements of THIS title (exact storytelling style, tone, pacing rhythm, screenplay/direction strength, or Hindi dub/audio note).',
        '- Directly connect it to 1–2 concrete 4.5★–5.0★ titles from their Watched Vault (explaining how it compares or contrasts).',
        '- Be honest about real flaws in watchOut (slow first 20 mins, weak finale, uneven second half, heavy gore, etc.)—do not rubber-stamp everything.',
        'Return ONLY a valid JSON object with keys:',
        '{',
        '  "matchScore": 55-99 integer honestly calibrated to their Watched Vault & dealbreakers,',
        '  "matchLabel": "Core Taste Match" | "Strong Fit" | "Solid Weekend Pick" | "Mood-Dependent" | "Risky Pick",',
        '  "hookSpeed": "Instant Hook" | "Builds Fast (15-20m)" | "Slow Burn",',
        '  "endingPayoff": "Satisfying Payoff" | "Jaw-Dropping Twist" | "Emotional & Lingering" | "Open-Ended" | "Divisive Ending",',
        '  "bestWatchMode": "Short practical tip e.g. Late-Night Solo • Hindi Dubbed or Weekend Binge • Original + Subs",',
        '  "whyItFits": "2 razor-sharp, title-specific sentences citing real craft/tone elements and a concrete Watched Vault comparison without spoilers.",',
        '  "watchOut": "1 candid, specific caveat about this exact title (pacing dip, tonal shift, subplot drag, etc.) or a genuine reason it holds up cleanly."',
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

    if (action === 'seasonRecap') {
      const seasonLabel = String(body.seasonLabel || 'prior seasons').trim();
      const cacheKey = `cinemate:insight:recap:${slug}:${slugify(seasonLabel)}`;
      if (!body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (parsed?.recapSummary) return NextResponse.json({ ok: true, cached: true, recap: parsed });
        }
      }
      const prompt = [
        `Create a crisp, SPOILER-FREE-FOR-NEW-SEASONS "Previously On..." refresher for "${title}" (${year || 'N/A'}) covering ${seasonLabel}.`,
        'Do NOT spoil any unreleased or upcoming season. Focus on key characters, stakes, and where the story left off.',
        'Return ONLY a valid JSON object with keys:',
        '{',
        '  "recappedUpTo": "e.g. Seasons 1–2 Refresher",',
        '  "recapSummary": "3-4 engaging sentences catching the viewer up on the core plot and ending cliffhanger/status.",',
        '  "keyCharacters": ["3-4 brief character reminders: Name — role/status"],',
        '  "unresolvedThreads": ["2-3 lingering questions heading into the next chapter"]',
        '}'
      ].join('\n');
      const raw = await callGemini({
        parts: [{ text: prompt }],
        temperature: 0.35,
        jsonMode: true,
        model: 'gemini-4-neon',
        thinkingBudget: 1024
      });
      const recap = parseJsonObject(raw);
      if (!recap) {
        return NextResponse.json({ ok: false, error: 'Could not generate Season Recap.' }, { status: 500 });
      }
      await redis.set(cacheKey, JSON.stringify(recap), { ex: 30 * 86400 });
      return NextResponse.json({ ok: true, cached: false, recap });
    }

    if (action === 'universeGraph') {
      const cacheKey = `cinemate:insight:universe:v2:${slug}`;
      if (!body.force) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
          if (Array.isArray(parsed?.nodes)) return NextResponse.json({ ok: true, cached: true, universe: parsed });
        }
      }
      const prompt = [
        `Map the connected cinematic/TV universe, prequels, sequels, spin-offs, or anthology installments for "${title}" (${year || 'N/A'}) [${type === 'series' ? 'Web Series' : 'Movie'}] with India OTT platforms, STRICTLY arranged in the best "HOW TO WATCH" order for a viewer.`,
        'CRITICAL ORDERING RULES:',
        '1. Sort "nodes" strictly in the recommended viewing sequence (order: 1, 2, 3, ...) from first watch to last watch — NEVER random or alphabetical.',
        '2. Choose the genuinely best "orderMode" for this universe: "Release Order" (best for spoiler-free twists/post-credits like LCU, YRF Spy Universe, Raj & DK Spyverse, MCU), "Chronological Order" (best when story timeline order is superior), or "Recommended Watch Order" (hybrid essential order).',
        '3. Use EXACT official full titles with subtitles verified via live Google Search (e.g., Dhurandhar: The Revenge, never Dhurandhar 2).',
        '4. Set "stepLabel" on each node: "Start Here" for #1, "Watch Next" for core sequels/entries, "Optional Spin-Off" for skippable side stories, or "Upcoming" for unreleased entries.',
        '5. If truly standalone with no connected titles, return a 1-node array with this title, universeName "Standalone", orderMode "Standalone", and a crisp watchOrderTip.',
        'Return ONLY a valid JSON object with keys:',
        '{',
        '  "universeName": "Name of Universe / Franchise or Standalone",',
        '  "orderMode": "Release Order" | "Chronological Order" | "Recommended Watch Order" | "Standalone",',
        '  "watchOrderTip": "1 crisp sentence explaining WHY this exact watch order works best",',
        '  "nodes": [',
        '    {"order": 1, "stepLabel": "Start Here"|"Watch Next"|"Optional Spin-Off"|"Upcoming", "title": "", "year": "", "type": "movie"|"series", "relation": "Original"|"Prequel"|"Sequel"|"Spin-Off"|"Shared Universe"|"Anthology", "ott": "Prime Video / Netflix / etc.", "note": "1 short line on how it connects in the watch order"}',
        '  ]',
        '}'
      ].join('\n');
      const raw = await callGemini({
        parts: [{ text: prompt }],
        temperature: 0.3,
        jsonMode: true,
        model: 'gemini-4-neon',
        useSearch: true,
        thinkingBudget: 1024
      });
      const universe = parseJsonObject(raw);
      if (!universe || !Array.isArray(universe.nodes)) {
        return NextResponse.json({ ok: false, error: 'Could not map Connected Universe.' }, { status: 500 });
      }
      // Guarantee strict numeric "How to Watch" ordering
      universe.nodes = [...universe.nodes]
        .sort((a: any, b: any) => (Number(a?.order) || 999) - (Number(b?.order) || 999))
        .map((n: any, idx: number) => ({
          ...n,
          order: idx + 1,
          stepLabel: n?.stepLabel || (idx === 0 ? 'Start Here' : 'Watch Next')
        }));
      if (!universe.orderMode) {
        universe.orderMode = universe.nodes.length <= 1 ? 'Standalone' : 'Recommended Watch Order';
      }
      await redis.set(cacheKey, JSON.stringify(universe), { ex: 30 * 86400 });
      return NextResponse.json({ ok: true, cached: false, universe });
    }

    return NextResponse.json({ ok: false, error: 'Unknown POST action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
