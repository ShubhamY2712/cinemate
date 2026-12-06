import {
  loadState,
  saveState,
  buildProfilePrompt,
  callGemini,
  fetchTmdbIndiaInfo,
  fetchTmdbIndiaLiveCatalog
} from './curator.js';
import { sendPushToAll } from './pushNotify';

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
    'mood (array of 1-2 genuine matching moods, preferring user approved moods like Light & Feel-Good, Romantic / Heartwarming, Mind-Bending / Smart, Dark & Gritty, Emotional / Tearjerker, Laugh-Out-Loud Comedy, Cozy / Comfort Watch, Epic / High-Scale, Slow-Burn / Atmospheric, Fast-Paced / Bingeable, Nostalgic — never use Solo or Date Night or Holiday), language, ott, ottTag ("Included"|"Rent"), runtime, finalBossReason,',
    'badge ("Trending"|"New Release"|"Upcoming"|"Theatre → OTT"|"Hidden Gem"), url (official OTT link), releaseDate (YYYY-MM-DD if upcoming/recent, else "").'
  ].join('\n');

  let added = 0;
  let discoverError = '';
  const newlyAddedTitles: string[] = [];

  try {
    const rawText = await callGemini({ parts: [{ text: prompt }], temperature: 0.5, jsonMode: true });
    let picks: any[] = [];
    try {
      const direct = JSON.parse(rawText);
      if (Array.isArray(direct)) picks = direct;
      else if (Array.isArray(direct?.picks)) picks = direct.picks;
      else if (Array.isArray(direct?.items)) picks = direct.items;
      else if (Array.isArray(direct?.recommendations)) picks = direct.recommendations;
    } catch {
      const match = rawText.match(/\[[\s\S]*\]/);
      if (match) picks = JSON.parse(match[0]);
    }
    if (picks.length) {
      for (const p of picks) {
        const clean = String(p.title || '').toLowerCase().trim();
        if (!clean || existingTitles.has(clean)) continue;
        existingTitles.add(clean);
        const id = 'rec_' + Math.random().toString(36).slice(2, 10);
        const tmdb = await fetchTmdbIndiaInfo(p.title, p.year, p.type);
        const title = p.title || '';
        state.recommended.push({
          id,
          type: p.type || 'movie',
          title,
          year: String(p.year || ''),
          summary: p.summary || '',
          genres: Array.isArray(p.genres) ? p.genres : [],
          mood: Array.isArray(p.mood) ? p.mood : p.mood ? [String(p.mood)] : [],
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
        if (title) newlyAddedTitles.push(title);
      }
    }
  } catch (err: any) {
    discoverError = String(err?.message || err || 'Discovery failed');
    // Continue so live OTT & returning-season push alerts still run
  }

  // 1. Push notification for new Recommended picks
  if (added > 0) {
    try {
      await sendPushToAll(redis, {
        title: added === 1 ? '✨ New Cinepick on CineMate' : `✨ ${added} New Cinepicks Ready`,
        body: `${newlyAddedTitles.slice(0, 3).join(', ')} — ready to review in Cinepicks.`,
        url: '/?tab=recommended',
        tag: 'cinemate-recommended'
      });
    } catch {}
  }

  // 2. Push notification for Upcoming & New Releases going live ("Streaming Now")
  const notifiedLiveIds: string[] = Array.isArray(state.notifiedLiveIds) ? [...state.notifiedLiveIds] : [];
  const notifiedLiveSet = new Set(notifiedLiveIds);
  const newlyLive: Array<{ title: string; ott: string }> = [];

  const liveCandidates = [
    ...(state.watchlist || []).filter((x: any) => x.status !== 'Watched'),
    ...(state.recommended || [])
  ];
  for (const item of liveCandidates) {
    if (!item.releaseDate) continue;
    const dt = new Date(item.releaseDate);
    if (isNaN(dt.getTime())) continue;
    const diffDays = Math.ceil((dt.getTime() - Date.now()) / 86400000);
    if (diffDays <= 0 && diffDays >= -2) {
      const key = `${String(item.title || '').toLowerCase().trim()}:${item.releaseDate}`;
      if (!notifiedLiveSet.has(key)) {
        notifiedLiveSet.add(key);
        notifiedLiveIds.push(key);
        newlyLive.push({ title: item.title, ott: item.ott || 'OTT' });
      }
    }
  }
  state.notifiedLiveIds = notifiedLiveIds.slice(-200);

  if (newlyLive.length > 0) {
    try {
      await sendPushToAll(redis, {
        title:
          newlyLive.length === 1
            ? `🎬 Streaming Now: ${newlyLive[0].title}`
            : `🎬 ${newlyLive.length} Titles Now Live on OTT!`,
        body:
          newlyLive.length === 1
            ? `Now live on ${newlyLive[0].ott}. Open Cinebell to start watching.`
            : newlyLive.slice(0, 3).map((x) => `${x.title} (${x.ott})`).join(' • '),
        url: '/?tab=cinebell',
        tag: 'cinemate-live-ott'
      });
    } catch {}
  }

  // 3. Push notification for Returning-Season alerts on Watched Vault series
  const notifiedSeasonIds: string[] = Array.isArray(state.notifiedSeasonIds) ? [...state.notifiedSeasonIds] : [];
  const notifiedSeasonSet = new Set(notifiedSeasonIds);
  const newSeasons: Array<{ title: string; alert: string }> = [];

  for (const item of state.watchlist || []) {
    if (item.status === 'Watched' && item.nextSeasonAlert) {
      const key = `${item.id || item.title}:${item.nextSeasonAlert}`;
      if (!notifiedSeasonSet.has(key)) {
        notifiedSeasonSet.add(key);
        notifiedSeasonIds.push(key);
        newSeasons.push({ title: item.title, alert: item.nextSeasonAlert });
      }
    }
  }
  state.notifiedSeasonIds = notifiedSeasonIds.slice(-200);

  if (newSeasons.length > 0) {
    try {
      await sendPushToAll(redis, {
        title:
          newSeasons.length === 1
            ? `📺 Returning Season: ${newSeasons[0].title}`
            : `📺 ${newSeasons.length} Returning-Season Alerts`,
        body: newSeasons.slice(0, 2).map((x) => `${x.title}: ${x.alert}`).join(' • '),
        url: '/?tab=cinebell',
        tag: 'cinemate-season-alert'
      });
    } catch {}
  }

  const isQuotaError = /quota|resource_exhausted|rate limit|429/i.test(discoverError);
  if (isQuotaError && added === 0) {
    state.pendingDiscoveryRetry = true;
    state.pendingDiscoveryLastAttemptAt = new Date().toISOString();
  } else {
    state.pendingDiscoveryRetry = false;
    state.pendingDiscoveryLastAttemptAt = null;
    state.lastDiscoveryAt = new Date().toISOString();
  }
  await saveState(redis, state);
  return {
    added,
    newlyLive: newlyLive.length,
    newSeasons: newSeasons.length,
    pendingRetry: Boolean(state.pendingDiscoveryRetry),
    ...(discoverError ? { discoverError } : {})
  };
}
