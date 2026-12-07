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

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12'
};

export function extractIsoDate(text?: string): string {
  const s = String(text || '').trim();
  const iso = s.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  // Match "Jan 15, 2027" / "January 8, 2027"
  const mdy = s.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i);
  if (mdy) {
    const mm = MONTH_MAP[mdy[1].toLowerCase()];
    if (mm) return `${mdy[3]}-${mm}-${String(mdy[2]).padStart(2, '0')}`;
  }
  // Match "15 Jan 2027" / "8 January 2027"
  const dmy = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?,?\s+(20\d{2})\b/i);
  if (dmy) {
    const mm = MONTH_MAP[dmy[2].toLowerCase()];
    if (mm) return `${dmy[3]}-${mm}-${String(dmy[1]).padStart(2, '0')}`;
  }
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
  if (!pt) return false;
  const blob = `${pt.year || ''} ${pt.runtime || ''} ${pt.ott || ''} ${pt.note || ''} ${pt.label || ''} ${pt.status || ''}`.toLowerCase();
  const iso = extractIsoDate(blob);
  if (iso) {
    const d = daysUntilDate(iso);
    if (d !== null && d > 0) return true;
  }
  const yrMatch = String(pt.year || '').match(/\b(20\d{2})\b/);
  const curYear = new Date(Date.now() + 5.5 * 3600000).getUTCFullYear();
  if (yrMatch && Number(yrMatch[1]) > curYear) return true;
  if (/\b(upcoming|tba|tbd|announced|coming soon|in production|in theatres|in theaters|theatrical release|expected|renewed)\b/i.test(blob)) {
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
    expectedYear?: string; // Year-only announcement e.g. "2027"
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

    const rawOttClean = chapter.ott && !/theatre|theater|theatrical|tba|upcoming/i.test(chapter.ott) ? chapter.ott : '';
    const cleanOtt = rawOttClean || (chapter.kind === 'season' ? parentItem?.ott || 'Check OTT' : 'OTT TBA');

    // Panchayat-style unified merge: merge auto-queued sequels & returning seasons directly into parentItem
    // as a swipeable multi-part card (Half-Watched when prior parts are Watched) instead of creating a duplicate card.
    if (parentItem) {
      const existingParts: any[] = Array.isArray(parentItem.parts) ? [...parentItem.parts] : [];
      const inferPartLabel = (titleStr: string, idxFallback: number): string => {
        const sMatch = titleStr.match(/season\s+(\d+)/i);
        if (sMatch) return `S${sMatch[1]}`;
        const scamMatch = titleStr.match(/^(scam\s+\d{4})\b/i);
        if (scamMatch) return scamMatch[1];
        const pcMatch = titleStr.match(/\b(part|chapter)\s+(\d+)/i);
        if (pcMatch) return `${pcMatch[1][0].toUpperCase()}${pcMatch[1].slice(1).toLowerCase()} ${pcMatch[2]}`;
        return chapter.kind === 'season' ? `S${idxFallback}` : `Part ${idxFallback}`;
      };

      if (existingParts.length === 0) {
        const firstLabel =
          parentItem.type === 'series'
            ? 'S1'
            : 'Part 1';
        existingParts.push({
          label: firstLabel,
          title: parentTitle || parentItem.title,
          year: String(parentItem.year || '').trim(),
          runtime: String(parentItem.runtime || '').trim(),
          ott: String(parentItem.ott || '').trim(),
          poster: String(parentItem.poster || '').trim(),
          backdrop: String(parentItem.backdrop || '').trim(),
          note: String(parentItem.hook || '').trim(),
          status: parentItem.status === 'Watched' ? 'Watched' : 'To Watch',
          ...(parentItem.rating ? { rating: parentItem.rating } : {})
        });
      }

      const newLabel = inferPartLabel(chTitle, existingParts.length + 1);
      const matchPartIdx = existingParts.findIndex(
        (pt: any) =>
          normTitle(pt?.title) === chKey ||
          String(pt?.label || '').trim().toLowerCase() === newLabel.toLowerCase()
      );

      if (matchPartIdx >= 0) {
        const curPt = existingParts[matchPartIdx];
        if (String(curPt?.status || '').toLowerCase() === 'watched') {
          return 'skipped';
        }
        curPt.title = chTitle || curPt.title;
        curPt.year = ottDate.slice(0, 4) || curPt.year;
        if (cleanOtt && cleanOtt !== 'Check OTT') curPt.ott = cleanOtt;
        if (chapter.poster && !curPt.poster) curPt.poster = chapter.poster;
        if (chapter.backdrop && !curPt.backdrop) curPt.backdrop = chapter.backdrop;
        if (chapter.note && !curPt.note) curPt.note = chapter.note;
      } else {
        existingParts.push({
          label: newLabel,
          title: chTitle,
          year: ottDate.slice(0, 4),
          runtime: '',
          ott: cleanOtt,
          poster: chapter.poster || '',
          backdrop: chapter.backdrop || '',
          note: chapter.note || `Auto-queued from ${parentTitle} — drops on ${cleanOtt} (${formatShortDate(ottDate)}).`,
          status: 'To Watch'
        });
      }

      parentItem.parts = existingParts;
      const yrs = existingParts
        .map((pt: any) => String(pt?.year || '').match(/\b(19\d{2}|20\d{2})\b/)?.[1])
        .filter(Boolean)
        .map(Number);
      if (yrs.length >= 1) {
        const minY = Math.min(...yrs);
        const maxY = Math.max(...yrs);
        parentItem.year = minY === maxY ? String(minY) : `${minY}–${maxY}`;
      }

      const wParts = existingParts.filter((pt: any) => String(pt?.status || '').toLowerCase() === 'watched');
      const uParts = existingParts.filter((pt: any) => String(pt?.status || '').toLowerCase() !== 'watched');
      if (wParts.length > 0 && uParts.length > 0) {
        parentItem.status = 'Half-Watched';
        const wLbl = wParts.length > 1 ? `${wParts[0].label}–${wParts[wParts.length - 1].label}` : wParts[0].label;
        const uLbl = uParts.map((pt: any) => pt.label).join(', ');
        parentItem.progressNote = `Watched ${wLbl} • Up Next: ${uLbl}`;
      } else if (uParts.length > 0) {
        parentItem.status = 'To Watch';
      }

      parentItem.section = 'active';
      parentItem.releaseDate = ottDate;
      parentItem.ottTag = ottDiff <= 0 ? 'Included' : 'Auto-Queued';
      if (cleanOtt && cleanOtt !== 'Check OTT' && !parentItem.ott) parentItem.ott = cleanOtt;
      parentItem.updatedAt = nowIso;

      // Remove any previously auto-created standalone duplicate card for this chapter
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

  const theatreDiff = theatreDate ? daysUntilDate(theatreDate) : null;

  // CASE B1: Theatrical date within <= 60 days (or already in theatres awaiting OTT) -> Next Chapters
  if (isTheatricalOnly && theatreDate && theatreDiff !== null && theatreDiff <= 60) {
    removeFromRadar();
    const dateFmt = formatShortDate(theatreDate) || theatreDate;
    const label = theatreDiff < 0 ? 'In Theatres • Awaiting OTT' : `In Theatres • ${dateFmt}`;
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
        ott: 'In Theatres'
      };
    }
    return 'nextChapters';
  }

  // CASE B2: Confirmed India OTT date 46..60 days away -> Next Chapters
  if (ottDate && ottDiff !== null && ottDiff > 45 && ottDiff <= 60) {
    removeFromRadar();
    const dateFmt = formatShortDate(ottDate) || ottDate;
    const cleanOtt = (chapter.ott && !/theatre|theater|theatrical|tba|upcoming/i.test(chapter.ott) ? chapter.ott : '') || (chapter.kind === 'season' ? parentItem?.ott || 'OTT' : 'OTT TBA');
    const label = `${cleanOtt} • ${dateFmt}`;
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

  // CASE C: Date TBA, Year-Only, OR confirmed Theatrical/OTT date > 60 days away -> Cineradar
  if (parentItem && parentItem.nextChapter && !parentItem.nextChapter.releaseDate && !parentItem.nextChapter.theatricalDate) {
    delete parentItem.nextChapter;
    delete parentItem.nextSeasonAlert;
  }
  const existingRadar = state.cineradar.find((r: RadarItem) => normTitle(r.title) === chKey);
  const cleanRadarOtt =
    chapter.ott && !/tba|check ott|theatre|theater|theatrical|upcoming/i.test(chapter.ott)
      ? chapter.ott
      : chapter.kind === 'season'
      ? parentItem?.ott || ''
      : '';
  const expYear = String(chapter.expectedYear || '').match(/\b(20\d{2})\b/)?.[1] || (ottDate ? ottDate.slice(0, 4) : theatreDate ? theatreDate.slice(0, 4) : '');
  const computedLabel =
    isTheatricalOnly && theatreDate
      ? `In Theatres • ${formatShortDate(theatreDate) || theatreDate}`
      : ottDate
      ? `${cleanRadarOtt || 'OTT'} • ${formatShortDate(ottDate) || ottDate}`
      : expYear
      ? `Expected ${expYear}`
      : chapter.label || (chapter.kind === 'season' ? 'Renewed • Date TBA' : 'Confirmed • Date TBA');

  if (existingRadar) {
    if (cleanRadarOtt) {
      existingRadar.ott = cleanRadarOtt;
    } else if (
      chapter.kind === 'sequel' &&
      existingRadar.ott &&
      parentItem?.ott &&
      existingRadar.ott.trim().toLowerCase() === String(parentItem.ott).trim().toLowerCase()
    ) {
      existingRadar.ott = '';
    }
    if (ottDate) existingRadar.releaseDate = ottDate;
    if (theatreDate) existingRadar.theatricalDate = theatreDate;
    if (expYear) existingRadar.expectedYear = expYear;
    existingRadar.isTheatrical = isTheatricalOnly;
    existingRadar.label = computedLabel;
    if (chapter.poster && !existingRadar.poster) existingRadar.poster = chapter.poster;
    if (chapter.backdrop && !existingRadar.backdrop) existingRadar.backdrop = chapter.backdrop;
    if (chapter.note) existingRadar.note = chapter.note;
    existingRadar.lastCheckedAt = nowIso;
  } else {
    state.cineradar.push({
      id: 'rad_' + Math.random().toString(36).slice(2, 10),
      title: chTitle,
      parentTitle: parentTitle || chTitle,
      parentId: parentItem?.id || '',
      kind: chapter.kind,
      type: chapter.kind === 'sequel' ? 'movie' : parentItem?.type || 'series',
      label: computedLabel,
      ott: cleanRadarOtt,
      releaseDate: ottDate || '',
      theatricalDate: theatreDate || '',
      expectedYear: expYear || '',
      isTheatrical: isTheatricalOnly,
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
      const blob = `${pt.year || ''} ${pt.runtime || ''} ${pt.ott || ''} ${pt.note || ''} ${pt.label || ''}`;
      const iso = extractIsoDate(blob);
      const isTheatre = /\b(theatres?|theaters?|cinemas|theatrical)\b/i.test(blob);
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
    const keptYears = kept
      .map((p: any) => String(p?.year || '').match(/\b(19\d{2}|20\d{2})\b/)?.[1])
      .filter(Boolean)
      .map(Number);
    if (keptYears.length >= 1) {
      const minY = Math.min(...keptYears);
      const maxY = Math.max(...keptYears);
      item.year = minY === maxY ? String(minY) : `${minY}–${maxY}`;
    }
    const anyUnwatchedKept = kept.some((p: any) => String(p?.status || '').toLowerCase() !== 'watched');
    if (!anyUnwatchedKept) {
      item.status = 'Watched';
      item.progressNote = '';
      if (!item.watchedAt) item.watchedAt = new Date().toISOString().slice(0, 10);
    }
  }

  return { extractedCount: routes.length, routes };
}
