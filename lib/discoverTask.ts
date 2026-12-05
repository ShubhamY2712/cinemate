import {
  loadState,
  saveState,
  buildProfilePrompt,
  callGemini,
  fetchTmdbIndiaInfo,
  fetchTmdbIndiaLiveCatalog
} from './curator.js';

export async function runDiscoveryTask(redis: any) {
  const state = await loadState(redis);
  const existingTitles = new Set(
    [...state.watchlist, ...state.recommended, ...state.dismissed].map((x: any) =>
      String(x.title || '').toLowerCase().trim()
    )
  );

  const liveCatalog = await fetchTmdbIndiaLiveCatalog(existingTitles);
  const catalogBlock = liveCatalog.length
    ? `LIVE VERIFIED TMDB INDIA OTT CATALOG (active Indian providers, Sci-Fi & Horror excluded):\n` +
      liveCatalog
        .map(
          (c: any) =>
            `- ${c.title} (${c.year}) [${c.type}, lang=${c.lang}, TMDB ${c.rating}]: ${c.overview}`
        )
        .join('\n')
    : '';

  const prompt = [
    buildProfilePrompt(state),
    '',
    catalogBlock,
    '',
    'Task: Pick 3 standout titles for India matching this profile (preferring the live verified TMDB India catalog above where relevant, plus 1 underrated hidden gem):',
    '1) Trending on Instagram Reels/Reddit/India Top 10',
    '2) Recent New Release, Upcoming OTT Release, or Major Theatrical → India OTT Release (use badge "Theatre → OTT" + expected releaseDate)',
    '3) Underrated Hidden Gem',
    'Return ONLY a valid JSON array of 3 objects with keys:',
    'type ("movie"|"series"), title, year, summary (rich 3-5 sentence spoiler-free storyline & setup covering world, main characters, central conflict, stakes, and tone so the reader clearly understands what the title is about—do not cap at 2 lines), genres (array of strings),',
    'setting (e.g. "Solo / Weekend"), language, ott, ottTag ("Included"|"Rent"), runtime, finalBossReason,',
    'badge ("Trending"|"New Release"|"Upcoming"|"Theatre → OTT"|"Hidden Gem"), url (official OTT link), releaseDate (YYYY-MM-DD if upcoming/recent, else "").'
  ].join('\n');

  const rawText = await callGemini({ parts: [{ text: prompt }], temperature: 0.5 });
  const match = rawText.match(/\[[\s\S]*\]/);
  if (!match) return { added: 0 };
  const picks = JSON.parse(match[0]);

  let added = 0;
  for (const p of picks) {
    const clean = String(p.title || '').toLowerCase().trim();
    if (!clean || existingTitles.has(clean)) continue;
    existingTitles.add(clean);
    const id = 'rec_' + Math.random().toString(36).slice(2, 10);
    const tmdb = await fetchTmdbIndiaInfo(p.title, p.year, p.type);
    state.recommended.push({
      id,
      type: p.type || 'movie',
      title: p.title || '',
      year: String(p.year || ''),
      summary: p.summary || '',
      genres: Array.isArray(p.genres) ? p.genres : [],
      setting: p.setting || 'Solo Watch',
      language: p.language || 'English',
      ott: tmdb.ott || p.ott || 'Netflix',
      ottTag: tmdb.ottTag || p.ottTag || 'Included',
      runtime: p.runtime || '',
      finalBossReason: p.finalBossReason || '',
      badge: p.badge || 'Recommended',
      poster: tmdb.poster || '',
      backdrop: tmdb.backdrop || '',
      trailerKey: tmdb.trailerKey || '',
      voteAverage: tmdb.voteAverage || '',
      cast: tmdb.cast || [],
      url: p.url || tmdb.tmdbLink || '',
      releaseDate: p.releaseDate || '',
      createdAt: new Date().toISOString()
    });
    added++;
  }
  state.lastDiscoveryAt = new Date().toISOString();
  await saveState(redis, state);
  return { added };
}
