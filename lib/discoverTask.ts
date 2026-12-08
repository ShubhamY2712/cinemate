import {
  loadState,
  saveState,
  buildProfilePrompt,
  callGemini,
  fetchTmdbIndiaInfo,
  fetchTmdbIndiaLiveCatalog
} from './curator.js';
import { sendPushToAll } from './pushNotify';
import { extractUpcomingFromWatchedItem, routeUpcomingChapter, daysUntilDate } from './cineradar';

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

function pickBestTmdbMatch(results: any[], item: any, isTv: boolean): any | null {
  if (!Array.isArray(results) || results.length === 0) return null;
  const cleanTitle = String(item?.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
  const yrMatch = String(item?.year || '').match(/\b(19\d{2}|20\d{2})\b/);
  const itemYear = yrMatch ? Number(yrMatch[1]) : null;
  const langBlob = `${item?.language || ''} ${item?.ott || ''}`.toLowerCase();
  const isIndian = /hindi|tamil|telugu|marathi|malayalam|kannada|bengali|sonyliv|jiohotstar|zee5|mx player|jiocinema/i.test(langBlob);
  const indianLangs = new Set(['hi', 'ta', 'te', 'mr', 'ml', 'kn', 'bn']);

  let best: any = null;
  let bestScore = -999;
  for (const r of results.slice(0, 8)) {
    const rTitle = String(isTv ? (r.name || r.original_name || '') : (r.title || r.original_title || '')).trim().toLowerCase();
    const rDate = String(isTv ? (r.first_air_date || '') : (r.release_date || ''));
    const rYear = rDate.length >= 4 ? Number(rDate.slice(0, 4)) : null;
    const origins: string[] = Array.isArray(r.origin_country) ? r.origin_country : [];
    const rIsIndian = origins.includes('IN') || indianLangs.has(String(r.original_language || '').toLowerCase());

    let score = 0;
    if (rTitle === cleanTitle) score += 50;
    else if (rTitle.startsWith(cleanTitle) || cleanTitle.startsWith(rTitle)) score += 30;
    else if (rTitle.includes(cleanTitle) || cleanTitle.includes(rTitle)) score += 15;
    else continue;

    if (isIndian) {
      score += rIsIndian ? 45 : -35;
    }
    if (itemYear && rYear) {
      const diff = Math.abs(rYear - itemYear);
      if (diff === 0) score += 35;
      else if (diff <= 1) score += 20;
      else if (diff <= 2) score += 5;
      else score -= 40;
    }

    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return bestScore >= 25 ? best : null;
}

// Live TMDB scanner for Watched Vault & Favourites: detects Returning Seasons (TV) and Upcoming Sequels (Movies)
export async function scanNextChaptersForWatched(state: any) {
  // Self-heal any legacy standalone auto_* cards into their parent swipeable card (Panchayat-style)
  const legacyAutos = (state.watchlist || []).filter((w: any) => String(w?.id || '').startsWith('auto_'));
  for (const autoCard of legacyAutos) {
    const aTitleLow = String(autoCard.title || '').trim().toLowerCase();
    const parent = (state.watchlist || []).find((w: any) => {
      if (!w || w.id === autoCard.id || String(w.id || '').startsWith('auto_')) return false;
      const pTitleLow = String(w.title || '').replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '').trim().toLowerCase();
      if (!pTitleLow || pTitleLow.length < 3) return false;
      return aTitleLow.startsWith(pTitleLow + ' ') || aTitleLow.startsWith(pTitleLow + ':') || aTitleLow.startsWith(pTitleLow + ' —');
    });
    if (parent && autoCard.releaseDate) {
      routeUpcomingChapter(state, parent, {
        title: String(autoCard.title || '').trim(),
        kind: autoCard.type === 'movie' ? 'sequel' : 'season',
        ott: String(autoCard.ott || '').trim(),
        releaseDate: String(autoCard.releaseDate || '').trim(),
        note: String(autoCard.hook || '').trim(),
        poster: String(autoCard.poster || '').trim(),
        backdrop: String(autoCard.backdrop || '').trim()
      });
    }
  }

  // Ensure Scam 2010 part is present on Scam swipeable card if it was stripped before familyManScamFixV2 persisted
  const scamParent = (state.watchlist || []).find((w: any) => w?.id === 'vault_scam-series');
  if (
    scamParent &&
    scamParent.releaseDate === '2027-01-15' &&
    Array.isArray(scamParent.parts) &&
    !scamParent.parts.some((pt: any) => /2010/i.test(`${pt?.label || ''} ${pt?.title || ''}`))
  ) {
    routeUpcomingChapter(state, scamParent, {
      title: 'Scam 2010: The Subrata Roy Saga',
      kind: 'season',
      ott: 'SonyLIV',
      releaseDate: '2027-01-15',
      note: 'Officially announced to premiere on SonyLIV on January 15, 2027.'
    });
  }

  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return;

  const watchlist: any[] = Array.isArray(state.watchlist) ? state.watchlist : [];
  state.cineradar = Array.isArray(state.cineradar) ? state.cineradar : [];
  const watched = watchlist.filter((x) => x.status === 'Watched' || x.status === 'Half-Watched');

  // Heal legacy falsely auto-created cards (theatrical movies, bogus Scam Season 6, duplicate season cards for active series)
  for (let idx = watchlist.length - 1; idx >= 0; idx--) {
    const it = watchlist[idx];
    const tLow = String(it.title || '').trim().toLowerCase();
    const isAuto = String(it.id || '').startsWith('auto_');
    if (it.ottTag === 'Auto-Queued' && it.type === 'movie' && /upcoming sequel/i.test(String(it.hook || ''))) {
      watchlist.splice(idx, 1);
      continue;
    }
    if (isAuto && /^scam\s*[—–-]\s*season\s*6$/i.test(tLow)) {
      watchlist.splice(idx, 1);
      continue;
    }
    if (isAuto && /\s*[—–-]\s*season\s*\d+$/i.test(tLow)) {
      const baseTitle = tLow.replace(/\s*[—–-]\s*season\s*\d+$/i, '').trim();
      const activeParent = watchlist.find(
        (p: any) =>
          p.id !== it.id &&
          p.status !== 'Watched' &&
          String(p.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === baseTitle
      );
      if (activeParent) {
        if (it.releaseDate && !activeParent.releaseDate) {
          activeParent.releaseDate = it.releaseDate;
          activeParent.updatedAt = new Date().toISOString();
        }
        watchlist.splice(idx, 1);
      }
    }
  }

  // Step 0: Fast Date-Math Auto-Promotion for Cineradar items whose stored date crossed <= 60d (or <= 45d OTT)
  for (const r of [...state.cineradar]) {
    if (r.releaseDate || r.theatricalDate) {
      const pLow = String(r.parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
      const parentItem = watched.find(
        (w) => w.id === r.parentId || String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === pLow
      );
      const ottD = r.releaseDate ? daysUntilDate(r.releaseDate) : null;
      const thD = r.theatricalDate ? daysUntilDate(r.theatricalDate) : null;
      if ((ottD !== null && ottD <= 60) || (thD !== null && thD <= 60)) {
        routeUpcomingChapter(state, parentItem, {
          title: r.title,
          kind: r.kind || 'sequel',
          ott: r.ott || '',
          releaseDate: r.releaseDate || '',
          theatricalDate: r.theatricalDate || '',
          expectedYear: r.expectedYear || '',
          isTheatrical: Boolean(r.theatricalDate && !r.releaseDate),
          note: r.note || '',
          poster: r.poster || '',
          backdrop: r.backdrop || ''
        });
      }
    }
  }

    // Step 1: Clean up any upcoming/TBA parts stored inside Watched Vault cards & route them
  for (const w of watched) {
    // Step 2: Only auto-promote confirmed OTT series/movies (never legacy theatrical sequels)
    if (w.nextChapter && !w.nextChapter.isTheatrical && w.nextChapter.releaseDate && w.nextChapter.kind !== 'sequel') {
      const d = daysUntilDate(w.nextChapter.releaseDate);
      if (d !== null && d <= 45 && d >= -7) {
        routeUpcomingChapter(state, w, {
          title: w.nextChapter.title,
          kind: w.nextChapter.kind || (w.type === 'series' ? 'season' : 'sequel'),
          ott: w.nextChapter.ott || w.ott || '',
          releaseDate: w.nextChapter.releaseDate,
          isTheatrical: false,
          note: w.nextChapter.label || '',
          poster: w.nextChapter.poster || '',
          backdrop: w.nextChapter.backdrop || ''
        });
      }
    }
  }
  if (!watched.length && !state.cineradar.length) return;

  const trackedTitles = new Set(
    watchlist.map((x) => String(x.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase())
  );
  const now = Date.now();

  type DraftCandidate = {
    parentItem: any;
    candidateTitle: string;
    kind: 'season' | 'sequel';
    tmdbDate: string;
    isTheatrical: boolean;
    ott: string;
    poster: string;
    backdrop: string;
    tmdbStatus: string;
  };
  const tmdbDrafts = new Map<string, DraftCandidate>();

  const scanOne = async (item: any) => {
    const cleanTitle = String(item.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim();
    if (!cleanTitle) return;
    try {
      if (item.type === 'series') {
        const search = await tmdbGetJson(
          `https://api.themoviedb.org/3/search/tv?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(cleanTitle)}`
        );
        const match = pickBestTmdbMatch(search?.results || [], item, true);
        if (!match?.id) {
          if (item.nextChapter || item.nextSeasonAlert) {
            delete item.nextChapter;
            delete item.nextSeasonAlert;
          }
          return;
        }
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
          const sNum = nextEp.season_number || details.number_of_seasons || 2;
          tmdbDrafts.set(item.id, {
            parentItem: item,
            candidateTitle: `${cleanTitle} — Season ${sNum}`,
            kind: 'season',
            tmdbDate: nextEp.air_date,
            isTheatrical: false,
            ott: item.ott || 'OTT',
            poster: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : item.poster || '',
            backdrop: details.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : item.backdrop || '',
            tmdbStatus: `Season ${sNum} air date ${nextEp.air_date}`
          });
        } else if (futureSeason) {
          const sNum = futureSeason.season_number || (details.number_of_seasons || 1) + 1;
          tmdbDrafts.set(item.id, {
            parentItem: item,
            candidateTitle: `${cleanTitle} — Season ${sNum}`,
            kind: 'season',
            tmdbDate: futureSeason.air_date,
            isTheatrical: false,
            ott: item.ott || 'OTT',
            poster: futureSeason.poster_path
              ? `https://image.tmdb.org/t/p/w500${futureSeason.poster_path}`
              : item.poster || '',
            backdrop: details?.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : item.backdrop || '',
            tmdbStatus: `Season ${sNum} air date ${futureSeason.air_date}`
          });
        } else if (['Returning Series', 'In Production', 'Planned'].includes(String(details.status || ''))) {
          const nextNum = (Number(details.number_of_seasons) || 1) + 1;
          tmdbDrafts.set(item.id, {
            parentItem: item,
            candidateTitle: `${cleanTitle} — Season ${nextNum}`,
            kind: 'season',
            tmdbDate: '',
            isTheatrical: false,
            ott: item.ott || '',
            poster: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : '',
            backdrop: details.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : '',
            tmdbStatus: `TMDB status: ${details.status}, seasons: ${details.number_of_seasons}`
          });
        }
      } else {
        const search = await tmdbGetJson(
          `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(cleanTitle)}`
        );
        const match = pickBestTmdbMatch(search?.results || [], item, false);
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
            if (!p.release_date) return true;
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
          tmdbDrafts.set(item.id, {
            parentItem: item,
            candidateTitle: upcomingSequel.title,
            kind: 'sequel',
            tmdbDate: rDate,
            isTheatrical: Boolean(rDate),
            ott: rDate ? 'In Theatres' : item.ott || '',
            poster: upcomingSequel.poster_path ? `https://image.tmdb.org/t/p/w500${upcomingSequel.poster_path}` : '',
            backdrop: details?.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : '',
            tmdbStatus: rDate ? `TMDB theatrical ${rDate}` : 'TMDB announced sequel (TBA)'
          });
        }
      }
    } catch {
      // Skip individual TMDB lookup errors cleanly
    }
  };

  for (let i = 0; i < watched.length; i += 16) {
    await Promise.all(watched.slice(i, i + 16).map(scanOne));
  }

  // Step 4: STRICT Parent-Anchored Gemini Google Search Cross-Check (verifies TMDB drafts + Cineradar + missed Watched Vault items)
  try {
    const todayIst = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
    const findParent = (title?: string) => {
      const low = String(title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
      return watched.find((w) => String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === low);
    };

    const formatWatchedUpTo = (p: any) => {
      if (!p || !Array.isArray(p.parts) || p.parts.length === 0) return '';
      const watchedParts = p.parts.filter((pt: any) => String(pt?.status || '').toLowerCase() === 'watched');
      const last = watchedParts[watchedParts.length - 1] || p.parts[p.parts.length - 1];
      return last ? ` | watchedUpTo="${last.label || ''}: ${last.title || ''} (${last.year || ''})"` : '';
    };

    const radarItems = (state.cineradar || []).slice(0, 20);
    const radarParentSet = new Set(radarItems.map((r: any) => String(r.parentTitle || '').trim().toLowerCase()));
    const theatricalNextChapters = watched.filter((w) => w.nextChapter && w.nextChapter.isTheatrical && !w.nextChapter.releaseDate);
    const draftValues = Array.from(tmdbDrafts.values()).filter(
      (d) => !radarParentSet.has(String(d.parentItem?.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase())
    );
    // Rotating cursor: always pick the 12 oldest-checked Watched Vault items so every watched title gets covered
    const missingWatched = watched
      .filter((w) => !w.nextChapter && !tmdbDrafts.has(w.id) && !radarParentSet.has(String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase()))
      .sort((a, b) => String(a.lastChapterScanAt || '').localeCompare(String(b.lastChapterScanAt || '')))
      .slice(0, 12);

    const nowScanIso = new Date().toISOString();
    for (const mw of missingWatched) mw.lastChapterScanAt = nowScanIso;

    if (radarItems.length > 0 || theatricalNextChapters.length > 0 || draftValues.length > 0 || missingWatched.length > 0) {
      const radarLines = radarItems.map((r: any) => {
        const p = findParent(r.parentTitle);
        return `- [AUDIT_CINERADAR] currentEntry="${r.title}" | parent="${r.parentTitle}" | year="${p?.year || 'N/A'}" | ott="${p?.ott || r.ott || 'N/A'}" | lang="${p?.language || 'N/A'}"${formatWatchedUpTo(p)} | premise="${String(p?.hook || '').slice(0, 90)}"`;
      });
      const nextChapterOttLines = theatricalNextChapters.map((w: any) => {
        const ch = w.nextChapter;
        return `- [CHECK_NEXT_CHAPTER_OTT] sequelTitle="${ch.title}" | theatricalDate="${ch.theatricalDate || ''}" | parent="${w.title}" | lang="${w.language || 'N/A'}" (Check if India OTT platform & streaming release date are announced for this sequel!)`;
      });
      const draftLines = draftValues.map((d) => {
        const p = d.parentItem;
        return `- [VERIFY_TMDB_DRAFT] draft="${d.candidateTitle}" (${d.tmdbStatus}) | parent="${p.title}" | year="${p.year || 'N/A'}" | ott="${p.ott || 'N/A'}" | lang="${p.language || 'N/A'}"${formatWatchedUpTo(p)} | premise="${String(p.hook || '').slice(0, 90)}"`;
      });
      const watchedLines = missingWatched.map(
        (w: any) => `- [CHECK_WATCHED] parent="${w.title}" | year="${w.year || 'N/A'}" | type="${w.type}" | ott="${w.ott || 'N/A'}" | lang="${w.language || 'N/A'}"${formatWatchedUpTo(w)} | premise="${String(w.hook || '').slice(0, 90)}"`
      );

      const searchPrompt = [
        `Today is ${todayIst} (India). Use live Google Search to STRICTLY verify upcoming sequels, next seasons, and theatrical->India OTT dates ONLY for the EXACT items listed below:`,
        ...radarLines,
        ...nextChapterOttLines,
        ...draftLines,
        ...watchedLines,
        '',
        'MANDATORY VERIFICATION RULES:',
        '1. PARENT IDENTITY LOCK: Match ONLY the exact parent series/movie specified by parent + year + ott + language + premise. NEVER confuse a reboot or newer show with an older show of the same name (e.g. "Little House on the Prairie" 2026 Netflix reboot is NOT the 1974 NBC series; "Scam" SonyLIV Hindi is NOT any foreign show).',
        '1b. CROSS-OTT SEQUELS & FINAL AUTHORITY: In India, sequels frequently launch on a DIFFERENT OTT platform than the original part (e.g. Part 1 on Prime Video -> Part 2 on Netflix or JioHotstar). NEVER reject a sequel because its OTT differs from the parent; always return the sequel\'s OWN confirmed India OTT platform. If a movie sequel\'s OWN India OTT platform has NOT been officially announced yet, ALWAYS return "ottPlatform": "" — NEVER copy or echo the parent movie\'s OTT platform. Whenever TMDB conflicts with live Google Search, Google Search is FINAL.',
        '2. CROSS-CHECK TMDB DRAFTS & EXISTING CINERADAR: TMDB often guesses wrong season numbers or unconfirmed renewals. Verify via Google Search whether an upcoming sequel or next season is ACTUALLY officially announced/renewed, and fix the exact next season number (e.g. if Season 1 is 2026 and Season 2 is renewed, return Season 2, NEVER Season 3).',
        '3. If a [AUDIT_CINERADAR] or [VERIFY_TMDB_DRAFT] item is NOT officially renewed/announced for that exact parent, return "verified": false.',
        '4. Distinguish Indian theatrical release date ("theatricalDate") vs confirmed India OTT streaming release date ("ottDate"). Never guess a date — leave "" if TBA.',
        '5. Use exact official full titles with subtitles.',
        'Return ONLY a valid JSON array covering every audited/verified item:',
        '[{"parentTitle":"","verified":true|false,"officialTitle":"","kind":"sequel"|"season","theatricalDate":"YYYY-MM-DD or empty","ottDate":"YYYY-MM-DD or empty","expectedYear":"YYYY or empty","ottPlatform":"Netflix/Prime Video/JioHotstar/etc. or empty","note":"1 short verified line"}]'
      ].join('\n');

      const raw = await callGemini({
        parts: [{ text: searchPrompt }],
        temperature: 0.15,
        jsonMode: false,
        model: 'gemini-4-hydrogen',
        useSearch: true,
        thinkingBudget: 512
      });
      let verifiedList: any[] = [];
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) verifiedList = parsed;
      } catch {
        const m = String(raw || '').match(/\[[\s\S]*\]/);
        if (m) try { verifiedList = JSON.parse(m[0]); } catch {}
      }

      const auditedParents = new Map<string, any>();
      for (const f of verifiedList) {
        const pLow = String(f?.parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
        if (pLow) auditedParents.set(pLow, f);
      }

      // Prune unverified or superseded Cineradar entries whose parent returned verified:false or a corrected title
      if (verifiedList.length > 0) {
        state.cineradar = (state.cineradar || []).filter((r: any) => {
          const pLow = String(r.parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
          const audit = auditedParents.get(pLow);
          if (!audit) return true;
          if (audit.verified === false) return false;
          if (audit.officialTitle && String(audit.officialTitle).trim().toLowerCase() !== String(r.title || '').trim().toLowerCase()) {
            return false; // Will be re-added cleanly with corrected officialTitle below
          }
          return true;
        });
      }

      for (const f of verifiedList) {
        if (!f || f.verified !== true || !f.officialTitle) continue;
        const pLow = String(f.parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
        const parentItem = findParent(f.parentTitle);
        const draft = parentItem ? tmdbDrafts.get(parentItem.id) : undefined;
        const radarMatch = (state.cineradar || []).find(
          (r: any) => String(r.parentTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === pLow
        );
        const isSeason = f.kind === 'season';
        const verifiedOtt = String(f.ottPlatform || '').trim();
        const fallbackOtt = isSeason
          ? String(radarMatch?.ott || draft?.ott || parentItem?.ott || '').trim()
          : '';
        routeUpcomingChapter(state, parentItem, {
          title: String(f.officialTitle).trim(),
          kind: isSeason ? 'season' : 'sequel',
          ott: verifiedOtt || fallbackOtt,
          releaseDate: String(f.ottDate || '').trim(),
          theatricalDate: String(f.theatricalDate || '').trim(),
          expectedYear: String(f.expectedYear || '').trim(),
          isTheatrical: Boolean(f.theatricalDate && !f.ottDate),
          note: String(f.note || '').trim(),
          poster: radarMatch?.poster || draft?.poster || '',
          backdrop: radarMatch?.backdrop || draft?.backdrop || ''
        });
      }
    }
  } catch {
    // Non-fatal fallback
  }
}

// Live TMDB premiere-date verifier & Announced/Theatrical -> India OTT tracker (0 Gemini calls)
async function syncWatchlistReleaseDates(state: any): Promise<Array<{ title: string; ott: string; releaseDate: string; image: string; icon: string }>> {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return [];
  const watchlist: any[] = Array.isArray(state.watchlist) ? state.watchlist : [];
  const newlyAnnouncedOtt: Array<{ title: string; ott: string; releaseDate: string; image: string; icon: string }> = [];

  // Heal known Pride and Prejudice seed date typo immediately
  const pnp = watchlist.find((w) => w.id === 'pride-prejudice-2026' && w.releaseDate === '2026-12-18');
  if (pnp) {
    pnp.releaseDate = '2026-12-03';
    pnp.updatedAt = new Date().toISOString();
  }

  const now = Date.now();
  const candidates = watchlist.filter((x) => {
    if (x.status === 'Watched') return false;
    const tag = String(x.expectedLabel || x.ottTag || '').toLowerCase();
    const isWaitingForOtt = Boolean(x.expectedLabel || x.theatricalDate || tag.includes('announced') || tag.includes('coming soon') || tag.includes('in theatres') || tag.includes('expected'));
    const hasFutureDate = Boolean(x.releaseDate && !isNaN(new Date(x.releaseDate).getTime()) && new Date(x.releaseDate).getTime() > now);
    return isWaitingForOtt || hasFutureDate;
  });

  const checkOne = async (item: any) => {
    try {
      const cleanTitle = String(item.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').replace(/\s*—\s*Season\s*\d+.*$/i, '').trim();
      if (!cleanTitle) return;
      const tmdb = await fetchTmdbIndiaInfo(cleanTitle, item.year || '', item.type || 'auto');
      if (!tmdb) return;

      const isWaitingForOtt = Boolean(
        item.expectedLabel ||
        item.theatricalDate ||
        /announced|coming soon|in theatres/i.test(String(item.ottTag || ''))
      );

      if (item.type === 'series') {
        const verifiedDate = tmdb.nextEpisodeDate || tmdb.firstAirDate || '';
        if (verifiedDate && item.releaseDate && verifiedDate !== item.releaseDate) {
          const vTime = new Date(verifiedDate).getTime();
          const curTime = new Date(item.releaseDate).getTime();
          // If TMDB confirms it already aired earlier (like Pride & Prejudice Dec 3 vs Dec 18), correct it
          if (!isNaN(vTime) && !isNaN(curTime) && vTime < curTime && Math.abs(curTime - vTime) <= 45 * 86400000) {
            item.releaseDate = verifiedDate;
            item.updatedAt = new Date().toISOString();
          }
        } else if (isWaitingForOtt && verifiedDate) {
          item.releaseDate = verifiedDate;
          if (tmdb.ott) item.ott = tmdb.ott;
          item.expectedLabel = '';
          item.ottTag = tmdb.ottTag || 'Included';
          item.updatedAt = new Date().toISOString();
          newlyAnnouncedOtt.push({
            title: item.title,
            ott: item.ott || 'OTT',
            releaseDate: verifiedDate,
            image: item.backdrop || tmdb.backdrop || item.poster || tmdb.poster || '',
            icon: item.poster || tmdb.poster || '/icon-192.png'
          });
        }
      } else {
        // Movie: check India Digital (Type 4) release date or live India flatrate availability
        if (isWaitingForOtt && (tmdb.indiaDigitalDate || tmdb.ottAvailableInIndia)) {
          const ottDate = tmdb.indiaDigitalDate || new Date().toISOString().slice(0, 10);
          const hadTheatrical = Boolean(item.theatricalDate || tmdb.indiaTheatricalDate || /in theatres/i.test(String(item.expectedLabel || item.ottTag || '')));
          item.releaseDate = ottDate;
          if (tmdb.ott) item.ott = tmdb.ott;
          if (tmdb.tmdbLink && !item.url) item.url = tmdb.tmdbLink;
          item.expectedLabel = '';
          item.ottTag = hadTheatrical ? 'Theatre → OTT' : (tmdb.ottTag || 'Included');
          item.updatedAt = new Date().toISOString();
          newlyAnnouncedOtt.push({
            title: item.title,
            ott: item.ott || 'OTT',
            releaseDate: ottDate,
            image: item.backdrop || tmdb.backdrop || item.poster || tmdb.poster || '',
            icon: item.poster || tmdb.poster || '/icon-192.png'
          });
        } else if (item.releaseDate && tmdb.indiaDigitalDate && tmdb.indiaDigitalDate !== item.releaseDate) {
          const vTime = new Date(tmdb.indiaDigitalDate).getTime();
          const curTime = new Date(item.releaseDate).getTime();
          if (!isNaN(vTime) && !isNaN(curTime) && vTime < curTime && Math.abs(curTime - vTime) <= 45 * 86400000) {
            item.releaseDate = tmdb.indiaDigitalDate;
            item.updatedAt = new Date().toISOString();
          }
        }
      }
    } catch {}
  };

  for (let i = 0; i < candidates.length; i += 6) {
    await Promise.all(candidates.slice(i, i + 6).map(checkOne));
  }
  return newlyAnnouncedOtt;
}

export async function runWatchedVaultPartsOnly(redis: any) {
  const state = await loadState(redis);
  const watchlist: any[] = Array.isArray(state.watchlist) ? state.watchlist : [];
  // Remove Dhurandhar: The Revenge from Cineradar and restore it inside Dhurandhar Watched Vault card
  const dhurRadar = (state.cineradar || []).find((r: any) => /dhurandhar/i.test(String(r.title || '')));
  state.cineradar = (state.cineradar || []).filter((r: any) => !/dhurandhar/i.test(String(r.title || '')));
  const dhurParent = watchlist.find((w: any) => w.id === 'chat_rqeocfen' || /^dhurandhar$/i.test(String(w.title || '').trim()));
  if (dhurParent && (!Array.isArray(dhurParent.parts) || dhurParent.parts.length < 2)) {
    dhurParent.year = '2025–2026';
    dhurParent.runtime = '2 Movies';
    dhurParent.status = 'Watched';
    dhurParent.rating = dhurParent.rating || 5;
    dhurParent.parts = [
      {
        label: 'Part 1',
        title: 'Dhurandhar',
        year: '2025',
        runtime: '3h 34m',
        ott: dhurParent.ott || 'Netflix',
        note: dhurParent.hook || 'An intelligence operative infiltrates a ruthless syndicate in a high-stakes undercover mission.',
        status: 'Watched',
        rating: 5
      },
      {
        label: 'Part 2',
        title: 'Dhurandhar: The Revenge',
        year: '2026',
        runtime: '3h 25m',
        ott: dhurRadar?.ott || dhurParent.ott || 'Netflix',
        note: dhurRadar?.note || 'The explosive second chapter picks up from the fallout of Part 1, raising the stakes as the final confrontation between the operative and the mastermind unfolds.',
        status: 'Watched',
        rating: 5
      }
    ];
  }
  await saveState(redis, state);
  return {
    cineradarCount: (state.cineradar || []).length,
    cineradar: state.cineradar || [],
    nextChapters: state.watchlist.filter((w: any) => w.nextChapter || w.nextSeasonAlert).map((w: any) => ({
      parent: w.title,
      chapter: w.nextChapter?.title || w.title,
      label: w.nextChapter?.label || w.nextSeasonAlert
    })),
    autoQueued: state.watchlist.filter((w: any) => String(w.id || '').startsWith('auto_')).map((w: any) => w.title)
  };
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

// Bonus Cooldown Resurfacer (separate from the 3 fresh Cinepicks, max +2 per run):
// - 'later' (45-day cooldown): resurfaces as 'Revisit Pick'
// - 'unavailable_in' (45-day cooldown): re-checks live TMDB India OTT; resurfaces as 'Now on India OTT' if streaming, else extends 45d
async function resurfaceCooldownPicks(state: any, existingTitles: Set<string>): Promise<{ added: number; titles: string[] }> {
  const dismissed: any[] = Array.isArray(state.dismissed) ? state.dismissed : [];
  if (!dismissed.length) return { added: 0, titles: [] };

  const now = Date.now();
  const kept: any[] = [];
  let bonusAdded = 0;
  const bonusTitles: string[] = [];

  for (const entry of dismissed) {
    const rType = entry?.revisitType;
    const snoozeMs = entry?.snoozeUntil ? new Date(entry.snoozeUntil).getTime() : NaN;
    if (!rType || isNaN(snoozeMs) || snoozeMs > now || bonusAdded >= 2) {
      kept.push(entry);
      continue;
    }

    const snap = entry.itemSnapshot || {};
    const title = String(snap.title || entry.title || '').trim();
    const clean = title.toLowerCase();
    if (!clean || existingTitles.has(clean)) {
      kept.push(entry);
      continue;
    }

    try {
      const tmdb = await fetchTmdbIndiaInfo(title, snap.year || entry.year || '', snap.type || 'auto');
      if (rType === 'unavailable_in') {
        if (!tmdb?.ottAvailableInIndia) {
          // Still not streaming in India -> quietly extend cooldown another 45 days
          kept.push({ ...entry, snoozeUntil: new Date(now + 45 * 86400000).toISOString() });
          continue;
        }
        existingTitles.add(clean);
        state.recommended.push({
          id: 'rev_' + Math.random().toString(36).slice(2, 10),
          type: snap.type || tmdb.mediaType || 'movie',
          title,
          year: String(snap.year || tmdb.year || entry.year || ''),
          summary: snap.summary || tmdb.overview || '',
          genres: Array.isArray(snap.genres) ? snap.genres : [],
          mood: Array.isArray(snap.mood) ? snap.mood : [],
          language: snap.language || 'English',
          ott: tmdb.ott || snap.ott || 'OTT',
          ottTag: 'Included',
          runtime: snap.runtime || tmdb.runtime || '',
          finalBossReason: `Previously unavailable in India — now confirmed streaming on ${tmdb.ott || 'Indian OTT'}.`,
          badge: 'Now on India OTT',
          poster: tmdb.poster || snap.poster || '',
          backdrop: tmdb.backdrop || snap.backdrop || '',
          trailerKey: tmdb.trailerKey || snap.trailerKey || '',
          voteAverage: tmdb.voteAverage || snap.voteAverage || '',
          cast: (tmdb.cast && tmdb.cast.length ? tmdb.cast : snap.cast) || [],
          url: tmdb.tmdbLink || snap.url || '',
          releaseDate: tmdb.indiaDigitalDate || tmdb.firstAirDate || '',
          createdAt: new Date().toISOString()
        });
        bonusAdded++;
        bonusTitles.push(title);
      } else if (rType === 'later') {
        existingTitles.add(clean);
        state.recommended.push({
          id: 'rev_' + Math.random().toString(36).slice(2, 10),
          type: snap.type || tmdb?.mediaType || 'movie',
          title,
          year: String(snap.year || tmdb?.year || entry.year || ''),
          summary: snap.summary || tmdb?.overview || '',
          genres: Array.isArray(snap.genres) ? snap.genres : [],
          mood: Array.isArray(snap.mood) ? snap.mood : [],
          language: snap.language || 'English',
          ott: tmdb?.ott || snap.ott || 'Netflix',
          ottTag: tmdb?.ottTag || snap.ottTag || 'Included',
          runtime: snap.runtime || tmdb?.runtime || '',
          finalBossReason: 'Resurfaced after your 45-day Recommend Later cooldown — ready whenever you are.',
          badge: 'Revisit Pick',
          poster: tmdb?.poster || snap.poster || '',
          backdrop: tmdb?.backdrop || snap.backdrop || '',
          trailerKey: tmdb?.trailerKey || snap.trailerKey || '',
          voteAverage: tmdb?.voteAverage || snap.voteAverage || '',
          cast: (tmdb?.cast && tmdb.cast.length ? tmdb.cast : snap.cast) || [],
          url: snap.url || tmdb?.tmdbLink || '',
          releaseDate: tmdb?.indiaDigitalDate || tmdb?.firstAirDate || '',
          createdAt: new Date().toISOString()
        });
        bonusAdded++;
        bonusTitles.push(title);
      }
    } catch {
      kept.push(entry);
    }
  }

  state.dismissed = kept;
  return { added: bonusAdded, titles: bonusTitles };
}


// Weekly "Leaving Soon" & "Rent -> Included" OTT Shift Radar (gemini-4-carbon + free Google Search grounding)
async function runOttShiftRadar(state: any, redis: any) {
  const now = Date.now();
  const lastAt = state.lastShiftRadarAt ? new Date(state.lastShiftRadarAt).getTime() : 0;
  if (lastAt && !isNaN(lastAt) && now - lastAt < 6.5 * 86400000) return [];

  const candidates = (state.watchlist || [])
    .filter((x: any) => (x.status || 'To Watch') === 'To Watch' && x.section !== 'future')
    .sort((a: any, b: any) => (a.ottTag === 'Rent' ? -1 : 1))
    .slice(0, 15);
  if (!candidates.length) return [];

  const listLines = candidates
    .map((c: any) => `- "${c.title}" (${c.year || ''}) | currentOTT=${c.ott || 'OTT'} | tag=${c.ottTag || 'Included'}`)
    .join('\n');

  const prompt = [
    'Check live India OTT availability changes for these watchlist titles using Google Search:',
    listLines,
    '',
    'Identify ONLY verified changes right now in India:',
    '1) Titles currently marked Rent that are now Included on Netflix, Prime Video, JioHotstar, SonyLIV, ZEE5, or Apple TV+.',
    '2) Titles confirmed leaving Netflix/Prime Video/JioHotstar in India within the next 30 days.',
    'Return ONLY a JSON array (empty [] if no verified shifts):',
    '[{"title":"","shiftType":"rent_to_included"|"leaving_soon","newOtt":"","alertLabel":"e.g. Now Included on Prime Video or Leaving Netflix Dec 22"}]'
  ].join('\n');

  try {
    const raw = await callGemini({
      parts: [{ text: prompt }],
      temperature: 0.2,
      jsonMode: true,
      model: 'gemini-4-carbon',
      useSearch: true,
      thinkingBudget: 512
    });
    const m = String(raw || '').match(/\[[\s\S]*\]/);
    const shifts: any[] = m ? JSON.parse(m[0]) : [];
    const alerts: Array<{ title: string; alertLabel: string; ott: string; image: string }> = [];
    const nowIso = new Date().toISOString();

    for (const sh of shifts) {
      const key = String(sh?.title || '').trim().toLowerCase();
      if (!key || !sh?.alertLabel) continue;
      const item = (state.watchlist || []).find(
        (w: any) => String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === key
      );
      if (!item) continue;
      if (sh.shiftType === 'rent_to_included') {
        item.ottTag = 'Included';
        if (sh.newOtt) item.ott = sh.newOtt;
      }
      item.ottShiftAlert = String(sh.alertLabel);
      item.updatedAt = nowIso;
      alerts.push({
        title: item.title,
        alertLabel: item.ottShiftAlert,
        ott: item.ott || 'OTT',
        image: item.backdrop || item.poster || ''
      });
    }

    state.lastShiftRadarAt = nowIso;
    if (alerts.length > 0) {
      const top = alerts[0];
      await sendPushToAll(redis, {
        title: alerts.length === 1 ? `OTT Shift • ${top.title}` : `${alerts.length} Watchlist Titles • Shifted OTT`,
        body: alerts.length === 1 ? `${top.alertLabel} — updated in your Cinephile list.` : alerts.slice(0, 3).map((a) => `${a.title}: ${a.alertLabel}`).join(' • '),
        url: '/?tab=watchlist',
        tag: 'cinemate-ott-shift',
        image: top.image || '',
        icon: '/icon-192.png',
        badge: '/badge-monochrome.png',
        vibrate: [60, 40, 90],
        actions: [{ action: 'open', title: 'Open Cinephile' }]
      }).catch(() => {});
    }
    return alerts;
  } catch {
    return [];
  }
}

export async function runDiscoveryTask(redis: any) {
  const state = await loadState(redis);
  const existingTitles = new Set([
    ...(state.watchlist || []).map((x: any) => String(x.title || '').toLowerCase().trim()),
    ...(state.watchlist || []).map((x: any) => String(x.nextChapter?.title || '').toLowerCase().trim()).filter(Boolean),
    ...(state.cineradar || []).map((x: any) => String(x.title || '').toLowerCase().trim()).filter(Boolean),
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
    'LIVE TREND & GEM SCOUT (Use Google Search grounding to verify real-time Dec 2026–2027 India OTT drops, Hindi dubs, official titles, and buzz):',
    'CANONICAL TITLE & TMDB CORRECTION RULE: Always use the exact, complete official theatrical/OTT title with its full subtitle (e.g., "Dhurandhar: The Revenge" instead of "Dhurandhar 2"). If TMDB is missing or outdated on India OTT/dub/subtitle, correct and complete it using live Google Search.',
    'Task: Pick 3 standout titles for India matching this profile (cross-checking live TMDB India catalog above + live Search for Reddit r/IndianOTTbestof, r/television, Letterboxd buzz, and Instagram Reels):',
    '1) Trending on Instagram Reels / r/IndianOTTbestof / India Top 10 (verified active on one of the 8 Indian OTTs)',
    '2) Recent New Release, Upcoming OTT Release, or Major Theatrical → India OTT Release (use badge "Theatre → OTT" + verified expected releaseDate)',
    '3) Underrated Sleeper / Letterboxd Hidden Gem (confirmed streaming in India with English/Hindi/Marathi or confirmed Hindi Dub)',
    'Return ONLY a valid JSON array of 3 objects with keys:',
    'type ("movie"|"series"), title, year, summary (rich 3-5 sentence spoiler-free storyline & setup covering world, main characters, central conflict, stakes, and tone so the reader clearly understands what the title is about—do not cap at 2 lines), genres (array of strings),',
    'mood (array of 1-2 genuine matching moods, preferring user approved moods like Light & Feel-Good, Romantic / Heartwarming, Mind-Bending / Smart, Dark & Gritty, Emotional / Tearjerker, Laugh-Out-Loud Comedy, Cozy / Comfort Watch, Epic / High-Scale, Slow-Burn / Atmospheric, Fast-Paced / Bingeable, Nostalgic — never use Solo or Date Night or Holiday), language, ott, ottTag ("Included"|"Rent"), runtime,',
    'finalBossReason (2 sharp, concrete sentences specific to THIS exact title: cite its distinctive craft/tone/screenplay hook or Hindi dub quality AND tie it directly to a specific 4.5★–5.0★ favourite from the user Watched Vault. NEVER write generic fluff like "gripping watch", "worth your time", "matches your taste", or "must-watch"),',
    'badge ("Trending"|"New Release"|"Upcoming"|"Theatre → OTT"|"Hidden Gem"), url (official OTT link), releaseDate (YYYY-MM-DD if upcoming/recent, else "").'
  ].join('\n');

  let added = 0;
  let discoverError = '';
  const newlyAddedTitles: string[] = [];

  // Start Watched Vault / Cineradar / Next Chapters / Watchlist sync in PARALLEL with fresh Cinepicks to stay well inside 60s Vercel timeout
  const sideScansPromise = Promise.all([
    syncWatchlistReleaseDates(state),
    scanNextChaptersForWatched(state),
    runOttShiftRadar(state, redis)
  ]);

  try {
    const rawText = await callGemini({ parts: [{ text: prompt }], temperature: 0.5, jsonMode: true, model: 'gemini-4-neon', useSearch: true, thinkingBudget: 1024, timeoutMs: 120000 });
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
          releaseDate: (p.type === 'series' ? (tmdb.firstAirDate || p.releaseDate) : (tmdb.indiaDigitalDate || p.releaseDate)) || '',
          createdAt: new Date().toISOString()
        });
        added++;
        if (title) newlyAddedTitles.push(title);
      }
    }
  } catch (err: any) {
    discoverError = String(err?.message || err || 'Discovery failed');
    // Continue so TMDB fallback, bonus cooldown resurfacer, live OTT & Next Chapters push alerts still run
  }

  // Bonus Resurfaced Picks (max +2 per run, strictly separate from the 3 fresh Gemini Cinepicks)
  try {
    const activeTitles = new Set([
      ...(state.watchlist || []).map((x: any) => String(x.title || '').toLowerCase().trim()),
      ...(state.recommended || []).map((x: any) => String(x.title || '').toLowerCase().trim())
    ]);
    const bonus = await resurfaceCooldownPicks(state, activeTitles);
    added += bonus.added;
    newlyAddedTitles.push(...bonus.titles);
  } catch {}

  // Await parallel Watched Vault / Cineradar / Next Chapters / Watchlist scans
  const [newlyAnnouncedOtt] = await sideScansPromise;

  // PUSH 1: New Cinepicks Curated (Rich artwork + Review Picks button)
  if (added > 0) {
    try {
      const freshRecs = (state.recommended || []).slice(-added);
      const hero = freshRecs[0] || {};
      const bodyLine = freshRecs
        .slice(0, 3)
        .map((r: any) => `${r.title} (${r.ott || 'OTT'})`)
        .join(' • ');
      const heroScore = hero.rating ? `★ ${hero.rating} • ` : '';
      await sendPushToAll(redis, {
        title:
          added === 1
            ? `Friday Cinepick • ${hero.title || newlyAddedTitles[0]}`
            : `${added} Friday Cinepicks • Curated`,
        body:
          added === 1
            ? `${heroScore}On ${hero.ott || 'OTT'} — matched to your Taste DNA.`
            : bodyLine
              ? `${bodyLine} — matched to your Taste DNA.`
              : `${newlyAddedTitles.slice(0, 3).join(' • ')} — ready in Cinepicks.`,
        url: '/?tab=recommended',
        tag: 'cinemate-recommended',
        image: hero.backdrop || hero.poster || '',
        icon: hero.poster || '/icon-192.png',
        badge: '/badge-monochrome.png',
        vibrate: [50, 40, 70, 40, 110],
        actions: [{ action: 'open', title: 'Review Cinepicks' }]
      });
    } catch {}
  }

  // PUSH 2: Announced / Theatrical -> India OTT Date Announced
  const notifiedOttIds: string[] = Array.isArray(state.notifiedOttAnnouncedIds) ? [...state.notifiedOttAnnouncedIds] : [];
  const notifiedOttSet = new Set(notifiedOttIds);
  const freshOttAnnounced = newlyAnnouncedOtt.filter((x) => {
    const key = `${x.title.toLowerCase().trim()}:${x.releaseDate}`;
    if (notifiedOttSet.has(key)) return false;
    notifiedOttSet.add(key);
    notifiedOttIds.push(key);
    return true;
  });
  state.notifiedOttAnnouncedIds = notifiedOttIds.slice(-200);

  if (freshOttAnnounced.length > 0) {
    try {
      const top = freshOttAnnounced[0];
      const dtFmt = formatMonthYear(top.releaseDate) || top.releaseDate;
      await sendPushToAll(redis, {
        title:
          freshOttAnnounced.length === 1
            ? `Date Locked • ${top.title}`
            : `${freshOttAnnounced.length} India OTT Dates • Locked`,
        body:
          freshOttAnnounced.length === 1
            ? `Arriving ${dtFmt} on ${top.ott} — tracked in Cinebell.`
            : freshOttAnnounced.slice(0, 3).map((x) => `${x.title} (${x.ott})`).join(' • '),
        url: '/?tab=cinebell',
        tag: 'cinemate-ott-announced',
        image: top.image || '',
        icon: top.icon || '/icon-192.png',
        badge: '/badge-monochrome.png',
        vibrate: [50, 40, 80],
        actions: [{ action: 'open', title: 'Open Cinebell' }]
      });
    } catch {}
  }

  // PUSH 3: Streaming Now (First OTT Hit) & Premiere Calendar -> Goes Live (Approved Watchlist only, 7-day window)
  const notifiedLiveIds: string[] = Array.isArray(state.notifiedLiveIds) ? [...state.notifiedLiveIds] : [];
  const notifiedLiveSet = new Set(notifiedLiveIds);
  const newlyLive: Array<{ title: string; ott: string; runtime: string; url: string; image: string; icon: string }> = [];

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
        newlyLive.push({
          title: item.title,
          ott: item.ott || 'OTT',
          runtime: item.runtime || '',
          url: item.url || '',
          image: item.backdrop || item.poster || '',
          icon: item.poster || '/icon-192.png'
        });
      }
    }
  }
  state.notifiedLiveIds = notifiedLiveIds.slice(-200);

  if (newlyLive.length > 0) {
    try {
      const top = newlyLive[0];
      await sendPushToAll(redis, {
        title:
          newlyLive.length === 1
            ? `Streaming Now • ${top.title}`
            : `${newlyLive.length} Watchlist Drops • Now Live`,
        body:
          newlyLive.length === 1
            ? `Live on ${top.ott}${top.runtime ? ` • ${top.runtime}` : ''} — queued in your Cinephile list.`
            : newlyLive.slice(0, 3).map((x) => `${x.title} (${x.ott})`).join(' • '),
        url: '/?tab=cinebell',
        actionUrl: top.url || '/?tab=cinebell',
        tag: 'cinemate-live-ott',
        image: top.image || '',
        icon: top.icon || '/icon-192.png',
        badge: '/badge-monochrome.png',
        vibrate: [80, 45, 130],
        actions: top.url
          ? [{ action: 'watch', title: 'Watch Now' }, { action: 'open', title: 'Open Cinebell' }]
          : [{ action: 'open', title: 'Open Cinebell' }]
      });
    } catch {}
  }

  // PUSH 4 & 5: Next Chapters (Returning Seasons & Sequels) — Detected AND When Live on OTT
  const notifiedSeasonIds: string[] = Array.isArray(state.notifiedSeasonIds) ? [...state.notifiedSeasonIds] : [];
  const notifiedSeasonSet = new Set(notifiedSeasonIds);
  const seenChapterKeys = new Set<string>();
  const newChaptersDetected: Array<{ title: string; chapterTitle: string; alert: string; image: string; icon: string }> = [];
  const newChaptersLive: Array<{ title: string; chapterTitle: string; ott: string; url: string; alert: string; image: string; icon: string }> = [];

  for (const item of state.watchlist || []) {
    if (item.status !== 'Watched') continue;
    const alertText = item.nextChapter?.label || item.nextSeasonAlert;
    if (!alertText) continue;

    const chTitle = String(item.nextChapter?.title || item.title).trim();
    const dedupeKey = chTitle.toLowerCase();
    if (seenChapterKeys.has(dedupeKey)) continue;
    seenChapterKeys.add(dedupeKey);

    const isLive = Boolean(item.nextChapter?.isLive);
    const key = `${dedupeKey}:${isLive ? 'live' : 'detected'}:${alertText}`;
    if (!notifiedSeasonSet.has(key)) {
      notifiedSeasonSet.add(key);
      notifiedSeasonIds.push(key);
      const image = item.nextChapter?.backdrop || item.backdrop || item.nextChapter?.poster || item.poster || '';
      const icon = item.nextChapter?.poster || item.poster || '/icon-192.png';
      if (isLive) {
        newChaptersLive.push({
          title: item.title,
          chapterTitle: chTitle,
          ott: item.nextChapter?.ott || item.ott || 'OTT',
          url: item.url || '',
          alert: alertText,
          image,
          icon
        });
      } else {
        newChaptersDetected.push({ title: item.title, chapterTitle: chTitle, alert: alertText, image, icon });
      }
    }
  }
  state.notifiedSeasonIds = notifiedSeasonIds.slice(-250);

  if (newChaptersDetected.length > 0) {
    try {
      const top = newChaptersDetected[0];
      await sendPushToAll(redis, {
        title:
          newChaptersDetected.length === 1
            ? `Chapter Ahead • ${top.chapterTitle}`
            : `${newChaptersDetected.length} New Chapters • Detected`,
        body:
          newChaptersDetected.length === 1
            ? `${top.alert} — tracked from your Watched Vault.`
            : newChaptersDetected.slice(0, 2).map((x) => `${x.chapterTitle}: ${x.alert}`).join(' • '),
        url: '/?tab=cinebell',
        tag: 'cinemate-next-chapters-detected',
        image: top.image || '',
        icon: top.icon || '/icon-192.png',
        badge: '/badge-monochrome.png',
        vibrate: [50, 40, 80],
        actions: [{ action: 'open', title: 'Open Cinebell' }]
      });
    } catch {}
  }

  if (newChaptersLive.length > 0) {
    try {
      const top = newChaptersLive[0];
      await sendPushToAll(redis, {
        title:
          newChaptersLive.length === 1
            ? `New Chapter Live • ${top.chapterTitle}`
            : `${newChaptersLive.length} Returning Chapters • Now Live`,
        body:
          newChaptersLive.length === 1
            ? `Now streaming on ${top.ott} — pick up right where you left off.`
            : newChaptersLive.slice(0, 2).map((x) => `${x.chapterTitle} (${x.ott})`).join(' • '),
        url: '/?tab=cinebell',
        actionUrl: top.url || '/?tab=cinebell',
        tag: 'cinemate-next-chapters-live',
        image: top.image || '',
        icon: top.icon || '/icon-192.png',
        badge: '/badge-monochrome.png',
        vibrate: [80, 45, 130],
        actions: top.url
          ? [{ action: 'watch', title: 'Watch Now' }, { action: 'open', title: 'Open Cinebell' }]
          : [{ action: 'open', title: 'Open Cinebell' }]
      });
    } catch {}
  }

  if (added === 0) {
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
