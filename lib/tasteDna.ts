import type { ProfileMemory, WatchlistItem } from './types';
import { normalizeGenresForDisplay, splitOttList } from './formatChat';

export interface VaultTasteDna {
  totalTitles: number;
  mov: number;
  ser: number;
  estHours: number;
  avg: string;
  fiveStarCount: number;
  topGenres: string[];
  topOtt: string;
  topOttPct: number;
  crownJewel: WatchlistItem | null;
  topLovedTitles: string[];
}

function normTitle(t?: string): string {
  return String(t || '')
    .replace(/\s*\(\d{4}.*?\)\s*$/, '')
    .trim()
    .toLowerCase();
}

function parseMins(rt?: string, fallback = 125): number {
  const hm = String(rt || '').match(/(\d+)\s*h\s*(\d+)?\s*m?/i);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2] || 0);
  const mOnly = String(rt || '').match(/(\d+)\s*m/i);
  return mOnly ? Number(mOnly[1]) : fallback;
}

export function getEffectiveRating(item: WatchlistItem): number {
  const base = Number(item.rating || 0);
  const parts = Array.isArray(item.parts) ? item.parts : [];
  const watchedPartRatings = parts
    .filter((p) => p.status === 'Watched' && Number(p.rating || 0) > 0)
    .map((p) => Number(p.rating || 0));
  if (!watchedPartRatings.length) return base;
  const maxPart = Math.max(...watchedPartRatings);
  return Math.max(base, maxPart);
}

export function computeVaultTasteDna(
  vault: WatchlistItem[],
  profileMemory?: ProfileMemory
): VaultTasteDna {
  const favSet = new Set((profileMemory?.watchedAndLoved || []).map((t) => normTitle(t)).filter(Boolean));
  const isFav = (title?: string) => favSet.has(normTitle(title));

  let mov = 0;
  let ser = 0;
  let estMins = 0;
  const genreWeights: Record<string, number> = {};
  const ottCounts: Record<string, number> = {};
  let totalOttMentions = 0;

  vault.forEach((x) => {
    const watchedParts = Array.isArray(x.parts) ? x.parts.filter((p) => p.status === 'Watched') : [];
    if (x.type === 'series') {
      ser += 1;
      const seasonMult = watchedParts.length > 0 ? watchedParts.length : 1;
      estMins += seasonMult * 240;
    } else if (watchedParts.length >= 2) {
      mov += watchedParts.length;
      watchedParts.forEach((p) => {
        estMins += parseMins(p.runtime, 120);
      });
    } else {
      mov += 1;
      estMins += parseMins(x.runtime, 125);
    }

    const effRating = getEffectiveRating(x);
    const favBoost = isFav(x.title) ? 1.8 : 0;
    const ratingWeight =
      effRating >= 4.5 ? 2.5 : effRating >= 4 ? 1.6 : effRating >= 3 ? 1.0 : effRating > 0 ? 0.6 : 1.0;
    const totalWeight = ratingWeight + favBoost;

    normalizeGenresForDisplay(x.genres, profileMemory?.extraGenres || [], false).forEach((g) => {
      if (g && g !== 'Watched & Loved') {
        genreWeights[g] = (genreWeights[g] || 0) + totalWeight;
      }
    });

    const addOtt = (raw?: string) => {
      splitOttList(raw).forEach((plat) => {
        if (plat && plat !== 'Check OTT') {
          ottCounts[plat] = (ottCounts[plat] || 0) + 1;
          totalOttMentions += 1;
        }
      });
    };

    if (watchedParts.length > 0 && watchedParts.some((p) => p.ott)) {
      watchedParts.forEach((p) => addOtt(p.ott || x.ott));
    } else if (x.ott && x.ott !== 'Check OTT') {
      addOtt(x.ott);
    }
  });

  const rated = vault.filter((x) => getEffectiveRating(x) > 0);
  const avg = rated.length
    ? (rated.reduce((a, b) => a + getEffectiveRating(b), 0) / rated.length).toFixed(1)
    : '—';
  const fiveStarCount = rated.filter((x) => getEffectiveRating(x) >= 4.5).length;

  const topGenres = Object.entries(genreWeights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map((e) => e[0]);

  const sortedOtts = Object.entries(ottCounts).sort((a, b) => b[1] - a[1]);
  const topOtt = sortedOtts[0]?.[0] || '';
  const topOttPct =
    sortedOtts[0] && totalOttMentions > 0 ? Math.round((sortedOtts[0][1] / totalOttMentions) * 100) : 0;

  const sortedByPrestige = [...vault].sort((a, b) => {
    const favDiff = (isFav(b.title) ? 1 : 0) - (isFav(a.title) ? 1 : 0);
    if (favDiff !== 0) return favDiff;
    const ratingDiff = getEffectiveRating(b) - getEffectiveRating(a);
    if (ratingDiff !== 0) return ratingDiff;
    const dateDiff = String(b.watchedAt || '').localeCompare(String(a.watchedAt || ''));
    if (dateDiff !== 0) return dateDiff;
    return (b.poster ? 1 : 0) - (a.poster ? 1 : 0);
  });

  const crownJewel = sortedByPrestige[0] || null;
  const topLovedTitles = sortedByPrestige.slice(0, 5).map((x) => x.title);

  return {
    totalTitles: mov + ser,
    mov,
    ser,
    estHours: Math.max(1, Math.round(estMins / 60)),
    avg,
    fiveStarCount,
    topGenres,
    topOtt,
    topOttPct,
    crownJewel,
    topLovedTitles
  };
}
