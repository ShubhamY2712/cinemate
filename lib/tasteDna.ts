import type { ProfileMemory, WatchlistItem } from './types';
import { normalizeGenresForDisplay, getDisplayOtt, splitOttList } from './formatChat';

export interface TopPerformerStat {
  name: string;
  count: number;
  score: number;
  avgRating: number;
  profileUrl?: string;
  sampleTitles: string[];
}

export interface GenreShareStat {
  name: string;
  pct: number;
}

export interface VaultTasteDna {
  totalTitles: number;
  totalCards: number;
  mov: number;
  ser: number;
  theatreCount: number;
  estHours: number;
  avg: string;
  fiveStarCount: number;
  goatCount: number;
  topGenres: string[];
  topGenreShares: GenreShareStat[];
  topOtt: string;
  topOttPct: number;
  crownJewel: WatchlistItem | null;
  topLovedTitles: string[];
  topActors: TopPerformerStat[];
  topActresses: TopPerformerStat[];
  fingerprint: string;
}

function normTitle(t?: string): string {
  return String(t || '')
    .replace(/\s*\(\d{4}.*?\)\s*$/, '')
    .trim()
    .toLowerCase();
}

function parseMins(rt?: string, fallback = 125): number {
  const s = String(rt || '');
  const hm = s.match(/(\d+)\s*h\s*(\d+)?\s*m?/i);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2] || 0);
  const mOnly = s.match(/(\d+)\s*m/i);
  if (mOnly) return Number(mOnly[1]);
  return fallback;
}

function parseSeriesMins(item: WatchlistItem, watchedParts: Array<{ runtime?: string }>): number {
  const parentEpMatch = String(item.runtime || '').match(/~?(\d+)\s*m\s*\/\s*ep/i);
  const defaultMinsPerEp = parentEpMatch ? Math.max(15, Math.min(75, Number(parentEpMatch[1]))) : 42;

  if (watchedParts.length > 0) {
    let total = 0;
    watchedParts.forEach((p) => {
      const partEpLenMatch = String(p.runtime || '').match(/~?(\d+)\s*m\s*\/\s*ep/i);
      const partMinsPerEp = partEpLenMatch
        ? Math.max(15, Math.min(75, Number(partEpLenMatch[1])))
        : defaultMinsPerEp;
      const epMatch = String(p.runtime || '').match(/(\d+)\s*(?:ep|episode)/i);
      if (epMatch) {
        total += Number(epMatch[1]) * partMinsPerEp;
      } else {
        total += 6 * partMinsPerEp; // realistic 6-ep average season fallback
      }
    });
    return total;
  }

  const epMatch = String(item.runtime || '').match(/(\d+)\s*(?:ep|episode)/i);
  if (epMatch) return Number(epMatch[1]) * defaultMinsPerEp;
  const seasonMatch = String(item.runtime || '').match(/(\d+)\s*season/i);
  const seasons = seasonMatch ? Number(seasonMatch[1]) : 1;
  return seasons * 6 * defaultMinsPerEp;
}

export function isGoatItem(item: WatchlistItem): boolean {
  if (item.isMasterpiece && Number(item.rating || 0) >= 5) return true;
  if (item.isMasterpiece && !Array.isArray(item.parts)) return true;
  const parts = Array.isArray(item.parts) ? item.parts : [];
  return parts.some((p) => p.status === 'Watched' && Boolean(p.isMasterpiece));
}

export function getEffectiveRating(item: WatchlistItem): number {
  const base = Number(item.rating || 0);
  const parts = Array.isArray(item.parts) ? item.parts : [];
  const watchedPartRatings = parts
    .filter((p) => p.status === 'Watched' && Number(p.rating || 0) > 0)
    .map((p) => Number(p.rating || 0));
  if (!watchedPartRatings.length) return base;
  const avgPart = watchedPartRatings.reduce((a, b) => a + b, 0) / watchedPartRatings.length;
  return Number(avgPart.toFixed(2));
}

export function computeVaultTasteDna(
  vault: WatchlistItem[],
  profileMemory?: ProfileMemory
): VaultTasteDna {
  const favSet = new Set((profileMemory?.watchedAndLoved || []).map((t) => normTitle(t)).filter(Boolean));
  const isFav = (title?: string) => favSet.has(normTitle(title));

  let mov = 0;
  let ser = 0;
  let theatreCount = 0;
  let goatCount = 0;
  let estMins = 0;
  const genreWeights: Record<string, number> = {};
  const ottCounts: Record<string, number> = {};
  let totalOttMentions = 0;

  type PerfAcc = {
    name: string;
    count: number;
    score: number;
    ratingSum: number;
    ratingCount: number;
    profileUrl?: string;
    titles: Set<string>;
  };
  const actorMap: Record<string, PerfAcc> = {};
  const actressMap: Record<string, PerfAcc> = {};

  vault.forEach((x) => {
    const watchedParts = Array.isArray(x.parts) ? x.parts.filter((p) => p.status === 'Watched') : [];
    const partMultiplier =
      x.type === 'series' ? 1 : watchedParts.length >= 2 ? watchedParts.length : 1;

    if (x.type === 'series') {
      ser += 1;
      estMins += parseSeriesMins(x, watchedParts);
    } else if (watchedParts.length >= 2) {
      mov += watchedParts.length;
      watchedParts.forEach((p) => {
        estMins += parseMins(p.runtime, 125);
      });
    } else {
      mov += 1;
      estMins += parseMins(x.runtime, 125);
    }

    if (x.watchedVia === 'theatre') {
      theatreCount += 1;
    }

    const effRating = getEffectiveRating(x);
    const itemIsGoat = isGoatItem(x);
    if (itemIsGoat) goatCount += 1;
    const favBoost = isFav(x.title) ? 1.8 : 0;
    const ratingWeight = itemIsGoat
      ? 3.5
      : effRating >= 4.5 ? 2.5 : effRating >= 4 ? 1.7 : effRating >= 3 ? 1.0 : effRating > 0 ? 0.55 : 1.0;
    const totalWeight = ratingWeight + favBoost;

    // Normalized per-title genre weighting so multi-tagged titles don't inflate broad tags like Drama
    const cleanGenres = normalizeGenresForDisplay(x.genres, profileMemory?.extraGenres || [], false).filter(
      (g) => g && g !== 'Watched & Loved'
    );
    if (cleanGenres.length > 0) {
      const baseShare = totalWeight / cleanGenres.length;
      cleanGenres.forEach((g, idx) => {
        const primaryBoost = idx === 0 ? 1.25 : 1.0;
        genreWeights[g] = (genreWeights[g] || 0) + baseShare * primaryBoost;
      });
    }

    // OTT counts (skip theatre-only entries if ott is empty/Theatre)
    const addOtt = (raw?: string) => {
      splitOttList(raw).forEach((plat) => {
        if (plat && plat !== 'Check OTT' && !/^theatre/i.test(plat)) {
          ottCounts[plat] = (ottCounts[plat] || 0) + 1;
          totalOttMentions += 1;
        }
      });
    };

    const resolvedOtt = getDisplayOtt(x.ott, x.language);
    if (watchedParts.length > 0 && watchedParts.some((p) => p.ott)) {
      watchedParts.forEach((p) => addOtt(getDisplayOtt(p.ott || x.ott, x.language)));
    } else if (resolvedOtt && resolvedOtt !== 'Check OTT') {
      addOtt(resolvedOtt);
    }

    // Weighted Actor (gender=2) & Actress (gender=1) stats from backend castProfiles
    const profiles = Array.isArray(x.castProfiles) ? x.castProfiles : [];
    if (profiles.length > 0) {
      const seenPerTitle = new Set<string>();
      profiles.slice(0, 8).forEach((cp, billingIdx) => {
        const name = String(cp?.name || '').trim();
        const gender = Number(cp?.gender || 0);
        if (!name || (gender !== 1 && gender !== 2)) return;
        const key = name.toLowerCase();
        if (seenPerTitle.has(key)) return;
        seenPerTitle.add(key);

        const billingWeight = billingIdx < 2 ? 1.25 : billingIdx < 4 ? 1.0 : 0.75;
        const targetMap = gender === 1 ? actressMap : actorMap;
        if (!targetMap[key]) {
          targetMap[key] = {
            name,
            count: 0,
            score: 0,
            ratingSum: 0,
            ratingCount: 0,
            profileUrl: cp.profileUrl || '',
            titles: new Set<string>()
          };
        }
        const acc = targetMap[key];
        acc.count += partMultiplier;
        acc.score += totalWeight * billingWeight * (1 + (partMultiplier - 1) * 0.45);
        if (effRating > 0) {
          acc.ratingSum += effRating;
          acc.ratingCount += 1;
        }
        if (!acc.profileUrl && cp.profileUrl) acc.profileUrl = cp.profileUrl;
        acc.titles.add(x.title);
      });
    }
  });

  const rated = vault.filter((x) => getEffectiveRating(x) > 0);
  const avg = rated.length
    ? (rated.reduce((a, b) => a + getEffectiveRating(b), 0) / rated.length).toFixed(1)
    : '—';
  const fiveStarCount = rated.filter((x) => getEffectiveRating(x) >= 4.5).length;

  const sortedGenres = Object.entries(genreWeights).sort((a, b) => b[1] - a[1]);
  const totalGenreWeight = sortedGenres.reduce((s, [, w]) => s + w, 0) || 1;
  const topGenres = sortedGenres.slice(0, 3).map((e) => e[0]);
  const topGenreShares: GenreShareStat[] = sortedGenres.slice(0, 4).map(([name, w]) => ({
    name,
    pct: Math.max(1, Math.round((w / totalGenreWeight) * 100))
  }));

  const sortedOtts = Object.entries(ottCounts).sort((a, b) => b[1] - a[1]);
  const topOtt = sortedOtts[0]?.[0] || '';
  const topOttPct =
    sortedOtts[0] && totalOttMentions > 0 ? Math.round((sortedOtts[0][1] / totalOttMentions) * 100) : 0;

  // Dynamic composite prestige scoring for Crown Jewel (auto-computed, no manual pin)
  const prestigeScore = (x: WatchlistItem): number => {
    const eff = getEffectiveRating(x);
    const goat = isGoatItem(x) ? 6.0 : 0;
    const fav = isFav(x.title) ? 3.5 : 0;
    const reviewBonus = x.userReview && x.userReview.trim().length >= 8 ? 0.35 : 0;
    const theatreBonus = x.watchedVia === 'theatre' ? 0.2 : 0;
    const posterBonus = x.poster ? 0.15 : 0;
    const watchedParts = Array.isArray(x.parts) ? x.parts.filter((p) => p.status === 'Watched').length : 0;
    const depthBonus = watchedParts >= 2 ? Math.min(0.45, watchedParts * 0.12) : 0;
    return goat + fav + eff * 2.0 + reviewBonus + theatreBonus + posterBonus + depthBonus;
  };

  const sortedByPrestige = [...vault].sort((a, b) => {
    const scoreDiff = prestigeScore(b) - prestigeScore(a);
    if (Math.abs(scoreDiff) > 0.001) return scoreDiff;
    const dateDiff = String(b.watchedAt || '').localeCompare(String(a.watchedAt || ''));
    if (dateDiff !== 0) return dateDiff;
    return a.title.localeCompare(b.title);
  });

  const crownJewel = sortedByPrestige[0] || null;
  const topLovedTitles = sortedByPrestige.slice(0, 5).map((x) => x.title);

  const finalizePerformers = (map: Record<string, PerfAcc>): TopPerformerStat[] =>
    Object.values(map)
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        if (Math.abs(b.score - a.score) > 0.05) return b.score - a.score;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 5)
      .map((p) => ({
        name: p.name,
        count: p.count,
        score: Number(p.score.toFixed(2)),
        avgRating: p.ratingCount > 0 ? Number((p.ratingSum / p.ratingCount).toFixed(1)) : 0,
        profileUrl: p.profileUrl || undefined,
        sampleTitles: Array.from(p.titles).slice(0, 3)
      }));

  const topActors = finalizePerformers(actorMap);
  const topActresses = finalizePerformers(actressMap);

  const totalTitles = mov + ser;
  const fingerprint = `${totalTitles}|${avg}|${goatCount}|${topGenres.join(',')}|${crownJewel?.id || ''}|${topActors[0]?.name || ''}|${topActresses[0]?.name || ''}`;

  return {
    totalTitles,
    totalCards: vault.length,
    mov,
    ser,
    theatreCount,
    estHours: Math.max(1, Math.round(estMins / 60)),
    avg,
    fiveStarCount,
    goatCount,
    topGenres,
    topGenreShares,
    topOtt,
    topOttPct,
    crownJewel,
    topLovedTitles,
    topActors,
    topActresses,
    fingerprint
  };
}
