import {
  loadState,
  saveState,
  buildProfilePrompt,
  callGemini,
  fetchTmdbIndiaInfo,
  fetchTmdbIndiaLiveCatalog
} from './curator.js';
import { sendPushToAll } from './pushNotify';

async function tmdbGetJson(url: string) {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}

function formatMonthYear(dateStr?: string): string {
  if (!dateStr) return '';
  const dt = new Date(dateStr);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

// Live TMDB scanner for Watched Vault & Favourites: detects Returning Seasons (TV) and Upcoming Sequels (Movies)
async function scanNextChaptersForWatched(state: any) {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return;

  const watchlist: any[] = Array.isArray(state.watchlist) ? state.watchlist : [];
  const watched = watchlist.filter((x) => x.status === 'Watched');
  if (!watched.length) return;

  const trackedTitles = new Set(
    watchlist.map((x) => String(x.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase())
  );
  const now = Date.now();

  const scanOne = async (item: any) => {
    const cleanTitle = String(item.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
    if (!cleanTitle) return;
    try {
      if (item.type === 'series') {
        const search = await tmdbGetJson(
          `https://api.themoviedb.org/3/search/tv?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(cleanTitle)}`
        );
        const match = (search?.results || [])[0];
        if (!match?.id) return;
        const details = await tmdbGetJson(
          `https://api.themoviedb.org/3/tv/${match.id}?api_key=${encodeURIComponent(apiKey)}`
        );
        if (!details) return;

        const nextEp = details.next_episode_to_air;
        const seasons: any[] = Array.isArray(details.seasons) ? details.seasons : [];
        const futureSeason = seasons.find((s) => {
          if (!s?.air_date || (s.season_number || 0) <= 0) return false;
          const t = new Date(s.air_date).getTime();
          return !isNaN(t) && t >= now - 7 * 86400000;
        });

        if (nextEp?.air_date) {
          const epTime = new Date(nextEp.air_date).getTime();
          const diffDays = Math.ceil((epTime - now) / 86400000);
          const isLive = diffDays <= 0 && diffDays >= -7;
          const sNum = nextEp.season_number || details.number_of_seasons || 2;
          const dateTag = formatMonthYear(nextEp.air_date);
          const label = isLive
            ? `Season ${sNum} Now Live on ${item.ott || 'OTT'}`
            : `Season ${sNum} • Premieres ${dateTag || nextEp.air_date}`;
          item.nextSeasonAlert = label;
          item.nextChapter = {
            kind: 'season',
            title: `${cleanTitle} — Season ${sNum}`,
            label,
            releaseDate: nextEp.air_date,
            isLive,
            poster: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : item.poster || '',
            ott: item.ott || 'OTT'
          };
        } else if (futureSeason) {
          const fTime = new Date(futureSeason.air_date).getTime();
          const diffDays = Math.ceil((fTime - now) / 86400000);
          const isLive = diffDays <= 0 && diffDays >= -7;
          const sNum = futureSeason.season_number || (details.number_of_seasons || 1) + 1;
          const label = isLive
            ? `Season ${sNum} Now Live on ${item.ott || 'OTT'}`
            : `Season ${sNum} • Expected ${formatMonthYear(futureSeason.air_date)}`;
          item.nextSeasonAlert = label;
          item.nextChapter = {
            kind: 'season',
            title: `${cleanTitle} — Season ${sNum}`,
            label,
            releaseDate: futureSeason.air_date,
            isLive,
            poster: futureSeason.poster_path
              ? `https://image.tmdb.org/t/p/w500${futureSeason.poster_path}`
              : item.poster || '',
            ott: item.ott || 'OTT'
          };
        } else if (['Returning Series', 'In Production', 'Planned'].includes(String(details.status || ''))) {
          const nextNum = (Number(details.number_of_seasons) || 1) + 1;
          const label = `Season ${nextNum} Confirmed (${details.status})`;
          item.nextSeasonAlert = label;
          item.nextChapter = {
            kind: 'season',
            title: `${cleanTitle} — Season ${nextNum}`,
            label,
            releaseDate: '',
            isLive: false,
            poster: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : item.poster || '',
            ott: item.ott || 'OTT'
          };
        }
      } else {
        const search = await tmdbGetJson(
          `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(cleanTitle)}`
        );
        const match = (search?.results || [])[0];
        if (!match?.id) return;
        const details = await tmdbGetJson(
          `https://api.themoviedb.org/3/movie/${match.id}?api_key=${encodeURIComponent(apiKey)}`
        );
        const colId = details?.belongs_to_collection?.id;
        if (!colId) return;

        const col = await tmdbGetJson(
          `https://api.themoviedb.org/3/collection/${colId}?api_key=${encodeURIComponent(apiKey)}`
        );
        const parts: any[] = Array.isArray(col?.parts) ? col.parts : [];
        const upcomingSequel = parts
          .filter((p) => {
            const pTitle = String(p.title || '').trim().toLowerCase();
            if (!pTitle || trackedTitles.has(pTitle)) return false;
            if (!p.release_date) return true; // Announced / in-production sequel
            const t = new Date(p.release_date).getTime();
            return !isNaN(t) && t >= now - 7 * 86400000;
          })
          .sort((a, b) => {
            const ta = a.release_date ? new Date(a.release_date).getTime() : Number.MAX_SAFE_INTEGER;
            const tb = b.release_date ? new Date(b.release_date).getTime() : Number.MAX_SAFE_INTEGER;
            return ta - tb;
          })[0];

        if (upcomingSequel) {
          const rDate = upcomingSequel.release_date || '';
          const diffDays = rDate ? Math.ceil((new Date(rDate).getTime() - now) / 86400000) : null;
          const isLive = diffDays !== null && diffDays <= 0 && diffDays >= -7;
          const label = isLive
            ? `Sequel Now Live: ${upcomingSequel.title}`
            : rDate
            ? `Upcoming Sequel: ${upcomingSequel.title} • ${formatMonthYear(rDate)}`
            : `Sequel Announced: ${upcomingSequel.title}`;
          item.nextSeasonAlert = label;
          item.nextChapter = {
            kind: 'sequel',
            title: upcomingSequel.title,
            label,
            releaseDate: rDate,
            isLive,
            poster: upcomingSequel.poster_path
              ? `https://image.tmdb.org/t/p/w500${upcomingSequel.poster_path}`
              : item.poster || '',
            ott: item.ott || 'OTT'
          };
        }
      }
    } catch {
      // Skip individual TMDB lookup errors cleanly
    }
  };

  for (let i = 0; i < watched.length; i += 6) {
    await Promise.all(watched.slice(i, i + 6).map(scanOne));
  }
}

export async function runNextChaptersScanOnly(redis: any) {
  const state = await loadState(redis);
  await scanNextChaptersForWatched(state);
  await saveState(redis, state);
  const chapters = (state.watchlist || [])
    .filter((x: any) => x.status === 'Watched' && (x.nextChapter?.label || x.nextSeasonAlert))
    .map((x: any) => ({
      title: x.title,
      chapterTitle: x.nextChapter?.title || x.title,
      kind: x.nextChapter?.kind || 'season',
      label: x.nextChapter?.label || x.nextSeasonAlert,
      releaseDate: x.nextChapter?.releaseDate || '',
      isLive: Boolean(x.nextChapter?.isLive),
      favorite: Boolean(x.favorite)
    }));
  return { count: chapters.length, chapters };
}

export async function runDiscoveryTask(redis: any) {
  const state = await loadState(redis);
  const existingTitles = new Set([
    ...(state.watchlist || []).map((x: any) => String(x.title || '').toLowerCase().trim()),
    ...(state.recommended || []).map((x: any) => String(x.title || '').toLowerCase().trim()),
    ...(state.dismissed || []).map((x: any) => String(x.title || '').toLowerCase().trim())
  ]);

  // Fetch live TMDB India catalog (Sci-Fi & Pure Horror already excluded) so picks are fresh and verified
  const liveCatalog = await fetchTmdbIndiaLiveCatalog();
  const catalogBlock = liveCatalog.length
    ? 'LIVE VERIFIED TMDB INDIA CATALOG (Sci-Fi & Pure Horror excluded):\n' +
      liveCatalog
        .slice(0, 20)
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
    // Continue so live OTT & Next Chapters push alerts still run
  }

  // Scan live TMDB for Next Chapters (Returning Seasons & Upcoming Sequels) across Watched Vault
  await scanNextChaptersForWatched(state);

  // PUSH 1: New Cinepicks Ready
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

  // PUSH 2 & 3: Streaming Now (First OTT Hit) & Premiere Calendar -> Goes Live (Approved Watchlist only, 7-day window)
  const notifiedLiveIds: string[] = Array.isArray(state.notifiedLiveIds) ? [...state.notifiedLiveIds] : [];
  const notifiedLiveSet = new Set(notifiedLiveIds);
  const newlyLive: Array<{ title: string; ott: string }> = [];

  const liveCandidates = (state.watchlist || []).filter((x: any) => x.status !== 'Watched');
  for (const item of liveCandidates) {
    if (!item.releaseDate) continue;
    const dt = new Date(item.releaseDate);
    if (isNaN(dt.getTime())) continue;
    const diffDays = Math.ceil((dt.getTime() - Date.now()) / 86400000);
    if (diffDays <= 0 && diffDays >= -7) {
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

  // PUSH 4 & 5: Next Chapters (Returning Seasons & Sequels) — Detected AND When Live on OTT
  const notifiedSeasonIds: string[] = Array.isArray(state.notifiedSeasonIds) ? [...state.notifiedSeasonIds] : [];
  const notifiedSeasonSet = new Set(notifiedSeasonIds);
  const newChaptersDetected: Array<{ title: string; alert: string }> = [];
  const newChaptersLive: Array<{ title: string; alert: string }> = [];

  for (const item of state.watchlist || []) {
    if (item.status !== 'Watched') continue;
    const alertText = item.nextChapter?.label || item.nextSeasonAlert;
    if (!alertText) continue;

    const isLive = Boolean(item.nextChapter?.isLive);
    const key = `${item.id || item.title}:${isLive ? 'live' : 'detected'}:${alertText}`;
    if (!notifiedSeasonSet.has(key)) {
      notifiedSeasonSet.add(key);
      notifiedSeasonIds.push(key);
      if (isLive) newChaptersLive.push({ title: item.title, alert: alertText });
      else newChaptersDetected.push({ title: item.title, alert: alertText });
    }
  }
  state.notifiedSeasonIds = notifiedSeasonIds.slice(-250);

  if (newChaptersDetected.length > 0) {
    try {
      await sendPushToAll(redis, {
        title:
          newChaptersDetected.length === 1
            ? `✨ Next Chapter Detected: ${newChaptersDetected[0].title}`
            : `✨ ${newChaptersDetected.length} New Seasons & Sequels Detected`,
        body: newChaptersDetected.slice(0, 2).map((x) => `${x.title}: ${x.alert}`).join(' • '),
        url: '/?tab=cinebell',
        tag: 'cinemate-next-chapters-detected'
      });
    } catch {}
  }

  if (newChaptersLive.length > 0) {
    try {
      await sendPushToAll(redis, {
        title:
          newChaptersLive.length === 1
            ? `🎬 Next Chapter Now Live: ${newChaptersLive[0].title}`
            : `🎬 ${newChaptersLive.length} Returning Seasons & Sequels Now Live!`,
        body: newChaptersLive.slice(0, 2).map((x) => `${x.title}: ${x.alert}`).join(' • '),
        url: '/?tab=cinebell',
        tag: 'cinemate-next-chapters-live'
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
    newChaptersDetected: newChaptersDetected.length,
    newChaptersLive: newChaptersLive.length,
    pendingRetry: Boolean(state.pendingDiscoveryRetry),
    ...(discoverError ? { discoverError } : {})
  };
}
