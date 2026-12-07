// Unified Cineradar -> New Chapters -> Auto-Cinephile (45d) -> Premiere Calendar (30d) -> Streaming Now (0d) engine

import type { RadarItem } from './types';

function normTitle(t?: string): string {
  return String(t || '')
    .replace(/\s*\(\d{4}(?:[–-]\d{4})?\)\s*$/, '')
    .trim()
    .toLowerCase();
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function extractIsoDate(text?: string): string {
  const s = String(text || '').trim();
  const iso = s.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  return '';
}

export function daysUntilDate(iso?: string): number | null {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  if (Number.isNaN(target)) return null;
  const nowIst = Date.now() + 5.5 * 3600000;
  const todayStr = new Date(nowIst).toISOString().slice(0, 10);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const todayStart = new Date(ty, tm - 1, td).getTime();
  return Math.round((target - todayStart) / 86400000);
}

export function isPartUpcoming(pt: any): boolean {
  if (!pt || String(pt.status || '').toLowerCase() === 'watched') return false;
  const blob = `${pt.year || ''} ${pt.ott || ''} ${pt.note || ''} ${pt.label || ''} ${pt.status || ''}`.toLowerCase();
  const iso = extractIsoDate(blob);
  if (iso) {
    const d = daysUntilDate(iso);
    if (d !== null && d > 0) return true;
  }
  const yrMatch = String(pt.year || '').match(/\b(20\d{2})\b/);
  const curYear = new Date(Date.now() + 5.5 * 3600000).getUTCFullYear();
  if (yrMatch && Number(yrMatch[1]) > curYear) return true;
  if (/\b(upcoming|tba|tbd|announced|coming soon|in production|in theatres|in theaters|expected|renewed)\b/i.test(blob)) {
    return true;
  }
  return false;
}

export function routeUpcomingChapter(
  state: any,
  parentItem: any,
  chapter: {
    title: string;
    kind: 'sequel' | 'season';
    ott?: string;
    releaseDate?: string; // India OTT date YYYY-MM-DD
    theatricalDate?: string; // Theatrical date YYYY-MM-DD
    isTheatrical?: boolean;
    note?: string;
    poster?: string;
    backdrop?: string;
    label?: string;
  }
): 'radar' | 'nextChapters' | 'autoCinephile' | 'skipped' {
  state.cineradar = Array.isArray(state.cineradar) ? state.cineradar : [];
  state.watchlist = Array.isArray(state.watchlist) ? state.watchlist : [];
  const dismissedSet = new Set(
    (state.dismissed || []).map((d: any) => normTitle(d?.title))
  );

  const chTitle = String(chapter.title || '').trim();
  const chKey = normTitle(chTitle);
  if (!chKey || dismissedSet.has(chKey)) return 'skipped';

  const nowIso = new Date().toISOString();
  const parentTitle = String(parentItem?.title || '').trim();
  const ottDate = extractIsoDate(chapter.releaseDate);
  const theatreDate = extractIsoDate(chapter.theatricalDate);
  const ottDiff = ottDate ? daysUntilDate(ottDate) : null;
  const isTheatricalOnly = Boolean((chapter.isTheatrical || theatreDate) && !ottDate);

  // Helper: remove any existing Cineradar entry for this chapter
  const removeFromRadar = () => {
    state.cineradar = state.cineradar.filter(
      (r: RadarItem) => normTitle(r.title) !== chKey
    );
  };

  // CASE A: Confirmed India OTT Date within 45 days (and not expired > 7 days ago) -> Auto-add to Cinephile!
  if (ottDate && ottDiff !== null && ottDiff <= 45 && ottDiff >= -7) {
    removeFromRadar();
    if (parentItem && normTitle(parentItem.nextChapter?.title) === chKey) {
      delete parentItem.nextChapter;
      delete parentItem.nextSeasonAlert;
    }

    const cleanOtt = chapter.ott && !/theatre|theater|tba/i.test(chapter.ott) ? chapter.ott : parentItem?.ott || 'Check OTT';

    // If parentItem is ALREADY an active (non-Watched, e.g. Half-Watched) swipeable card in Cinephile,
    // update its releaseDate in place so it appears in Streaming Now / Premiere Calendar without creating a duplicate card.
    if (parentItem && parentItem.status !== 'Watched' && chapter.kind === 'season') {
      parentItem.section = 'active';
      parentItem.releaseDate = ottDate;
      if (cleanOtt && cleanOtt !== 'Check OTT' && !parentItem.ott) parentItem.ott = cleanOtt;
      parentItem.updatedAt = nowIso;
      // Remove any previously auto-created duplicate card for this season
      state.watchlist = state.watchlist.filter(
        (w: any) => !(w.id !== parentItem.id && normTitle(w.title) === chKey && String(w.id || '').startsWith('auto_'))
      );
      return 'autoCinephile';
    }

    const existingWl = state.watchlist.find(
      (w: any) => normTitle(w.title) === chKey && w.status !== 'Watched'
    );
    const alreadyWatched = state.watchlist.find(
      (w: any) => normTitle(w.title) === chKey && w.status === 'Watched'
    );
    if (alreadyWatched) return 'skipped';

    if (existingWl) {
      existingWl.section = 'active';
      existingWl.releaseDate = ottDate;
      if (cleanOtt && cleanOtt !== 'Check OTT') existingWl.ott = cleanOtt;
      existingWl.ottTag = ottDiff <= 0 ? 'Included' : 'Auto-Queued';
      existingWl.updatedAt = nowIso;
    } else {
      state.watchlist.push({
        id: 'auto_' + Math.random().toString(36).slice(2, 10),
        type: chapter.kind === 'sequel' ? 'movie' : parentItem?.type || 'series',
        section: 'active',
        title: chTitle,
        year: ottDate.slice(0, 4),
        ott: cleanOtt,
        ottTag: ottDiff <= 0 ? 'Included' : 'Auto-Queued',
        runtime: '',
        genres: Array.isArray(parentItem?.genres) ? parentItem.genres : [],
        language: parentItem?.language || 'Hindi',
        mood: Array.isArray(parentItem?.mood) ? parentItem.mood : [],
        hook: chapter.note || `Auto-queued from ${parentTitle} — drops on ${cleanOtt} (${formatShortDate(ottDate)}).`,
        poster: chapter.poster || '',
        backdrop: chapter.backdrop || '',
        url: '',
        status: 'To Watch',
        releaseDate: ottDate,
        addedAt: nowIso,
        updatedAt: nowIso
      });
    }
    return 'autoCinephile';
  }

  // CASE B: Theatre date announced OR India OTT date > 45 days away -> New Chapters
  if (isTheatricalOnly && theatreDate) {
    removeFromRadar();
    const dateFmt = formatShortDate(theatreDate) || theatreDate;
    const label = `In Theatres • ${dateFmt}`;
    if (parentItem) {
      parentItem.nextSeasonAlert = label;
      parentItem.nextChapter = {
        kind: chapter.kind,
        title: chTitle,
        label,
        releaseDate: '',
        theatricalDate: theatreDate,
        isTheatrical: true,
        isLive: false,
        poster: chapter.poster || '',
        backdrop: chapter.backdrop || '',
        ott: chapter.ott || 'In Theatres'
      };
    }
    return 'nextChapters';
  }

  if (ottDate && ottDiff !== null && ottDiff > 45) {
    removeFromRadar();
    const dateFmt = formatShortDate(ottDate) || ottDate;
    const cleanOtt = chapter.ott || parentItem?.ott || 'OTT';
    const label = `${cleanOtt} • ${dateFmt} (in ${ottDiff}d)`;
    if (parentItem) {
      parentItem.nextSeasonAlert = label;
      parentItem.nextChapter = {
        kind: chapter.kind,
        title: chTitle,
        label,
        releaseDate: ottDate,
        theatricalDate: theatreDate || '',
        isTheatrical: false,
        isLive: false,
        poster: chapter.poster || '',
        backdrop: chapter.backdrop || '',
        ott: cleanOtt
      };
    }
    return 'nextChapters';
  }

  // CASE C: Confirmed / Announced WITHOUT a date yet -> Cineradar (Date TBA)
  if (parentItem && parentItem.nextChapter && !parentItem.nextChapter.releaseDate && !parentItem.nextChapter.theatricalDate) {
    delete parentItem.nextChapter;
    delete parentItem.nextSeasonAlert;
  }
  const existingRadar = state.cineradar.find((r: RadarItem) => normTitle(r.title) === chKey);
  const label = chapter.label || (chapter.kind === 'season' ? 'Renewed • Date TBA' : 'Confirmed • Date TBA');
  if (existingRadar) {
    if (chapter.ott && !existingRadar.ott) existingRadar.ott = chapter.ott;
    if (chapter.poster && !existingRadar.poster) existingRadar.poster = chapter.poster;
    if (chapter.backdrop && !existingRadar.backdrop) existingRadar.backdrop = chapter.backdrop;
    if (chapter.note && !existingRadar.note) existingRadar.note = chapter.note;
    existingRadar.lastCheckedAt = nowIso;
  } else {
    state.cineradar.push({
      id: 'rad_' + Math.random().toString(36).slice(2, 10),
      title: chTitle,
      parentTitle: parentTitle || chTitle,
      parentId: parentItem?.id || '',
      kind: chapter.kind,
      type: chapter.kind === 'sequel' ? 'movie' : parentItem?.type || 'series',
      label,
      ott: chapter.ott && !/tba|check ott/i.test(chapter.ott) ? chapter.ott : parentItem?.ott || '',
      poster: chapter.poster || '',
      backdrop: chapter.backdrop || '',
      note: chapter.note || `Confirmed next chapter following ${parentTitle || chTitle}.`,
      addedAt: nowIso,
      lastCheckedAt: nowIso
    });
  }
  return 'radar';
}

export function extractUpcomingFromWatchedItem(state: any, item: any): {
  extractedCount: number;
  routes: string[];
} {
  if (!item || !Array.isArray(item.parts) || item.parts.length < 2) {
    return { extractedCount: 0, routes: [] };
  }
  const hasWatchedPart =
    item.status === 'Watched' ||
    item.status === 'Half-Watched' ||
    item.parts.some((p: any) => String(p?.status || '').toLowerCase() === 'watched');
  if (!hasWatchedPart) return { extractedCount: 0, routes: [] };

  const kept: any[] = [];
  const routes: string[] = [];

  for (const pt of item.parts) {
    if (isPartUpcoming(pt)) {
      const blob = `${pt.year || ''} ${pt.ott || ''} ${pt.note || ''}`;
      const iso = extractIsoDate(blob);
      const isTheatre = /\b(theatre|theater|cinemas|theatrical)\b/i.test(blob);
      const r = routeUpcomingChapter(state, item, {
        title: String(pt.title || `${item.title} — ${pt.label}`).trim(),
        kind: item.type === 'series' ? 'season' : 'sequel',
        ott: String(pt.ott || '').trim(),
        releaseDate: isTheatre ? '' : iso,
        theatricalDate: isTheatre ? iso : '',
        isTheatrical: isTheatre,
        note: String(pt.note || '').trim(),
        poster: String((pt as any).poster || '').trim(),
        backdrop: String((pt as any).backdrop || '').trim()
      });
      routes.push(r);
    } else {
      kept.push(pt);
    }
  }

  if (routes.length > 0) {
    item.parts = kept.length >= 2 ? kept : [];
    const anyUnwatchedKept = kept.some((p: any) => String(p?.status || '').toLowerCase() !== 'watched');
    if (!anyUnwatchedKept) {
      item.status = 'Watched';
      item.progressNote = '';
      if (!item.watchedAt) item.watchedAt = new Date().toISOString().slice(0, 10);
    }
  }

  return { extractedCount: routes.length, routes };
}
