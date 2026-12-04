import { getRedis, loadState, saveState, buildProfilePrompt, callGemini, fetchTmdbIndiaInfo } from './_lib/curator.js';

export async function runDiscoveryTask(redis) {
  const state = await loadState(redis);
  const existingTitles = new Set(
    [...state.watchlist, ...state.recommended, ...state.dismissed].map(x => String(x.title || '').toLowerCase().trim())
  );

  const prompt = [
    buildProfilePrompt(state),
    '',
    'Task: Use Google Search to find 3 verified picks in India matching this profile (streaming now OR upcoming/releasing soon on their active OTTs):',
    '1) Trending on Instagram Reels/Reddit/India Top 10',
    '2) Recent New Release or Upcoming OTT Release',
    '3) Underrated Hidden Gem',
    'Return ONLY a valid JSON array of 3 objects with keys:',
    'type ("movie"|"series"), title, year, summary (2-sentence spoiler-free plot), genres (array of strings),',
    'setting (e.g. "Solo / Weekend"), language, ott, ottTag ("Included"|"Rent"), runtime, finalBossReason,',
    'badge ("Trending"|"New Release"|"Upcoming"|"Hidden Gem"), url (official OTT link), releaseDate (YYYY-MM-DD if upcoming/recent, else "").'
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

export default async function handler(req, res) {
  try {
    const authHeader = req.headers.authorization || '';
    if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
    const redis = getRedis();
    const result = await runDiscoveryTask(redis);
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
}
