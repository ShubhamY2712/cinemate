'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { generateAndShareCard, generateAndShareWrappedCard, type WrappedSummary } from '@/lib/shareCard';
import { computeVaultTasteDna, getEffectiveRating, isGoatItem } from '@/lib/tasteDna';
import { GoatCrestIcon } from '@/components/GoatCrestIcon';
import { X, Play, Film, Crown, ExternalLink, Sparkles, Star, Download, Lock, Save, Share2, ChevronLeft, ChevronRight, Flame, Award, Eye, Pause, Heart, RefreshCw, Volume2 } from 'lucide-react';

function ChronoRewindIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="goldChronoGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7E8BC" />
          <stop offset="50%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#8C6D1F" />
        </linearGradient>
      </defs>
      {/* Outer Swiss bezel arc (counter-clockwise rewind sweep) */}
      <path
        d="M5.6 7.4A8.5 8.5 0 1 1 4.2 14.5"
        stroke="url(#goldChronoGrad)"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      {/* Precision rewind arrowhead */}
      <path
        d="M4.2 4.9V8.1H7.4"
        stroke="url(#goldChronoGrad)"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Fine inner watch dial ring */}
      <circle cx="12" cy="12" r="5.35" stroke="url(#goldChronoGrad)" strokeOpacity="0.4" strokeWidth="0.9" />
      {/* 12, 3, 6, 9 horology ticks */}
      <path d="M12 6.8V7.8M17.2 12H16.2M12 17.2V16.2M6.8 12H7.8" stroke="url(#goldChronoGrad)" strokeWidth="1.1" strokeLinecap="round" />
      {/* Watch hands */}
      <path d="M12 12L12 8.9M12 12L14.3 13.3" stroke="url(#goldChronoGrad)" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
      {/* Center jewel */}
      <circle cx="12" cy="12" r="1.25" fill="url(#goldChronoGrad)" />
    </svg>
  );
}

function CelestialOrreryIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="goldOrreryGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7E8BC" />
          <stop offset="50%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#8C6D1F" />
        </linearGradient>
      </defs>
      {/* Tilted celestial orbital ring */}
      <ellipse
        cx="12"
        cy="12"
        rx="9.4"
        ry="4.3"
        transform="rotate(-26 12 12)"
        stroke="url(#goldOrreryGrad)"
        strokeWidth="1.25"
        strokeOpacity="0.88"
      />
      {/* Faint secondary counter-orbit */}
      <circle cx="12" cy="12" r="6.4" stroke="url(#goldOrreryGrad)" strokeWidth="0.85" strokeOpacity="0.35" strokeDasharray="2 2.2" />
      {/* Constellation filament links */}
      <path d="M6.2 15.2L12 12L17.9 8.7" stroke="url(#goldOrreryGrad)" strokeWidth="1.1" strokeLinecap="round" strokeOpacity="0.85" />
      {/* Central 4-point star / core node */}
      <path
        d="M12 8.7L12.85 11.15L15.3 12L12.85 12.85L12 15.3L11.15 12.85L8.7 12L11.15 11.15Z"
        fill="url(#goldOrreryGrad)"
      />
      {/* Orbital satellite star-nodes */}
      <circle cx="6.2" cy="15.2" r="1.55" fill="url(#goldOrreryGrad)" />
      <circle cx="17.9" cy="8.7" r="1.55" fill="url(#goldOrreryGrad)" />
      <circle cx="16.4" cy="17.2" r="1" fill="url(#goldOrreryGrad)" fillOpacity="0.85" />
    </svg>
  );
}
import type { ProfileMemory, RadarItem, RecommendedItem, WatchlistItem } from '@/lib/types';
import { getCanonicalOttUrl, handleSmartWatchClick } from '@/lib/watchLink';
import { computeExplainableMatch } from '@/lib/guestShowcase';
import { AVATAR_DATA_URI, FALLBACK_POSTER } from '@/lib/seed';
import { LuxuryBackdropPlate, SmartPosterImg } from './LuxuryPosterFallback';
import { APPROVED_CORE_GENRES, APPROVED_CORE_MOODS, formatLanguagePill, formatStars, normalizeGenresForDisplay, normalizeMoodsForDisplay, ottBadgeClass, getDisplayOtt, splitOttList } from '@/lib/formatChat';

export function TrailerModal({
  trailer,
  onClose
}: {
  trailer: { title: string; year?: string; type?: string; key?: string; skipAutoFetch?: boolean } | null;
  onClose: () => void;
}) {
  const [resolvedKey, setResolvedKey] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!trailer) return;
    if (trailer.key) {
      setResolvedKey(trailer.key);
      setLoading(false);
      return;
    }
    if (trailer.skipAutoFetch) {
      setResolvedKey('');
      setLoading(false);
      return;
    }
    setResolvedKey('');
    setLoading(true);
    fetch(
      `/api/state?action=details&title=${encodeURIComponent(trailer.title)}&year=${encodeURIComponent(trailer.year || '')}&type=${encodeURIComponent(trailer.type || 'auto')}`
    )
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && d?.details?.trailerKey) setResolvedKey(d.details.trailerKey);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [trailer]);

  const ytSearch = trailer
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(`${trailer.title} ${trailer.year || ''} official trailer`)}`
    : '#';

  return (
    <AnimatePresence>
      {trailer && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-md sm:p-6"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl overflow-hidden rounded-2xl border border-gold/30 bg-obsidian shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h3 className="truncate font-display text-base font-bold text-gold">
                {trailer.title} {trailer.year ? `(${trailer.year})` : ''} — Official Trailer
              </h3>
              <div className="flex items-center gap-2">
                <a
                  href={ytSearch}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs font-semibold text-zinc-200 hover:border-gold/40"
                >
                  YouTube <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  onClick={onClose}
                  aria-label="Close trailer"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:border-gold/40 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="relative flex aspect-video w-full items-center justify-center bg-black">
              {loading ? (
                <p className="text-sm text-zinc-400">Fetching official trailer from TMDB...</p>
              ) : resolvedKey ? (
                <iframe
                  className="h-full w-full"
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(resolvedKey)}?autoplay=1&rel=0`}
                  title="Official Trailer"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="p-6 text-center">
                  <p className="text-sm text-zinc-300">Official embed unavailable for this title.</p>
                  <a
                    href={ytSearch}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-gold-luxury mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                  >
                    Watch on YouTube <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function DetailDrawer({
  item,
  profileMemory,
  dnaPct,
  isFavourite,
  isFavouriteTitle,
  vaultMode = false,
  radarItem = null,
  radarBusy = false,
  onCheckRadarDate,
  onDismissRadar,
  onClose,
  onOpenTrailer,
  onMarkWatched,
  onMarkPaused,
  onToggleFavourite,
  onRateSinglePart
}: {
  item: WatchlistItem | null;
  profileMemory?: ProfileMemory;
  dnaPct?: number;
  isFavourite?: boolean;
  isFavouriteTitle?: (title: string) => boolean;
  vaultMode?: boolean;
  radarItem?: RadarItem | null;
  radarBusy?: boolean;
  onCheckRadarDate?: (r: RadarItem) => void;
  onDismissRadar?: (r: RadarItem) => void;
  onClose: () => void;
  onOpenTrailer: (t: { title: string; year?: string; type?: string; key?: string; skipAutoFetch?: boolean }) => void;
  onMarkWatched?: (item: WatchlistItem) => void;
  onMarkPaused?: (item: WatchlistItem) => void;
  onToggleFavourite?: (target: { title: string; year?: string }) => void;
  onRateSinglePart?: (
    item: WatchlistItem,
    partIndex: number,
    rating: number,
    resolvedParts: Array<{ label: string; title: string; year?: string; runtime?: string; note?: string; ott?: string; status: string; rating?: number; isMasterpiece?: boolean }>,
    isMasterpiece?: boolean
  ) => void;
}) {
  type ResolvedPart = {
    origIdx: number;
    label: string;
    title: string;
    year: string;
    runtime?: string;
    note?: string;
    ott?: string;
    status: string;
    rating?: number;
    isMasterpiece?: boolean;
    seasonNumber: number;
    episodeCount?: number;
    poster?: string;
    backdrop?: string;
    overview?: string;
    voteAverage?: string;
  };

  const [live, setLive] = useState<any>(null);
  const [sharing, setSharing] = useState(false);
  const [verdictMap, setVerdictMap] = useState<Record<string, any>>({});
  const [recapMap, setRecapMap] = useState<Record<string, any>>({});
  const [recapBusy, setRecapBusy] = useState(false);
  const [recapAudioBusy, setRecapAudioBusy] = useState(false);
  const [recapPlaying, setRecapPlaying] = useState(false);
  const [recapAudioMap, setRecapAudioMap] = useState<Record<string, string>>({});
  const recapAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const [universeMap, setUniverseMap] = useState<Record<string, any>>({});
  const [universeBusy, setUniverseBusy] = useState(false);
  const [verdictBusy, setVerdictBusy] = useState(false);
  const [verdictErr, setVerdictErr] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [slideDir, setSlideDir] = useState(1);
  const [partDetailsMap, setPartDetailsMap] = useState<Record<string, any>>({});
  const [partLoadingKey, setPartLoadingKey] = useState('');
  const [inlineRateOpen, setInlineRateOpen] = useState(false);
  const [inlineStars, setInlineStars] = useState<number>(5);
  const [inlineGoat, setInlineGoat] = useState<boolean>(false);
  const [inlineTrailerOpen, setInlineTrailerOpen] = useState(false);
  const [inlineTrailerKey, setInlineTrailerKey] = useState('');
  const [inlineTrailerLoading, setInlineTrailerLoading] = useState(false);
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);

  const isMultiMovieBundle = (it: WatchlistItem) =>
    /trilogy|parts|\(\s*1\s*[&,\-–]\s*2|collection|2 films|2 movies|3 movies|\bduology\b|\bfranchise\b|\bseries\b/i.test(
      `${it.title || ''} ${it.runtime || ''}`
    );

  // Reset drawer state when a different item is opened
  const itemId = item?.id || '';
  useEffect(() => {
    if (!item) return;
    setLive(null);
    setVerdictMap({});
    setVerdictErr('');
    setSlideIdx(0);
    setSlideDir(1);
    setPartDetailsMap({});
    setPartLoadingKey('');
    setInlineRateOpen(false);
    setInlineStars(5);
    setInlineTrailerOpen(false);
    setInlineTrailerKey('');
    setInlineTrailerLoading(false);
    fetch(
      `/api/state?action=details&title=${encodeURIComponent(item.title)}&year=${encodeURIComponent(item.year || '')}&type=${encodeURIComponent(item.type || 'auto')}`
    )
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && d?.details) setLive(d.details);
      })
      .catch(() => {});
  }, [itemId]);

  const allParts: ResolvedPart[] = useMemo(() => {
    if (!item) return [];
    const isSeries = item.type === 'series';
    const tmdbSeasons: any[] = Array.isArray(live?.seasonList) ? live.seasonList : [];
    const tmdbMovies: any[] = Array.isArray(live?.collectionParts) ? live.collectionParts : [];

    if (Array.isArray(item.parts) && item.parts.length >= 2) {
      const mapped: ResolvedPart[] = item.parts.map((p, idx) => {
        const sMatch = String(p.label || p.title || '').match(/\d+/);
        const sNum = isSeries ? (sMatch ? Number(sMatch[0]) : idx + 1) : 0;
        const tSeason = isSeries ? tmdbSeasons.find((s) => Number(s.seasonNumber) === sNum) : null;
        const tMovie = !isSeries
          ? tmdbMovies.find(
              (m) =>
                String(m.title || '').toLowerCase() === String(p.title || '').toLowerCase() ||
                String(m.label || '').toLowerCase() === String(p.label || '').toLowerCase()
            ) || tmdbMovies[idx]
          : null;
        return {
          origIdx: idx,
          label: p.label || (isSeries ? `S${sNum}` : `Part ${idx + 1}`),
          title: p.title || tSeason?.title || tMovie?.title || (isSeries ? `Season ${sNum}` : `Part ${idx + 1}`),
          year: p.year || tSeason?.year || tMovie?.year || '',
          runtime: p.runtime || '',
          note: p.note || '',
          ott: p.ott || '',
          status: p.status || (item.status === 'Watched' ? 'Watched' : 'To Watch'),
          rating: p.rating,
          isMasterpiece: Boolean((p as any).isMasterpiece),
          seasonNumber: sNum,
          episodeCount: tSeason?.episodeCount,
          poster: (p as any).poster || tSeason?.poster || '',
          backdrop: (p as any).backdrop || '',
          overview: tSeason?.overview || '',
          voteAverage: (p as any).voteAverage || tSeason?.voteAverage || ''
        };
      });

      // Auto-sync any newer TMDB seasons not yet saved in item.parts (e.g., Home for Christmas S3)
      if (isSeries && tmdbSeasons.length > mapped.length) {
        const existingNums = new Set(mapped.map((m) => m.seasonNumber));
        tmdbSeasons.forEach((s) => {
          const sNum = Number(s.seasonNumber || 0);
          if (sNum >= 1 && !existingNums.has(sNum)) {
            mapped.push({
              origIdx: mapped.length,
              label: s.label || `S${sNum}`,
              title: s.title || `Season ${sNum}`,
              year: s.year || '',
              runtime: s.episodeCount ? `${s.episodeCount} Episodes` : '',
              note: '',
              ott: '',
              status: item.status === 'Watched' ? 'Watched' : 'To Watch',
              seasonNumber: sNum,
              episodeCount: s.episodeCount,
              poster: s.poster || '',
              overview: s.overview || '',
              voteAverage: s.voteAverage || ''
            });
          }
        });
      }
      return mapped;
    }

    const releasedTmdbSeasons = vaultMode
      ? tmdbSeasons.filter((s) => Number(s.episodeCount || 0) > 0 && Boolean(s.year))
      : tmdbSeasons;
    if (isSeries && releasedTmdbSeasons.length >= 2) {
      return releasedTmdbSeasons.map((s, idx) => ({
        origIdx: idx,
        label: s.label || `S${s.seasonNumber || idx + 1}`,
        title: s.title || `Season ${s.seasonNumber || idx + 1}`,
        year: s.year || '',
        runtime: s.episodeCount ? `${s.episodeCount} Episodes` : '',
        note: '',
        ott: '',
        status: item.status === 'Watched' ? 'Watched' : 'To Watch',
        seasonNumber: Number(s.seasonNumber || idx + 1),
        episodeCount: s.episodeCount,
        poster: s.poster || '',
        overview: s.overview || '',
        voteAverage: s.voteAverage || ''
      }));
    }

    if (!isSeries && isMultiMovieBundle(item) && tmdbMovies.length >= 2) {
      return tmdbMovies.map((m, idx) => ({
        origIdx: idx,
        label: m.label || `Part ${idx + 1}`,
        title: m.title || `Part ${idx + 1}`,
        year: m.year || '',
        runtime: '',
        note: '',
        ott: '',
        status: item.status === 'Watched' ? 'Watched' : 'To Watch',
        seasonNumber: 0
      }));
    }

    return [];
  }, [item, live]);

  const visibleParts: ResolvedPart[] = useMemo(() => {
    if (!allParts.length) return [];
    if (vaultMode) {
      const watchedOnly = allParts.filter((p) => p.status === 'Watched');
      if (watchedOnly.length > 0) return watchedOnly;
      if (item?.status === 'Watched') return allParts;
      return [];
    }
    return allParts;
  }, [allParts, vaultMode, item?.status]);

  const isSwipeable = allParts.length >= 2 && visibleParts.length >= 1;
  const totalSlides = isSwipeable ? visibleParts.length + 1 : 1;
  const safeSlideIdx = Math.min(slideIdx, totalSlides - 1);
  const isOverviewSlide = isSwipeable && safeSlideIdx === 0;
  const activePart = isSwipeable && safeSlideIdx >= 1 ? visibleParts[safeSlideIdx - 1] : null;
  const activePartKey = activePart ? `${itemId}:${activePart.origIdx}:${activePart.label}` : `${itemId}:main`;
  const activePartDetails = activePart ? partDetailsMap[activePartKey] : null;
  const isPartLoading = Boolean(activePart && partLoadingKey === activePartKey && !activePartDetails);

  const goToSlide = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(totalSlides - 1, nextIdx));
    if (clamped === safeSlideIdx) return;
    setSlideDir(clamped > safeSlideIdx ? 1 : -1);
    setSlideIdx(clamped);
    setInlineRateOpen(false);
    setInlineTrailerOpen(false);
    setInlineTrailerKey('');
    setInlineTrailerLoading(false);
    setVerdictErr('');
    if (recapAudioRef.current) {
      recapAudioRef.current.pause();
      setRecapPlaying(false);
    }
  };

  // Lazy-fetch individual season/part TMDB details when viewing slide 1..N
  useEffect(() => {
    if (!item || !activePart) return;
    if (partDetailsMap[activePartKey]) return;
    let cancelled = false;
    setPartLoadingKey(activePartKey);
    const params = new URLSearchParams({
      action: 'partDetails',
      itemId: item.id || '',
      partLabel: activePart.label || '',
      parentTitle: item.title,
      parentYear: item.year || '',
      partTitle: activePart.title,
      partYear: activePart.year || '',
      type: item.type === 'series' ? 'series' : 'movie',
      seasonNumber: String(activePart.seasonNumber || 0)
    });
    fetch(`/api/state?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.ok && d?.details) {
          setPartDetailsMap((prev) => ({ ...prev, [activePartKey]: d.details }));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPartLoadingKey((k) => (k === activePartKey ? '' : k));
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, activePartKey]);

  // Keyboard ArrowLeft / ArrowRight navigation
  useEffect(() => {
    if (!item || !isSwipeable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goToSlide(safeSlideIdx + 1);
      else if (e.key === 'ArrowLeft') goToSlide(safeSlideIdx - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, isSwipeable, safeSlideIdx, totalSlides]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isSwipeable || e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isSwipeable || !touchStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) goToSlide(safeSlideIdx + 1);
      else goToSlide(safeSlideIdx - 1);
    }
  };

  const verdict = verdictMap[activePartKey] || null;
  const seasonRecap = recapMap[activePartKey] || null;
  const universeGraph = universeMap[item?.id || ''] || null;

  // Dynamic firstYear–latestYear range for Card 0
  const overviewYearRange = useMemo(() => {
    if (!item) return '';
    const yrs = allParts
      .map((p) => String(p.year || '').match(/\d{4}/)?.[0])
      .filter((y): y is string => Boolean(y))
      .sort();
    if (yrs.length >= 2) {
      return yrs[0] === yrs[yrs.length - 1] ? yrs[0] : `${yrs[0]}–${yrs[yrs.length - 1]}`;
    }
    return item.year || yrs[0] || '';
  }, [item, allParts]);

  const rawSlidePoster = activePart
    ? activePartDetails?.poster || activePart.poster || item?.poster || live?.poster || ''
    : item?.poster || live?.poster || '';
  const hasRealSlidePoster = Boolean(rawSlidePoster && rawSlidePoster !== FALLBACK_POSTER);
  const slidePoster = rawSlidePoster || FALLBACK_POSTER;

  const slideBackdrop = activePart
    ? activePartDetails?.backdrop || activePart.backdrop || live?.backdrop || item?.backdrop || ''
    : live?.backdrop || item?.backdrop || '';

  const slideTitle = (() => {
    if (!item) return '';
    if (!activePart) return item.title;
    if (item.type === 'series') {
      const ptTitle = String(activePart.title || '').trim();
      const isGenericSeason = !ptTitle || /^season\s+\d+$/i.test(ptTitle) || /^s\d+$/i.test(ptTitle);
      if (!isGenericSeason && ptTitle.toLowerCase() !== String(item.title || '').trim().toLowerCase()) {
        return ptTitle;
      }
      const seasonLabel = /^season\s+\d+/i.test(ptTitle)
        ? ptTitle
        : `Season ${activePart.seasonNumber || activePart.origIdx + 1}`;
      return `${item.title} — ${seasonLabel}`;
    }
    return activePart.title || item.title;
  })();

  const slideYear = activePart
    ? activePartDetails?.year || activePart.year || ''
    : isOverviewSlide
      ? overviewYearRange
      : item?.year || '';

  const slideOtt = getDisplayOtt(
    activePart ? activePart.ott || item?.ott || live?.ott || '' : item?.ott || live?.ott || '',
    item?.language
  );

  const slideRuntime = (() => {
    if (!item) return 'TBA';
    if (isOverviewSlide) {
      return item.type === 'series'
        ? `${allParts.length} Season${allParts.length > 1 ? 's' : ''}`
        : `${allParts.length} Movies`;
    }
    if (activePart) {
      if (activePartDetails?.runtime) return activePartDetails.runtime;
      if (activePart.runtime) return activePart.runtime;
      if (item.type === 'series' && activePart.episodeCount) {
        return `${activePart.episodeCount} Ep${activePart.episodeCount > 1 ? 's' : ''}`;
      }
      if (item.runtime || live?.runtime) return item.runtime || live?.runtime;
      if (item.releaseDate) {
        const d = new Date(item.releaseDate);
        if (!Number.isNaN(d.getTime())) {
          return `Premieres ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
        }
      }
      return '';
    }
    // Single-season series (not multi-season Overview): prefer complete live Season 1 · X Eps · ~Ym/ep
    if (!isOverviewSlide && item.type === 'series') {
      if (live?.runtime && /Season 1/i.test(live.runtime)) return live.runtime;
      if (item.runtime && /Season 1\s*·/i.test(item.runtime)) return item.runtime;
    }
    return item.runtime || live?.runtime || 'TBA';
  })();

  // Uniform Season Spec formatting ONLY for individual season slides & 1-season series (Overview Slide 0 untouched!)
  const isSeasonSpecCard = Boolean(
    item && item.type === 'series' && !isOverviewSlide
  );
  const seasonSpecText = (() => {
    if (!isSeasonSpecCard) return '';
    const raw = String(slideRuntime || '').trim();
    if (!raw || /^tba$/i.test(raw)) return '';
    const epMatch = raw.match(/(\d+)\s*(?:Episodes?|Eps?)/i);
    const minMatch = raw.match(/(~?\d+\s*m\/ep)/i);
    const epNum = epMatch ? Number(epMatch[1]) : Number(activePart?.episodeCount || 0);
    const minStr = minMatch ? minMatch[1].replace(/\s+/g, '') : '';
    const normMin = minStr ? (minStr.startsWith('~') ? minStr : `~${minStr}`) : '';
    const segs: string[] = [];
    // Single-season show (no activePart): include Season 1; Multi-season slide (activePart): omit Season X (already in title)
    if (!activePart) segs.push('Season 1');
    if (epNum > 0) segs.push(`${epNum} Ep${epNum > 1 ? 's' : ''}`);
    if (normMin) segs.push(normMin);
    return segs.length ? segs.join(' · ') : raw.replace(/\s*•\s*/g, ' · ').replace(/\bEpisodes\b/g, 'Eps');
  })();
  const isSeasonSpecLoading = Boolean(
    isSeasonSpecCard && ((activePart && isPartLoading && !activePartDetails) || (!activePart && !live && !/·/.test(seasonSpecText)))
  );

  const slideTmdbRating = activePart
    ? activePartDetails?.voteAverage || activePart.voteAverage || live?.voteAverage || ''
    : live?.voteAverage || '';

  // User's star rating shown ONLY in Watched Vault (never in Cinephile)
  // On Slide 0 (Overview Card), compute exact arithmetic average of rated watched parts when present
  const slideUserRating = vaultMode && item
    ? activePart
      ? Number(activePart.rating || item.rating || 0)
      : Number(getEffectiveRating(item).toFixed(1))
    : 0;

  // Strict synopsis separation: Card 0 = overall summary; Cards 1..N = ONLY that season/part's own summary (never let a short TMDB stub override a richer saved synopsis)
  const slideSynopsis = (() => {
    if (!activePart) return item?.hook || item?.summary || live?.overview || '';
    const tmdbOv = String(activePartDetails?.overview || '').trim();
    const savedOv = String(activePart.overview || activePart.note || '').trim();
    if (tmdbOv.length >= 50) return tmdbOv;
    if (savedOv.length >= tmdbOv.length) return savedOv;
    return tmdbOv;
  })();

  const slideCast: string[] = activePart
    ? (activePartDetails?.cast?.length ? activePartDetails.cast : live?.cast || [])
    : live?.cast || [];

  const slideTypePill = (() => {
    if (!item) return 'Movie';
    if (isOverviewSlide) return item.type === 'series' ? 'Web Series' : 'Movie Series';
    if (activePart) return item.type === 'series' ? `Web Series • ${activePart.label}` : `Movie • ${activePart.label}`;
    return item.type === 'series' ? 'Web Series' : 'Movie';
  })();

  const showWatchedAndPaused = (() => {
    if (!item || vaultMode) return false;
    if (activePart) return activePart.status !== 'Watched';
    return item.status !== 'Watched';
  })();

  // Clean Watch Now target: series season -> parent show; multi-part movie -> that exact movie & OTT
  const watchTargetUrl = activePart && item?.type !== 'series' && activePart.ott ? '' : item?.url;
  const watchTargetTitle = activePart && item?.type !== 'series' ? activePart.title || item?.title || '' : item?.title || '';

  const currentDockLabel = (() => {
    if (!activePart) return 'Overview';
    if (item?.type === 'series') {
      if (activePart.label && !/^s\d+$/i.test(activePart.label.trim())) {
        return activePart.label.trim();
      }
      return /^season\s+\d+/i.test(activePart.title)
        ? activePart.title
        : `Season ${activePart.seasonNumber || activePart.origIdx + 1}`;
    }
    return activePart.label || `Part ${safeSlideIdx}`;
  })();

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/82 backdrop-blur-md will-change-[opacity] sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ y: 24, opacity: 0, scale: 0.985 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 18, opacity: 0, scale: 0.985 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-gold/30 bg-gradient-to-b from-[#0d1412] via-[#0c0d11] to-[#0a0b0f] shadow-[0_30px_80px_rgba(0,0,0,0.85)] ring-1 ring-inset ring-white/[0.05] sm:rounded-3xl"
          >
            {/* Top champagne-gold hairline */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-px bg-gradient-to-r from-transparent via-gold/65 to-transparent" />

            {/* Scrollable Card Content */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden">
                <motion.div
                  key={safeSlideIdx}
                  initial={{ opacity: 0, x: slideDir * 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  {/* Uncropped 16:9 Widescreen Backdrop Header (clean — zero overlapping swipe pill) */}
                  <div className="relative aspect-[16/9] min-h-[230px] max-h-[330px] w-full overflow-hidden bg-obsidian">
                    {(() => {
                      const hasDetailBackdrop = Boolean(slideBackdrop);
                      if (!hasDetailBackdrop && !hasRealSlidePoster) {
                        return <LuxuryBackdropPlate title={slideTitle} />;
                      }
                      return (
                        <img
                          referrerPolicy="no-referrer"
                          src={slideBackdrop || rawSlidePoster}
                          alt={slideTitle}
                          className={
                            hasDetailBackdrop
                              ? 'h-full w-full object-cover object-[50%_20%] opacity-90 transition-opacity duration-300'
                              : 'h-full w-full scale-110 object-cover object-center opacity-45 blur-xl saturate-125'
                          }
                        />
                      );
                    })()}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0c0d11] via-[#0c0d11]/45 to-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0c0d11]/65 via-transparent to-transparent" />

                    {(item.status === 'Watched' || vaultMode || (activePart && activePart.status === 'Watched')) && onToggleFavourite && (() => {
                      const favTitle = activePart ? slideTitle : item.title;
                      const favYear = slideYear || item.year || '';
                      const slideIsFav = isFavouriteTitle ? isFavouriteTitle(favTitle) : Boolean(isFavourite);
                      return (
                        <button
                          type="button"
                          onClick={() => onToggleFavourite({ title: favTitle, year: favYear })}
                          aria-label={slideIsFav ? `Remove ${favTitle} from Favourites` : `Add ${favTitle} to Favourites`}
                          title={slideIsFav ? `Remove ${favTitle} from Favourites` : `Add ${favTitle} to Favourites`}
                          className={`absolute left-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border transition active:scale-95 ${
                            slideIsFav
                              ? 'border-gold/65 bg-gold/20 text-gold shadow-[0_0_20px_rgba(212,175,55,0.28)]'
                              : 'border-white/20 bg-black/65 text-zinc-100 hover:border-gold/60 hover:text-gold'
                          }`}
                        >
                          <Heart className={`h-4 w-4 ${slideIsFav ? 'fill-current' : ''}`} />
                        </button>
                      );
                    })()}

                    <button
                      onClick={onClose}
                      aria-label="Close details"
                      className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/65 text-zinc-100 transition hover:border-gold/60 hover:text-gold active:scale-95"
                    >
                      <X className="h-5 w-5" />
                    </button>

                    <div className="absolute bottom-4 left-5 right-5 flex items-end gap-4">
                      <motion.div
                        key={`${slideTitle}_${rawSlidePoster}`}
                        initial={{ opacity: 0.7, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                        className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-gold/40 bg-obsidian shadow-[0_14px_32px_rgba(0,0,0,0.75)] ring-1 ring-white/10"
                      >
                        <SmartPosterImg
                          src={rawSlidePoster}
                          title={slideTitle}
                          year={slideYear}
                          compact
                          className="h-full w-full object-cover object-top"
                        />
                      </motion.div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center rounded-full border border-gold/40 bg-black/65 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-gold">
                            {slideTypePill}
                          </span>
                          {radarItem ? (
                            <>
                              <span className="inline-flex items-center rounded-full border border-rose-400/40 bg-gradient-to-b from-[#2c0f19]/95 to-[#18080e]/95 px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-[#fde8ef] shadow-[inset_0_1px_0_rgba(251,191,208,0.18)]">
                                {radarItem.kind === 'season' ? 'Returning Season' : 'Upcoming Sequel'}: {radarItem.parentTitle}
                              </span>
                              {radarItem.ott ? (
                                splitOttList(radarItem.ott).map((platform) => (
                                  <span
                                    key={platform}
                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ottBadgeClass(
                                      platform
                                    )}`}
                                  >
                                    {platform}
                                  </span>
                                ))
                              ) : (
                                <span className="inline-flex items-center rounded-full border border-rose-300/35 bg-[#1e0b12]/90 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-rose-200/95">
                                  OTT TBA
                                </span>
                              )}
                            </>
                          ) : (
                            splitOttList(slideOtt).map((platform) => (
                              <span
                                key={platform}
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ottBadgeClass(
                                  platform
                                )}`}
                              >
                                {platform}
                              </span>
                            ))
                          )}
                          {slideTmdbRating && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-black/55 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-300">
                              ★ {slideTmdbRating}
                            </span>
                          )}
                          {slideUserRating > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-gold/55 bg-[#0d261e]/90 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-gold shadow-[0_0_16px_rgba(212,175,55,0.2)]">
                              ★ {slideUserRating.toFixed(1)}
                            </span>
                          )}
                          {(activePart ? Boolean(activePart.isMasterpiece) : isGoatItem(item)) && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#F5E6B8]/70 bg-gradient-to-r from-[#2c2108]/95 via-[#3d2d0a]/95 to-[#221906]/95 px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#F7E8BC] goat-pill-sheen shadow-[0_0_18px_rgba(212,175,55,0.32)]">
                              <GoatCrestIcon className="h-3.5 w-3.5 shrink-0" /> GOAT
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 font-display text-xl font-bold leading-tight tracking-tight text-white drop-shadow-md sm:text-2xl">
                          {slideTitle}{' '}
                          {slideYear && <span className="text-base font-normal text-gold/90 sm:text-lg">({slideYear})</span>}
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {isSeasonSpecCard ? (
                            isSeasonSpecLoading ? (
                              <span
                                aria-label="Loading season details"
                                className="inline-flex h-[22px] w-36 animate-pulse items-center rounded-full border border-gold/25 bg-gradient-to-r from-black/70 via-gold/15 to-black/70"
                              />
                            ) : seasonSpecText ? (
                              <motion.span
                                key={`spec_${safeSlideIdx}_${seasonSpecText}`}
                                initial={{ opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -3 }}
                                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                className="inline-flex items-center whitespace-nowrap rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#F5E6B8] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-sm"
                              >
                                {seasonSpecText}
                              </motion.span>
                            ) : null
                          ) : slideRuntime ? (
                            <span className="text-xs font-medium text-zinc-300/95">{slideRuntime}</span>
                          ) : null}
                          <span className="inline-flex items-center rounded-full border border-white/15 bg-black/60 px-2.5 py-0.5 text-[10.5px] font-medium text-zinc-200">
                            {formatLanguagePill(item.language)}
                          </span>
                          {!vaultMode && dnaPct && dnaPct > 0 && (
                            <span className="inline-flex items-center rounded-full border border-[#D4AF37]/40 bg-[#14110a]/85 px-2.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[#F5E6B8] backdrop-blur-sm">
                              {dnaPct}% Taste DNA
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Inline Trailer Preview Drawer (Asymmetric luxury reveal + zero-CLS shimmer + backdrop fallback) */}
                  <AnimatePresence initial={false}>
                    {inlineTrailerOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{
                          opacity: 1,
                          height: 'auto',
                          transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
                        }}
                        exit={{
                          opacity: 0,
                          height: 0,
                          transition: { duration: 0.18, ease: [0.4, 0, 1, 1] }
                        }}
                        className="overflow-hidden border-b border-gold/20 bg-black/90"
                      >
                        <div className="px-5 pt-3.5 pb-4 sm:px-6">
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-gold">
                              <Play className="h-3 w-3 fill-current" /> Official Trailer Preview
                            </span>
                            <div className="flex items-center gap-2">
                              <a
                                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${activePart ? slideTitle : item.title} ${slideYear || ''} official trailer`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${slideTitle} trailer on YouTube`}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-gold/45 hover:text-gold active:scale-95"
                              >
                                YouTube <ExternalLink className="h-3 w-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() => setInlineTrailerOpen(false)}
                                aria-label="Close trailer preview"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-zinc-300 transition hover:border-gold/50 hover:text-gold active:scale-95"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                          <motion.div
                            initial={{ opacity: 0, scale: 0.985 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.985 }}
                            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                            className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-gold/25 bg-obsidian shadow-[0_14px_36px_rgba(0,0,0,0.8)]"
                          >
                            {inlineTrailerLoading ? (
                              <div className="relative flex h-full w-full flex-col items-center justify-center gap-3 overflow-hidden bg-[#090B12]">
                                <motion.div
                                  initial={{ x: '-100%' }}
                                  animate={{ x: '200%' }}
                                  transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                                  className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-gold/10 to-transparent"
                                />
                                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-gold/35 bg-gold/10 text-gold">
                                  <Play className="h-4 w-4 fill-current" />
                                </div>
                                <p className="text-xs font-medium text-zinc-300">Verifying live official trailer…</p>
                              </div>
                            ) : inlineTrailerKey ? (
                              <iframe
                                className="h-full w-full"
                                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(inlineTrailerKey)}?autoplay=1&rel=0`}
                                title={`${slideTitle} Official Trailer`}
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                              />
                            ) : (
                              <div className="relative flex h-full w-full flex-col items-center justify-center p-5 text-center">
                                {(slideBackdrop || rawSlidePoster) && (
                                  <img
                                    referrerPolicy="no-referrer"
                                    src={slideBackdrop || rawSlidePoster}
                                    alt=""
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 blur-[2px] scale-105"
                                  />
                                )}
                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090B12] via-[#090B12]/75 to-[#090B12]/60" />
                                <div className="relative z-10 flex flex-col items-center">
                                  <a
                                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${activePart ? slideTitle : item.title} ${slideYear || ''} official trailer`)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Watch ${slideTitle} official trailer on YouTube`}
                                    className="group flex h-12 w-12 items-center justify-center rounded-full border border-gold/60 bg-gold/15 text-gold shadow-[0_0_24px_rgba(212,175,55,0.28)] transition hover:bg-gold/25 active:scale-95"
                                  >
                                    <Play className="ml-0.5 h-5 w-5 fill-current transition group-hover:scale-105" />
                                  </a>
                                  <p className="mt-3 text-xs font-medium text-zinc-200">
                                    Studio restricted inline playback for this title
                                  </p>
                                  <a
                                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${activePart ? slideTitle : item.title} ${slideYear || ''} official trailer`)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn-gold-luxury mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition active:scale-95"
                                  >
                                    Watch Official Trailer on YouTube <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                </div>
                              </div>
                            )}
                          </motion.div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Editorial Content Body */}
                  <div className="space-y-5 p-5 sm:p-6">
                    {radarItem && (
                      <div className="relative overflow-hidden rounded-2xl border border-rose-400/30 bg-gradient-to-r from-[#240d15]/95 via-[#15090e]/95 to-[#0b080c]/95 px-4 py-2.5 shadow-[inset_0_1px_0_rgba(251,191,208,0.16)]">
                        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-rose-300/45 to-transparent" />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#fde8ef]">
                            <span className="live-pulse h-1.5 w-1.5 rounded-full bg-rose-400" />
                            {radarItem.label || (radarItem.kind === 'season' ? 'Renewed • Date TBA' : 'Confirmed • Date TBA')}
                          </span>
                          <span className="text-[10.5px] font-medium text-rose-200/75">
                            Tracked on Cineradar
                          </span>
                        </div>
                      </div>
                    )}
                    {isPartLoading ? (
                      <div className="space-y-2.5 py-1" aria-label="Loading synopsis">
                        <div className="h-3.5 w-full animate-pulse rounded-full bg-white/[0.07]" />
                        <div className="h-3.5 w-11/12 animate-pulse rounded-full bg-white/[0.06]" />
                        <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-white/[0.05]" />
                      </div>
                    ) : slideSynopsis ? (
                      <p className="text-[14px] leading-relaxed text-zinc-200/95">{slideSynopsis}</p>
                    ) : activePart ? (
                      <p className="text-[13px] italic leading-relaxed text-zinc-400">
                        {item.type === 'series'
                          ? `${/^season\s+\d+/i.test(activePart.title) ? activePart.title : `Season ${activePart.seasonNumber || activePart.origIdx + 1}`} synopsis coming soon on TMDB.`
                          : `${activePart.title || activePart.label} synopsis coming soon on TMDB.`}
                      </p>
                    ) : null}

                    {slideCast.length > 0 && (
                      <div className="border-t border-white/[0.07] pt-4">
                        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">Top Cast</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {slideCast.map((actor) => (
                            <span
                              key={actor}
                              className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs font-medium text-zinc-200"
                            >
                              {actor}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {(() => {
                      const drawerGenres = normalizeGenresForDisplay(item.genres, profileMemory?.extraGenres || [], false).slice(0, 3);
                      const drawerMoods = normalizeMoodsForDisplay(item.mood, profileMemory?.extraMoods || [], false).slice(0, 2);
                      if (!drawerGenres.length && !drawerMoods.length) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {drawerGenres.map((g) => (
                            <span
                              key={g}
                              className="rounded-full border border-gold/30 bg-gold/[0.08] px-3 py-1 text-[11px] font-medium text-[#ebd594]"
                            >
                              {g}
                            </span>
                          ))}
                          {drawerMoods.map((mood) => (
                            <span
                              key={mood}
                              className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-3 py-1 text-[11px] font-medium text-[#a7e3cb]"
                            >
                              {mood}
                            </span>
                          ))}
                        </div>
                      );
                    })()}

                    {/* CARD 0 (Master Overview Hub): Cinema-Ticket Season / Movie Pills — NO action buttons */}
                    {isOverviewSlide ? (
                      <div className="border-t border-white/[0.07] pt-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/85">
                            {item.type === 'series'
                              ? vaultMode
                                ? `Watched Seasons (${visibleParts.length})`
                                : `Seasons (${visibleParts.length})`
                              : vaultMode
                                ? `Watched Movies (${visibleParts.length})`
                                : `Movies in Series (${visibleParts.length})`}
                          </p>
                          
                        </div>
                        <div className={`mt-3 grid gap-2 ${item.type === 'series' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                          {visibleParts.map((pt, idx) => {
                            const pillLabel =
                              item.type === 'series'
                                ? /^season\s+\d+/i.test(pt.title)
                                  ? pt.title
                                  : `Season ${pt.seasonNumber || idx + 1}`
                                : pt.title || pt.label;
                            const isPartWatched = pt.status === 'Watched';
                            const indexTag = String(idx + 1).padStart(2, '0');
                            return (
                              <button
                                key={`${pt.label}-${idx}`}
                                type="button"
                                onClick={() => goToSlide(idx + 1)}
                                className="group relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-white/[0.11] bg-gradient-to-b from-white/[0.055] to-white/[0.02] px-3 py-2.5 text-left text-xs font-semibold text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] transition hover:border-gold/60 hover:bg-gold/[0.09] hover:text-gold active:scale-[0.98]"
                              >
                                <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/40 to-transparent opacity-0 transition group-hover:opacity-100" />
                                <span className="flex min-w-0 items-center gap-2">
                                  <span className="font-mono text-[10px] font-bold text-gold/75 group-hover:text-gold">
                                    {indexTag}
                                  </span>
                                  <span className="h-3 w-px shrink-0 bg-white/15" />
                                  <span className="truncate">{pillLabel}</span>
                                </span>
                                <span className="flex shrink-0 items-center gap-1.5">
                                  {pt.year && (
                                    <span className="text-[11px] font-normal tabular-nums text-zinc-400 group-hover:text-gold/85">
                                      {pt.year}
                                    </span>
                                  )}
                                  {isPartWatched && !vaultMode && (
                                    <span
                                      title="Watched"
                                      className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                                    />
                                  )}
                                  <ChevronRight className="h-3.5 w-3.5 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-gold" />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : radarItem ? (
                      <div className="border-t border-rose-400/20 pt-4">
                        <div className="flex items-center gap-2.5">
                          {onCheckRadarDate && (
                            <button
                              type="button"
                              disabled={radarBusy}
                              onClick={() => onCheckRadarDate(radarItem)}
                              className="btn-gold-luxury inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold tracking-wide shadow-[0_8px_24px_rgba(212,175,55,0.22)] transition active:scale-[0.98] disabled:opacity-60"
                            >
                              <RefreshCw className={`h-3.5 w-3.5 ${radarBusy ? 'animate-spin' : ''}`} />
                              {radarBusy ? 'Checking Live Search…' : 'Check Date (Live Search)'}
                            </button>
                          )}
                          {onDismissRadar && (
                            <button
                              type="button"
                              onClick={() => {
                                onDismissRadar(radarItem);
                                onClose();
                              }}
                              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-400/35 bg-gradient-to-b from-[#3A1420] to-[#200B12] px-4 py-2 text-xs font-semibold text-rose-100 shadow-[inset_0_1px_0_rgba(251,191,208,0.16)] transition hover:border-rose-300/60 hover:from-[#471827] hover:to-[#290E17] active:scale-[0.98]"
                            >
                              <X className="h-3.5 w-3.5" /> Remove
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* INDIVIDUAL SEASON / PART SLIDE OR STANDALONE CARD: Full 2-Tier Editorial Action Footer */
                      <div className="space-y-2.5 border-t border-white/[0.07] pt-4">
                        {/* Tier 1: Primary Playback Actions */}
                        <div className="flex flex-wrap gap-2.5">
                          {(watchTargetUrl || slideOtt) && (
                            <a
                              href={getCanonicalOttUrl(watchTargetUrl, slideOtt, watchTargetTitle)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => handleSmartWatchClick(e, watchTargetUrl, slideOtt, watchTargetTitle)}
                              className="btn-gold-luxury inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl px-5 py-2 text-xs font-bold tracking-wide shadow-[0_8px_24px_rgba(212,175,55,0.22)] transition active:scale-[0.98]"
                            >
                              Watch Now
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (inlineTrailerOpen) {
                                setInlineTrailerOpen(false);
                                return;
                              }
                              const directKey = activePart
                                ? activePartDetails?.trailerKey || ''
                                : live?.trailerKey || item.trailerKey || '';
                              setInlineTrailerOpen(true);
                              if (directKey) {
                                setInlineTrailerKey(directKey);
                                setInlineTrailerLoading(false);
                                return;
                              }
                              const skipAuto = Boolean(activePart && activePartDetails && !activePartDetails.trailerKey);
                              if (skipAuto) {
                                setInlineTrailerKey('');
                                setInlineTrailerLoading(false);
                                return;
                              }
                              setInlineTrailerKey('');
                              setInlineTrailerLoading(true);
                              const targetTitle = activePart ? slideTitle : item.title;
                              fetch(
                                `/api/state?action=details&title=${encodeURIComponent(targetTitle)}&year=${encodeURIComponent(slideYear || '')}&type=${encodeURIComponent(item.type || 'auto')}`
                              )
                                .then((r) => r.json())
                                .then((d) => {
                                  if (d?.ok && d?.details?.trailerKey) setInlineTrailerKey(d.details.trailerKey);
                                })
                                .catch(() => {})
                                .finally(() => setInlineTrailerLoading(false));
                            }}
                            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                              inlineTrailerOpen
                                ? 'border-gold/70 bg-gold/20 text-[#F7E8BC] shadow-[0_0_18px_rgba(212,175,55,0.2)]'
                                : 'border-gold/35 bg-white/[0.03] text-gold hover:border-gold/60 hover:bg-gold/10'
                            }`}
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            {inlineTrailerOpen ? 'Hide Trailer' : 'Watch Trailer'}
                          </button>
                        </div>

                        {/* Tier 2: Status & Curator Utility Actions (Flush Edge-to-Edge with Tier 1) */}
                        <div
                          className={`grid gap-2 ${
                            showWatchedAndPaused && (activePart ? onRateSinglePart : onMarkWatched) && onMarkPaused
                              ? 'grid-cols-2 sm:grid-cols-4'
                              : 'grid-cols-2'
                          }`}
                        >
                          {showWatchedAndPaused && (activePart ? onRateSinglePart : onMarkWatched) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (activePart && onRateSinglePart) {
                                  setInlineStars(activePart.rating || 5);
                                  setInlineGoat(Boolean(activePart.isMasterpiece));
                                  setInlineRateOpen((v) => !v);
                                } else if (onMarkWatched) {
                                  onMarkWatched(item);
                                }
                              }}
                              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                                inlineRateOpen
                                  ? 'border-gold/65 bg-gold/15 text-gold'
                                  : 'border-white/[0.11] bg-white/[0.04] text-zinc-200 hover:border-gold/55 hover:bg-gold/12 hover:text-gold'
                              }`}
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" /> Watched
                            </button>
                          )}
                          {showWatchedAndPaused && onMarkPaused && (
                            <button
                              type="button"
                              onClick={() => onMarkPaused(item)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.11] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-gold/55 hover:bg-gold/12 hover:text-gold active:scale-[0.98]"
                            >
                              <Pause className="h-3.5 w-3.5 shrink-0" /> Paused
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={verdictBusy}
                            onClick={async () => {
                              setVerdictBusy(true);
                              setVerdictErr('');
                              try {
                                const res = await fetch('/api/insights', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    action: 'deepVerdict',
                                    title: slideTitle,
                                    year: slideYear,
                                    type: item.type,
                                    ott: slideOtt || item.ott,
                                    genres: item.genres,
                                    hook: slideSynopsis || item.hook || ''
                                  })
                                });
                                const d = await res.json();
                                if (d?.ok && d.verdict) {
                                  setVerdictMap((prev) => ({ ...prev, [activePartKey]: d.verdict }));
                                } else {
                                  setVerdictErr(d?.error || 'Could not load verdict.');
                                }
                              } catch {
                                setVerdictErr('Network error loading Deep Verdict.');
                              } finally {
                                setVerdictBusy(false);
                              }
                            }}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-gold/40 bg-gradient-to-r from-[#0e231c] via-[#121c18] to-gold/15 px-3 py-2 text-xs font-bold text-gold transition hover:border-gold/70 hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5 shrink-0" /> {verdictBusy ? 'Analyzing...' : verdict ? 'Refresh' : 'Deep Verdict'}
                          </button>
                          <button
                            type="button"
                            disabled={sharing}
                            onClick={async () => {
                              setSharing(true);
                              try {
                                await generateAndShareCard({
                                  ...item,
                                  title: slideTitle,
                                  year: slideYear,
                                  ott: slideOtt || item.ott,
                                  poster: slidePoster,
                                  hook: slideSynopsis || item.hook
                                });
                              } finally {
                                setSharing(false);
                              }
                            }}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.11] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-gold/55 hover:text-gold active:scale-[0.98] disabled:opacity-50"
                          >
                            <Share2 className="h-3.5 w-3.5 shrink-0" /> {sharing ? 'Creating...' : 'Share Card'}
                          </button>
                        </div>

                        {/* Centered Luxury Obsidian-Gold Strip: Previously On & Universe Order */}
                        <div className={`grid gap-2.5 ${(item.type === 'series' || isSwipeable) ? 'grid-cols-2' : 'grid-cols-1'}`}>
                          {(item.type === 'series' || isSwipeable) && (
                            <button
                              type="button"
                              disabled={recapBusy}
                              onClick={async () => {
                                if (seasonRecap) {
                                  setRecapMap((prev) => {
                                    const next = { ...prev };
                                    delete next[activePartKey];
                                    return next;
                                  });
                                  return;
                                }
                                setRecapBusy(true);
                                try {
                                  const res = await fetch('/api/insights', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      action: 'seasonRecap',
                                      title: item.title,
                                      year: item.year || '',
                                      type: item.type,
                                      seasonLabel: activePart ? activePart.label : (item.runtime || 'prior seasons')
                                    })
                                  });
                                  const d = await res.json();
                                  if (d?.ok && d.recap) {
                                    setVerdictErr('');
                                    setRecapMap((prev) => ({ ...prev, [activePartKey]: d.recap }));
                                  } else {
                                    setVerdictErr(d?.error || 'Could not generate Season Recap right now.');
                                  }
                                } catch {
                                  setVerdictErr('Network error generating Season Recap.');
                                } finally {
                                  setRecapBusy(false);
                                }
                              }}
                              className={`group relative inline-flex min-h-[42px] w-full items-center justify-center gap-2 overflow-hidden rounded-xl border bg-gradient-to-b from-[#1a160e] via-[#110f0a] to-[#090806] px-4 py-2 text-xs font-semibold tracking-[0.03em] transition active:scale-[0.985] disabled:opacity-50 ${
                                seasonRecap
                                  ? 'border-[#D4AF37]/75 text-[#FAF0D0] shadow-[0_0_22px_rgba(212,175,55,0.22),inset_0_1px_0_rgba(247,232,188,0.24)]'
                                  : 'border-[#D4AF37]/38 text-[#F5E6B8] shadow-[inset_0_1px_0_rgba(247,232,188,0.16)] hover:border-[#D4AF37]/65 hover:text-[#FAF0D0] hover:shadow-[0_0_18px_rgba(212,175,55,0.16),inset_0_1px_0_rgba(247,232,188,0.22)]'
                              }`}
                            >
                              <ChronoRewindIcon className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:-rotate-12" />
                              <span className="truncate">{recapBusy ? 'Recapping…' : seasonRecap ? 'Hide Recap' : 'Previously On…'}</span>
                              {seasonRecap && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E6B84F] shadow-[0_0_8px_rgba(230,184,79,0.95)]" />}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={universeBusy}
                            onClick={async () => {
                              if (universeGraph) {
                                setUniverseMap((prev) => {
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                });
                                return;
                              }
                              setUniverseBusy(true);
                              try {
                                const res = await fetch('/api/insights', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    action: 'universeGraph',
                                    title: item.title,
                                    year: item.year || '',
                                    type: item.type
                                  })
                                });
                                const d = await res.json();
                                if (d?.ok && d.universe) {
                                  setVerdictErr('');
                                  setUniverseMap((prev) => ({ ...prev, [item.id]: d.universe }));
                                } else {
                                  setVerdictErr(d?.error || 'Could not map Connected Universe right now.');
                                }
                              } catch {
                                setVerdictErr('Network error mapping Connected Universe.');
                              } finally {
                                setUniverseBusy(false);
                              }
                            }}
                            className={`group relative inline-flex min-h-[42px] w-full items-center justify-center gap-2 overflow-hidden rounded-xl border bg-gradient-to-b from-[#1a160e] via-[#110f0a] to-[#090806] px-4 py-2 text-xs font-semibold tracking-[0.03em] transition active:scale-[0.985] disabled:opacity-50 ${
                              universeGraph
                                ? 'border-[#D4AF37]/75 text-[#FAF0D0] shadow-[0_0_22px_rgba(212,175,55,0.22),inset_0_1px_0_rgba(247,232,188,0.24)]'
                                : 'border-[#D4AF37]/38 text-[#F5E6B8] shadow-[inset_0_1px_0_rgba(247,232,188,0.16)] hover:border-[#D4AF37]/65 hover:text-[#FAF0D0] hover:shadow-[0_0_18px_rgba(212,175,55,0.16),inset_0_1px_0_rgba(247,232,188,0.22)]'
                            }`}
                          >
                            <CelestialOrreryIcon className="h-4 w-4 shrink-0 transition-transform duration-500 group-hover:rotate-12" />
                            <span className="truncate">{universeBusy ? 'Mapping…' : universeGraph ? 'Hide Universe' : 'Universe Order'}</span>
                            {universeGraph && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E6B84F] shadow-[0_0_8px_rgba(230,184,79,0.95)]" />}
                          </button>
                        </div>

                        {/* Compact Inline Single-Season / Single-Part Star Rating Strip */}
                          {inlineRateOpen && activePart && onRateSinglePart && (
                            <motion.div
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.16 }}
                              className="overflow-hidden"
                            >
                              <div className="mt-1 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-gold/35 bg-[#0e1c17]/90 px-3.5 py-2.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="mr-1 text-[11px] font-semibold text-gold/90">
                                    Rate {activePart.label}:
                                  </span>
                                  {[1, 2, 3, 3.5, 4, 4.5, 5].map((val) => (
                                    <button
                                      key={val}
                                      type="button"
                                      onClick={() => {
                                        setInlineStars(val);
                                        if (val < 5) setInlineGoat(false);
                                      }}
                                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold tabular-nums transition ${
                                        inlineStars === val
                                          ? 'border-gold bg-gold/25 text-gold shadow-[0_0_12px_rgba(212,175,55,0.2)]'
                                          : 'border-white/10 bg-black/35 text-zinc-300 hover:border-gold/45 hover:text-gold'
                                      }`}
                                    >
                                      ★ {val}
                                    </button>
                                  ))}
                                  {inlineStars === 5 && (
                                    <button
                                      type="button"
                                      onClick={() => setInlineGoat((g) => !g)}
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider transition ${
                                        inlineGoat
                                          ? 'border-[#F5E6B8] bg-gradient-to-r from-[#D4AF37]/30 to-[#F5E6B8]/25 text-[#F7E8BC] shadow-[0_0_16px_rgba(212,175,55,0.35)]'
                                          : 'border-gold/35 bg-black/40 text-gold/80 hover:border-gold/70 hover:text-gold'
                                      }`}
                                    >
                                      <GoatCrestIcon className="h-3.5 w-3.5 shrink-0" /> GOAT
                                    </button>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cleanParts = allParts.map((p) => ({
                                      label: p.label,
                                      title: p.title,
                                      year: p.year,
                                      ...(p.runtime ? { runtime: p.runtime } : {}),
                                      ...(p.note ? { note: p.note } : {}),
                                      ...(p.ott ? { ott: p.ott } : {}),
                                      status: p.status,
                                      ...(p.rating ? { rating: p.rating } : {}),
                                      ...(p.isMasterpiece ? { isMasterpiece: true } : {})
                                    }));
                                    onRateSinglePart(item, activePart.origIdx, inlineStars, cleanParts, inlineStars === 5 && inlineGoat);
                                    setInlineRateOpen(false);
                                  }}
                                  className="btn-gold-luxury rounded-xl px-3.5 py-1.5 text-xs font-bold"
                                >
                                  {inlineStars === 5 && inlineGoat ? 'Save GOAT ★ 5' : `Save ★ ${inlineStars}`}
                                </button>
                              </div>
                            </motion.div>
                          )}
                      </div>
                    )}

                    {verdictErr && <p className="text-xs text-rose-400">{verdictErr}</p>}

                      {verdict && !isOverviewSlide && (
                        <motion.div
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18 }}
                          className="relative overflow-hidden rounded-2xl border border-gold/30 bg-gradient-to-br from-[#0e1b16] via-[#0e1017] to-[#13110d] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.5)] ring-1 ring-inset ring-white/[0.04]"
                        >
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/85">
                                Personal Match Verdict
                              </p>
                              <p className="mt-0.5 font-display text-base font-bold text-white">
                                {verdict.matchLabel || 'Curated Match'}
                              </p>
                            </div>
                            <div className="flex items-baseline gap-1 rounded-2xl border border-gold/45 bg-gold/15 px-3.5 py-1.5 shadow-[0_4px_16px_rgba(212,175,55,0.14)]">
                              <span className="font-display text-2xl font-bold tabular-nums text-gold">{verdict.matchScore}%</span>
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-gold/85">Match</span>
                            </div>
                          </div>

                          <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                            <div className="rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2.5">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Hook Speed</p>
                              <p className="mt-1 text-xs font-semibold text-white">{verdict.hookSpeed}</p>
                            </div>
                            <div className="rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2.5">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Ending Payoff</p>
                              <p className="mt-1 text-xs font-semibold text-emerald-300">{verdict.endingPayoff}</p>
                            </div>
                            <div className="rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2.5">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Best Watch Mode</p>
                              <p className="mt-1 text-xs font-semibold text-[#ebd594]">{verdict.bestWatchMode}</p>
                            </div>
                          </div>

                          <p className="mt-3.5 border-l-2 border-gold/55 pl-3 text-xs leading-relaxed text-zinc-200">
                            {verdict.whyItFits}
                          </p>
                          {verdict.watchOut && (
                            <p className="mt-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] text-zinc-300">
                              <span className="font-semibold text-gold">Heads-up:</span> {verdict.watchOut}
                            </p>
                          )}
                        </motion.div>
                      )}

                      {seasonRecap && (
                        <div className="rounded-2xl border border-[#D4AF37]/30 bg-gradient-to-b from-[#16130b]/95 to-[#0c0b08]/95 p-3.5 text-xs shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-bold text-[#F7E8BC]">
                              <ChronoRewindIcon className="h-4 w-4 shrink-0" />
                              <span>Previously On…</span>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={recapAudioBusy}
                                onClick={async () => {
                                  if (recapPlaying && recapAudioRef.current) {
                                    recapAudioRef.current.pause();
                                    setRecapPlaying(false);
                                    return;
                                  }
                                  const cachedSrc = recapAudioMap[activePartKey];
                                  if (cachedSrc) {
                                    if (!recapAudioRef.current) recapAudioRef.current = new Audio(cachedSrc);
                                    else recapAudioRef.current.src = cachedSrc;
                                    recapAudioRef.current.onended = () => setRecapPlaying(false);
                                    await recapAudioRef.current.play();
                                    setRecapPlaying(true);
                                    return;
                                  }
                                  setRecapAudioBusy(true);
                                  try {
                                    const spoken = [
                                      `Previously on ${item.title}.`,
                                      seasonRecap.recapSummary,
                                      Array.isArray(seasonRecap.unresolvedThreads) && seasonRecap.unresolvedThreads.length
                                        ? `Heading into next: ${seasonRecap.unresolvedThreads.join('. ')}`
                                        : ''
                                    ].filter(Boolean).join(' ');
                                    const res = await fetch('/api/insights', {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({
                                        action: 'ttsSpeak',
                                        text: spoken,
                                        cacheKey: `recap-${item.title}-${activePartKey}`,
                                        style: 'crisp cinematic narrator, warm and engaging'
                                      })
                                    });
                                    const d = await res.json();
                                    if (d?.ok && d.audioBase64) {
                                      const src = `data:${d.mimeType || 'audio/wav'};base64,${d.audioBase64}`;
                                      setRecapAudioMap((prev) => ({ ...prev, [activePartKey]: src }));
                                      if (!recapAudioRef.current) recapAudioRef.current = new Audio(src);
                                      else recapAudioRef.current.src = src;
                                      recapAudioRef.current.onended = () => setRecapPlaying(false);
                                      await recapAudioRef.current.play();
                                      setRecapPlaying(true);
                                    } else {
                                      setVerdictErr(d?.error || 'Could not generate audio recap.');
                                    }
                                  } catch {
                                    setVerdictErr('Network error playing audio recap.');
                                  } finally {
                                    setRecapAudioBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/12 px-2.5 py-0.5 text-[10px] font-bold text-[#F7E8BC] transition hover:bg-[#D4AF37]/25 disabled:opacity-50"
                              >
                                {recapPlaying ? <Pause className="h-2.5 w-2.5" /> : <Volume2 className="h-2.5 w-2.5" />}
                                <span>{recapAudioBusy ? 'Voicing…' : recapPlaying ? 'Pause' : 'Listen'}</span>
                              </button>
                              <span className="rounded-full border border-gold/30 bg-gold/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#ebd594]">
                                {seasonRecap.recappedUpTo}
                              </span>
                            </div>
                          </div>
                          <p className="mt-2 leading-relaxed text-zinc-200">{seasonRecap.recapSummary}</p>
                          {Array.isArray(seasonRecap.keyCharacters) && seasonRecap.keyCharacters.length > 0 && (
                            <div className="mt-2.5 space-y-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Key Characters</span>
                              {seasonRecap.keyCharacters.map((c: string, i: number) => (
                                <p key={i} className="text-[11px] text-zinc-300">• {c}</p>
                              ))}
                            </div>
                          )}
                          {Array.isArray(seasonRecap.unresolvedThreads) && seasonRecap.unresolvedThreads.length > 0 && (
                            <div className="mt-2.5 space-y-1 border-t border-white/[0.06] pt-2">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-gold/80">Heading Into Next</span>
                              {seasonRecap.unresolvedThreads.map((t: string, i: number) => (
                                <p key={i} className="text-[11px] text-zinc-300">→ {t}</p>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {universeGraph && (() => {
                        const sortedNodes = [...(universeGraph.nodes || [])].sort(
                          (a: any, b: any) => (Number(a?.order) || 999) - (Number(b?.order) || 999)
                        );
                        const normCur = (s: string) =>
                          String(s || '')
                            .replace(/\s*\(\d{4}.*?\)\s*$/, '')
                            .replace(/[^a-z0-9]/gi, '')
                            .toLowerCase();
                        const activeKeys = new Set([normCur(item.title), normCur(slideTitle)].filter(Boolean));
                        const modeLabel = universeGraph.orderMode && universeGraph.orderMode !== 'Standalone'
                          ? `How to Watch · ${universeGraph.orderMode}`
                          : sortedNodes.length > 1
                          ? 'How to Watch Order'
                          : 'Standalone';
                        return (
                          <div className="rounded-2xl border border-[#D4AF37]/25 bg-gradient-to-b from-[#13110c]/95 to-[#0a0c11]/95 p-3.5 text-xs shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 font-bold text-[#F7E8BC]">
                                <CelestialOrreryIcon className="h-4 w-4 shrink-0" />
                                <span>{universeGraph.universeName || 'Connected Universe'}</span>
                              </span>
                              <span className="rounded-full border border-[#D4AF37]/30 bg-[#1a160c] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#E8D59E]">
                                {modeLabel}
                              </span>
                            </div>
                            {universeGraph.watchOrderTip && (
                              <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">{universeGraph.watchOrderTip}</p>
                            )}
                            <div className="no-scrollbar mt-3 flex items-stretch gap-1.5 overflow-x-auto pb-1">
                              {sortedNodes.map((n: any, i: number) => {
                                const stepNum = n.order || i + 1;
                                const isCurrent = activeKeys.has(normCur(n.title));
                                const stepTag = String(n.stepLabel || (i === 0 ? 'Start Here' : '')).trim();
                                const isOptional = /optional/i.test(stepTag);
                                const isUpcoming = /upcoming/i.test(stepTag);
                                return (
                                  <div key={i} className="flex shrink-0 items-center gap-1.5">
                                    <div
                                      className={`flex h-full min-w-[180px] max-w-[208px] flex-col rounded-xl border p-2.5 transition ${
                                        isCurrent
                                          ? 'border-[#D4AF37]/65 bg-gradient-to-b from-[#1f1a0f] to-[#100e09] shadow-[0_0_16px_rgba(212,175,55,0.16)]'
                                          : 'border-white/10 bg-white/[0.03]'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span className="rounded-md bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-gold">
                                          #{stepNum} · {n.relation}
                                        </span>
                                        <span className="text-[10px] tabular-nums text-zinc-500">{n.year}</span>
                                      </div>
                                      <p className="mt-1.5 font-semibold text-white line-clamp-1">{n.title}</p>
                                      <div className="mt-1 flex flex-wrap items-center gap-1">
                                        {isCurrent && (
                                          <span className="rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2 py-0.5 text-[9.5px] font-bold text-[#F7E8BC]">
                                            You&apos;re Here
                                          </span>
                                        )}
                                        {!isCurrent && i === 0 && sortedNodes.length > 1 && (
                                          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-300">
                                            Start Here
                                          </span>
                                        )}
                                        {isOptional && (
                                          <span className="rounded-full border border-zinc-500/35 bg-zinc-500/10 px-2 py-0.5 text-[9.5px] font-medium text-zinc-300">
                                            Optional
                                          </span>
                                        )}
                                        {isUpcoming && (
                                          <span className="rounded-full border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[9.5px] font-semibold text-amber-300">
                                            Upcoming
                                          </span>
                                        )}
                                        {n.ott && (
                                          <span className="inline-block rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-[10px] text-zinc-300">
                                            {n.ott}
                                          </span>
                                        )}
                                      </div>
                                      {n.note && <p className="mt-1.5 text-[10.5px] leading-snug text-zinc-400">{n.note}</p>}
                                    </div>
                                    {i < sortedNodes.length - 1 && (
                                      <span
                                        aria-hidden="true"
                                        className="shrink-0 select-none text-xs font-semibold text-[#D4AF37]/65"
                                      >
                                        →
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                  </div>
                </motion.div>
            </div>

            {/* Minimal Quiet-Luxury Pagination Bar (no arrows, no "Swipe" text) */}
            {isSwipeable && (
              <div className="shrink-0 border-t border-white/[0.08] bg-[#090b0f] px-4 py-2.5">
                <div className="flex flex-col items-center justify-center gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[10px] font-bold uppercase tracking-[0.2em] text-gold/90">
                      {currentDockLabel}
                    </span>
                    <span className="text-[10px] font-medium tabular-nums text-zinc-500">
                      {safeSlideIdx + 1} / {totalSlides}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: totalSlides }).map((_, idx) => {
                      const active = idx === safeSlideIdx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => goToSlide(idx)}
                          aria-label={idx === 0 ? 'Overview' : visibleParts[idx - 1]?.label || `Slide ${idx}`}
                          className="relative flex h-2 items-center justify-center p-0.5"
                        >
                          <span
                            className={`block h-1.5 rounded-full transition-all duration-200 ${
                              active
                                ? 'w-5 bg-gold shadow-[0_0_10px_rgba(212,175,55,0.55)]'
                                : 'w-1.5 bg-white/25 hover:bg-white/55'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function WatchedRatingModal({
  item,
  goatCount = 0,
  onClose,
  onSave
}: {
  item: WatchlistItem | null;
  goatCount?: number;
  onClose: () => void;
  onSave: (
    rating: number,
    review: string,
    meta?: {
      status?: 'Watched' | 'Half-Watched';
      isMasterpiece?: boolean;
      parts?: Array<{ label: string; title: string; year?: string; status: string; rating?: number; isMasterpiece?: boolean }>;
      progressNote?: string;
    }
  ) => void;
}) {
  type PartEntry = { label: string; title: string; year?: string; status: string; rating?: number; isMasterpiece?: boolean };
  const [stars, setStars] = useState<number>(5);
  const [isGoat, setIsGoat] = useState<boolean>(false);
  const [review, setReview] = useState('');
  const [partsList, setPartsList] = useState<PartEntry[]>([]);
  const [loadingParts, setLoadingParts] = useState(false);

  const isMultiMovieBundle = (it: WatchlistItem) =>
    /trilogy|parts|\(\s*1\s*[&,\-–]\s*2|collection|2 films|3 movies|duology/i.test(
      `${it.title || ''} ${it.runtime || ''}`
    );

  useEffect(() => {
    if (!item) {
      setPartsList([]);
      setLoadingParts(false);
      return;
    }
    const defaultR = Number(item.rating) || 4.5;
    const initStars = Number(item.rating) || 5;
    setStars(initStars);
    setIsGoat(initStars === 5 && Boolean(item.isMasterpiece));
    setReview(item.userReview || '');

    // 1. Existing structured parts on the card (e.g., Panchayat S1..S5, Princess Switch Trilogy, Christmas Chronicles)
    if (Array.isArray(item.parts) && item.parts.length >= 2) {
      setPartsList(
        item.parts.map((pt) => ({
          ...pt,
          rating: pt.rating ?? (pt.status === 'Watched' ? defaultR : undefined)
        }))
      );
      setLoadingParts(false);
      return;
    }

    // 2. Multi-season series detectable from runtime string
    if (item.type === 'series') {
      const m = String(item.runtime || '').match(/(\d+)\s*seasons?/i);
      const count = m ? Math.min(20, Math.max(1, Number(m[1]))) : 0;
      if (count >= 2) {
        setPartsList(
          Array.from({ length: count }, (_, i) => ({
            label: `S${i + 1}`,
            title: `Season ${i + 1}`,
            status: item.status === 'Watched' ? 'Watched' : 'To Watch',
            rating: item.status === 'Watched' ? defaultR : undefined
          }))
        );
        setLoadingParts(false);
        return;
      }
    }

    // 3. Lazy TMDB lookup for series with unknown season count OR multi-film bundles (using belongs_to_collection)
    if (item.type === 'series' || isMultiMovieBundle(item)) {
      setPartsList([]);
      setLoadingParts(true);
      let alive = true;
      const cleanTitle = String(item.title || '')
        .replace(/\s*\((?:trilogy|1\s*[&,\-–]\s*2|parts?\s*1\s*[&,\-–]\s*2|collection)\)\s*/gi, '')
        .trim();
      const qs = new URLSearchParams({
        action: 'details',
        title: cleanTitle || item.title,
        year: (item.year || '').slice(0, 4),
        type: item.type === 'series' ? 'series' : 'movie'
      });
      fetch(`/api/state?${qs.toString()}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => {
          if (!alive || !d?.ok) return;
          if (item.type === 'series') {
            const sm = String(d?.details?.seasons || '').match(/(\d+)\s*season/i);
            const cnt = sm ? Math.min(20, Math.max(1, Number(sm[1]))) : 1;
            if (cnt >= 2) {
              setPartsList(
                Array.from({ length: cnt }, (_, i) => ({
                  label: `S${i + 1}`,
                  title: `Season ${i + 1}`,
                  status: item.status === 'Watched' ? 'Watched' : 'To Watch',
                  rating: item.status === 'Watched' ? defaultR : undefined
                }))
              );
            }
          } else if (Array.isArray(d?.details?.collectionParts) && d.details.collectionParts.length >= 2) {
            setPartsList(
              d.details.collectionParts.map((cp: any) => ({
                label: cp.label,
                title: cp.title,
                year: cp.year || '',
                status: item.status === 'Watched' ? 'Watched' : 'To Watch',
                rating: item.status === 'Watched' ? defaultR : undefined
              }))
            );
          }
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoadingParts(false);
        });
      return () => {
        alive = false;
      };
    }

    setPartsList([]);
    setLoadingParts(false);
  }, [item]);

  const isMulti = partsList.length >= 2;
  const watchedParts = partsList.filter((p) => p.status === 'Watched');
  const remainingParts = partsList.filter((p) => p.status !== 'Watched');
  const allPartsWatched = isMulti && watchedParts.length === partsList.length;

  const computedAvg = useMemo(() => {
    if (!isMulti || !watchedParts.length) return stars;
    const vals = watchedParts.map((p) => Number(p.rating || stars));
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return Math.round(avg * 10) / 10;
  }, [isMulti, watchedParts, stars]);

  const togglePartWatched = (idx: number) => {
    setPartsList((prev) =>
      prev.map((pt, i) => {
        if (i !== idx) return pt;
        const nextWatched = pt.status !== 'Watched';
        return {
          ...pt,
          status: nextWatched ? 'Watched' : 'To Watch',
          rating: nextWatched ? pt.rating ?? (Number(item?.rating) || 4.5) : undefined
        };
      })
    );
  };

  const setPartRating = (idx: number, val: number) => {
    setPartsList((prev) =>
      prev.map((pt, i) =>
        i === idx
          ? { ...pt, status: 'Watched', rating: val, isMasterpiece: val === 5 ? Boolean(pt.isMasterpiece) : false }
          : pt
      )
    );
  };

  const togglePartGoat = (idx: number) => {
    setPartsList((prev) =>
      prev.map((pt, i) =>
        i === idx && Number(pt.rating) === 5
          ? { ...pt, isMasterpiece: !pt.isMasterpiece }
          : pt
      )
    );
  };

  const toggleSelectAllParts = () => {
    const defR = Number(item?.rating) || 4.5;
    if (allPartsWatched) {
      setPartsList((prev) => prev.map((pt, i) => ({ ...pt, status: i === 0 ? 'Watched' : 'To Watch', rating: i === 0 ? pt.rating ?? defR : undefined })));
    } else {
      setPartsList((prev) => prev.map((pt) => ({ ...pt, status: 'Watched', rating: pt.rating ?? defR })));
    }
  };

  const formatLabels = (list: PartEntry[]) => {
    const labels = list.map((p) => p.label);
    if (labels.length <= 1) return labels[0] || '';
    if (labels.every((l) => /^S\d+$/i.test(l))) {
      const nums = labels.map((l) => Number(l.slice(1))).sort((a, b) => a - b);
      const consecutive = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
      if (consecutive) return `S${nums[0]}–S${nums[nums.length - 1]}`;
    }
    return labels.join(', ');
  };

  const handleConfirm = () => {
    if (!isMulti) {
      onSave(stars, review.trim(), { status: 'Watched', isMasterpiece: stars === 5 && isGoat });
      return;
    }
    if (!watchedParts.length) return;
    const isPartial = remainingParts.length > 0;
    const progressNote = isPartial
      ? `Watched ${formatLabels(watchedParts)} • Up Next: ${formatLabels(remainingParts)}`
      : '';
    const anyGoatPart = watchedParts.some((p) => Boolean(p.isMasterpiece));
    onSave(computedAvg, review.trim(), {
      status: isPartial ? 'Half-Watched' : 'Watched',
      isMasterpiece: anyGoatPart,
      parts: partsList,
      progressNote
    });
  };

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-gold/25 bg-gradient-to-b from-[#13171d] via-[#0e1117] to-[#0a0c10] p-5 shadow-2xl sm:p-6"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">Watched Vault</p>
                <h3 className="mt-0.5 font-display text-lg font-bold text-white">{item.title}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 transition hover:border-gold/40 hover:text-gold"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {loadingParts && (
                <p className="text-xs text-zinc-400">Checking seasons &amp; installments…</p>
              )}

              {isMulti ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-zinc-200">
                      {item.type === 'series' ? 'Select Watched Seasons & Rate Each' : 'Select Watched Parts & Rate Each'}
                    </p>
                    <button
                      type="button"
                      onClick={toggleSelectAllParts}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                        allPartsWatched
                          ? 'border-gold/60 bg-gold/20 text-gold'
                          : 'border-white/15 bg-white/[0.04] text-zinc-300 hover:border-gold/45 hover:text-gold'
                      }`}
                    >
                      {allPartsWatched ? 'All Selected' : 'Select All'}
                    </button>
                  </div>

                  <div className="space-y-2">
                    {partsList.map((pt, idx) => {
                      const checked = pt.status === 'Watched';
                      const displayTitle =
                        pt.title && pt.title.toLowerCase() !== pt.label.toLowerCase()
                          ? `${pt.title}${pt.year ? ` (${pt.year})` : ''}`
                          : pt.label;
                      return (
                        <div
                          key={`${pt.label}-${idx}`}
                          className={`rounded-xl border p-2.5 transition ${
                            checked
                              ? 'border-emerald-400/40 bg-[#0d261e]/45'
                              : 'border-white/[0.08] bg-white/[0.02]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => togglePartWatched(idx)}
                            className="flex w-full items-center justify-between gap-2 text-left"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold transition ${
                                  checked
                                    ? 'border-emerald-400 bg-emerald-500/25 text-[#a7e3cb]'
                                    : 'border-white/20 bg-black/40 text-transparent'
                                }`}
                              >
                                ✓
                              </span>
                              <div className="min-w-0">
                                <p className={`truncate text-xs font-semibold ${checked ? 'text-white' : 'text-zinc-300'}`}>
                                  {displayTitle}
                                </p>
                              </div>
                            </div>
                            {checked && pt.rating && (
                              <span className="shrink-0 rounded-full border border-gold/45 bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold tabular-nums">
                                ★ {Number(pt.rating).toFixed(1)}
                              </span>
                            )}
                          </button>

                          {checked && (
                            <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-white/[0.06] pt-2">
                              {[1, 2, 3, 3.5, 4, 4.5, 5].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => setPartRating(idx, v)}
                                  className={`rounded-lg px-2 py-1 text-[11px] font-bold tabular-nums transition ${
                                    Number(pt.rating) === v
                                      ? 'bg-gold text-obsidian'
                                      : 'bg-white/[0.04] text-gold/85 hover:bg-gold/20 hover:text-gold'
                                  }`}
                                >
                                  {v.toFixed(1)}
                                </button>
                              ))}
                              {Number(pt.rating) === 5 && (
                                <button
                                  type="button"
                                  onClick={() => togglePartGoat(idx)}
                                  title="Crown this installment as GOAT (5★+)"
                                  className={`ml-auto inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-extrabold uppercase tracking-wider transition ${
                                    pt.isMasterpiece
                                      ? 'border-[#F5E6B8] bg-gradient-to-r from-[#D4AF37]/30 to-[#F5E6B8]/25 text-[#F7E8BC] shadow-[0_0_14px_rgba(212,175,55,0.3)]'
                                      : 'border-gold/35 bg-black/35 text-gold/80 hover:border-gold/65 hover:text-gold'
                                  }`}
                                >
                                  <GoatCrestIcon className="h-3.5 w-3.5 shrink-0" /> GOAT
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {watchedParts.length > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-gold/25 bg-gold/[0.06] px-3 py-2 text-xs">
                      <span className="text-zinc-300">
                        {remainingParts.length > 0
                          ? `Up Next: ${formatLabels(remainingParts)}`
                          : 'All watched — moves to Watched Vault'}
                      </span>
                      <span className="shrink-0 font-bold text-gold tabular-nums">★ {computedAvg.toFixed(1)} avg</span>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-medium text-zinc-300">Your Star Rating (1 to 5)</p>
                    <span className="rounded-full border border-gold/40 bg-gold/15 px-2.5 py-0.5 text-xs font-bold text-gold tabular-nums">
                      {formatStars(stars)} {stars.toFixed(1)}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          setStars(v);
                          if (v < 5) setIsGoat(false);
                        }}
                        className={`min-h-[40px] rounded-xl border text-xs font-bold transition ${v === 5 ? 'col-span-2' : ''} ${
                          stars === v
                            ? 'border-gold/70 bg-gold/20 text-gold shadow-[0_0_16px_rgba(212,175,55,0.16)]'
                            : 'border-white/[0.09] bg-white/[0.03] text-zinc-300 hover:border-gold/45 hover:text-gold'
                        }`}
                      >
                        {v} ★
                      </button>
                    ))}
                  </div>
                  {stars === 5 && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      onClick={() => setIsGoat((g) => !g)}
                      className={`mt-3 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left transition ${
                        isGoat
                          ? 'border-[#F5E6B8]/75 bg-gradient-to-r from-[#2c2108]/95 via-[#3b2c0a]/95 to-[#1f1706]/95 text-[#F7E8BC] shadow-[0_0_24px_rgba(212,175,55,0.28)]'
                          : 'border-gold/30 bg-gold/[0.05] text-zinc-200 hover:border-gold/60 hover:bg-gold/[0.1]'
                      }`}
                    >
                      <span className="flex items-center gap-2 text-xs font-bold">
                        <GoatCrestIcon className={`h-4 w-4 shrink-0 transition ${isGoat ? 'opacity-100' : 'opacity-80'}`} />
                        {isGoat ? 'Crowned as GOAT (5★+ Masterpiece)' : 'Crown as GOAT (Beyond 5★)'}
                      </span>
                      <span className="shrink-0 text-[10.5px] font-semibold text-gold/80 tabular-nums">
                        {goatCount > 0 ? `${goatCount} in vault` : 'Rare Tier'}
                      </span>
                    </motion.button>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">Quick Note (optional)</label>
                <input
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                  placeholder="Loved the climax, great weekend watch..."
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-obsidian/90 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-gold focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] rounded-xl border border-white/12 bg-white/[0.03] px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isMulti && watchedParts.length === 0}
                  onClick={handleConfirm}
                  className="btn-gold-luxury min-h-[42px] rounded-xl px-5 py-2 text-xs font-bold disabled:opacity-45"
                >
                  {isMulti && remainingParts.length > 0 ? 'Save Progress' : 'Save to Watched Vault'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const DROP_REASONS = ['Too Slow', 'Weak Story', 'Not My Vibe', 'Bad Dub / Acting', 'Too Dark'];

export function HalfWatchedModal({
  item,
  onClose,
  onSave,
  onWatchedInTheatre
}: {
  item: WatchlistItem | null;
  onClose: () => void;
  onSave: (note: string, status: 'Half-Watched' | 'Dropped') => void;
  onWatchedInTheatre?: (item: WatchlistItem, rating: number, review: string) => void;
}) {
  const [mode, setMode] = useState<'Half-Watched' | 'Theatre' | 'Dropped'>('Half-Watched');
  const [note, setNote] = useState('');
  const [theatreRating, setTheatreRating] = useState<number>(4);
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);

  useEffect(() => {
    if (item) {
      setMode(item.status === 'Dropped' ? 'Dropped' : 'Half-Watched');
      setNote(item.progressNote || '');
      setTheatreRating(4);
      setSelectedReasons([]);
    }
  }, [item]);

  const toggleReason = (reason: string) => {
    setSelectedReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]
    );
  };

  const handleConfirm = () => {
    if (mode === 'Theatre' && item && onWatchedInTheatre) {
      onWatchedInTheatre(item, theatreRating, note.trim());
      return;
    }
    if (mode === 'Dropped') {
      const parts = [...selectedReasons, note.trim()].filter(Boolean);
      onSave(parts.join(' • '), 'Dropped');
    } else {
      onSave(note.trim(), 'Half-Watched');
    }
  };

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-b from-[#13171d] via-[#0e1117] to-[#0a0c10] p-6 shadow-2xl"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">Watch Progress</p>
                <h3 className="mt-0.5 font-display text-lg font-bold text-white">{item.title}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 transition hover:border-gold/40 hover:text-gold"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 3-Choice Mode Selector (Paused / Watched in Theatre / Drop) */}
            <div className={`mt-4 grid gap-1.5 rounded-xl border border-white/[0.08] bg-black/35 p-1.5 ${onWatchedInTheatre ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <button
                type="button"
                onClick={() => setMode('Half-Watched')}
                className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                  mode === 'Half-Watched'
                    ? 'border border-gold/45 bg-gold/15 text-gold shadow-[0_0_16px_rgba(212,175,55,0.12)]'
                    : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Pause className="h-3.5 w-3.5 shrink-0" /> Paused
              </button>
              {onWatchedInTheatre && (
                <button
                  type="button"
                  onClick={() => setMode('Theatre')}
                  className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                    mode === 'Theatre'
                      ? 'border border-amber-400/55 bg-amber-500/18 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.18)]'
                      : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Film className="h-3.5 w-3.5 shrink-0" /> Theatre
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode('Dropped')}
                className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                  mode === 'Dropped'
                    ? 'border border-rose-500/45 bg-[#2A1015]/90 text-rose-200 shadow-[0_0_16px_rgba(225,29,72,0.14)]'
                    : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <X className="h-3.5 w-3.5 shrink-0" /> Drop
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {mode === 'Theatre' ? (
                <div className="space-y-3">
                  <p className="text-xs leading-relaxed text-zinc-300">
                    Log as <span className="font-semibold text-amber-200">Watched in Theatre</span> — moves straight into your Watched Vault with positive cinema taste signal (no drop penalty).
                  </p>
                  <div className="rounded-2xl border border-amber-400/30 bg-amber-500/[0.06] p-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300">Your Theatre Rating</p>
                    <div className="mt-2 flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setTheatreRating(star)}
                          className={`flex h-10 w-10 items-center justify-center rounded-xl border text-sm font-bold transition ${
                            star <= theatreRating
                              ? 'border-gold/65 bg-gold/20 text-gold shadow-[0_0_12px_rgba(230,184,79,0.2)]'
                              : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-gold/35 hover:text-gold/80'
                          }`}
                        >
                          ★
                        </button>
                      ))}
                      <span className="ml-auto text-xs font-bold text-gold tabular-nums">{theatreRating} / 5</span>
                    </div>
                  </div>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note (e.g., Watched in IMAX / PVR with friends)..."
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-obsidian/90 px-3.5 py-2 text-sm text-white placeholder-zinc-400 focus:border-gold focus:outline-none"
                  />
                </div>
              ) : mode === 'Half-Watched' ? (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Where did you stop?
                  </label>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g., S1 E4 or 45 mins in..."
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-obsidian/90 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-gold focus:outline-none"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="mb-2 block text-xs font-medium text-zinc-300">
                      What didn&apos;t work for you?
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DROP_REASONS.map((reason) => {
                        const active = selectedReasons.includes(reason);
                        return (
                          <button
                            key={reason}
                            type="button"
                            onClick={() => toggleReason(reason)}
                            className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                              active
                                ? 'border-rose-400/55 bg-[#3A141C] text-rose-100'
                                : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:border-rose-400/35 hover:text-rose-200'
                            }`}
                          >
                            {reason}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note for CineMate (e.g., stopped at ep 2)..."
                    className="min-h-[42px] w-full rounded-xl border border-white/15 bg-obsidian/90 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-rose-400/60 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] rounded-xl border border-white/12 bg-white/[0.03] px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className={
                    mode === 'Dropped'
                      ? 'min-h-[42px] rounded-xl border border-rose-500/45 bg-[#2A1015] px-5 py-2 text-xs font-bold text-rose-100 transition hover:border-rose-400/70 hover:bg-[#3A141C]'
                      : 'btn-gold-luxury min-h-[42px] rounded-xl px-5 py-2 text-xs font-bold'
                  }
                >
                  {mode === 'Dropped' ? 'Drop Title' : mode === 'Theatre' ? `Save Theatre Watch (${theatreRating}★)` : 'Save Progress'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PickForMeModal({
  open,
  watchlist,
  profileMemory,
  extraGenres = [],
  extraMoods = [],
  guestPreview = false,
  onClose,
  onOpenTrailer,
  onOpenDetails
}: {
  open: boolean;
  watchlist: WatchlistItem[];
  profileMemory?: ProfileMemory | null;
  extraGenres?: string[];
  extraMoods?: string[];
  guestPreview?: boolean;
  onClose: () => void;
  onOpenTrailer: (t: { title: string; year?: string; type?: string; key?: string }) => void;
  onOpenDetails?: (item: WatchlistItem) => void;
}) {
  const [timeOpt, setTimeOpt] = useState<'any' | 'short' | 'movie' | 'binge'>('any');
  const [settingOpt, setSettingOpt] = useState<'any' | 'solo' | 'date' | 'friends' | 'latenight' | 'dinner'>('any');
  const [genreOpt, setGenreOpt] = useState<string>('any');
  const [moodOpt, setMoodOpt] = useState<string>('any');
  const [pick, setPick] = useState<WatchlistItem | null>(null);
  const [whyTonight, setWhyTonight] = useState<string>('');
  const [pacingLabel, setPacingLabel] = useState<string>('');
  const [aiPowered, setAiPowered] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [excludeIds, setExcludeIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) {
      setExcludeIds([]);
    }
  }, [open]);

  // Keep all approved Genre & Mood chips visible; grey out & disable 0-match chips until a matching title (To Watch or Paused) enters Cinephile
  const { availableGenres, availableMoods } = useMemo(() => {
    const active = watchlist.filter(
      (x) => x.section !== 'future' && ((x.status || 'To Watch') === 'To Watch' || x.status === 'Half-Watched')
    );
    const compact = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const blobOf = (x: WatchlistItem) =>
      compact(`${x.title || ''} ${(x.genres || []).join(' ')} ${(Array.isArray(x.mood) ? x.mood : x.mood ? [x.mood] : []).join(' ')} ${x.hook || ''}`);

    const gAll = Array.from(new Set<string>([...APPROVED_CORE_GENRES, ...(extraGenres || [])]));
    const mAll = Array.from(new Set<string>([...APPROVED_CORE_MOODS, ...(extraMoods || [])]));

    const hasGenreMatch = (g: string) => {
      const gc = compact(g);
      return active.some((x) => {
        const normG = normalizeGenresForDisplay(x.genres, extraGenres, false);
        return (
          normG.some((xg) => compact(xg) === gc || compact(xg).includes(gc)) ||
          (x.genres || []).some((xg) => compact(xg).includes(gc)) ||
          blobOf(x).includes(gc)
        );
      });
    };
    const hasMoodMatch = (m: string) => {
      const mc = compact(m);
      const isComedyMood = mc.includes('laughoutloud') || mc === 'comedy';
      return active.some((x) => {
        const mList = Array.isArray(x.mood) ? x.mood : x.mood ? [x.mood] : [];
        const normM = normalizeMoodsForDisplay(x.mood, extraMoods, false);
        if (
          normM.some((xm) => compact(xm) === mc || compact(xm).includes(mc)) ||
          mList.some((xm) => compact(xm).includes(mc)) ||
          blobOf(x).includes(mc)
        ) {
          return true;
        }
        if (isComedyMood) {
          const normG = normalizeGenresForDisplay(x.genres, extraGenres, false);
          const gStr = [...normG, ...(x.genres || [])].join(' ').toLowerCase();
          if (/comedy|satire|rom-?com|funny|humor/.test(gStr)) return true;
        }
        return false;
      });
    };

    return {
      availableGenres: gAll.map((label) => ({ label, enabled: hasGenreMatch(label) })),
      availableMoods: mAll.map((label) => ({ label, enabled: hasMoodMatch(label) }))
    };
  }, [watchlist, extraGenres, extraMoods]);

  useEffect(() => {
    if (genreOpt !== 'any' && !availableGenres.some((g) => g.label === genreOpt && g.enabled)) {
      setGenreOpt('any');
    }
    if (moodOpt !== 'any' && !availableMoods.some((m) => m.label === moodOpt && m.enabled)) {
      setMoodOpt('any');
    }
  }, [availableGenres, availableMoods, genreOpt, moodOpt]);

  const runLocalFallback = (excluded: string[]) => {
    const base = watchlist.filter((x) => x.section !== 'future' && ((x.status || 'To Watch') === 'To Watch' || x.status === 'Half-Watched'));
    let pool = base.filter((x) => !excluded.includes(x.id));
    if (!pool.length) pool = base;
    if (timeOpt === 'movie') {
      const m = pool.filter((x) => x.type !== 'series');
      if (m.length) pool = m;
    } else if (timeOpt === 'short') {
      const s = pool.filter((x) => {
        if (x.type === 'series') return true;
        const rt = String(x.runtime || '');
        if (/\bep(?:isode)?s?\b/i.test(rt)) return true;
        if (/\d+\s*h/i.test(rt)) return false;
        const m = rt.match(/(\d+)\s*(?:m|min)/i);
        return Boolean(m && Number(m[1]) < 60);
      });
      if (s.length) pool = s;
    } else if (timeOpt === 'binge') {
      const s = pool.filter((x) => x.type === 'series' || /trilogy|parts|2 films|seasons|episodes/i.test(x.runtime || x.title || ''));
      if (s.length) pool = s;
    }
    const blobOf = (x: WatchlistItem) =>
      `${(x.genres || []).join(' ')} ${Array.isArray(x.mood) ? x.mood.join(' ') : x.mood || ''} ${x.hook || ''}`.toLowerCase();
    if (settingOpt === 'date') {
      const d = pool.filter((x) => /romance|romantic|heartwarming|cozy|comfort|comedy|love|holiday/.test(blobOf(x)));
      if (d.length) pool = d;
    } else if (settingOpt === 'solo') {
      const s = pool.filter((x) => /thriller|mystery|crime|dark|gritty|mind-bending|action|fast-paced|slow-burn|intense/.test(blobOf(x)));
      if (s.length) pool = s;
    } else if (settingOpt === 'friends') {
      const fr = pool.filter((x) => /action|adventure|comedy|laugh-out-loud|heist|fast-paced|thriller|satire/.test(blobOf(x)));
      if (fr.length) pool = fr;
    } else if (settingOpt === 'latenight') {
      const ln = pool.filter((x) => /thriller|mystery|slow-burn|atmospheric|cozy|comfort|fast-paced|dark/.test(blobOf(x)));
      if (ln.length) pool = ln;
    } else if (settingOpt === 'dinner') {
      const dn = pool.filter((x) => /light|feel-good|cozy|comfort|laugh-out-loud|comedy|heartwarming|family/.test(blobOf(x)));
      if (dn.length) pool = dn;
    }
    if (genreOpt !== 'any') {
      const g = pool.filter((x) => normalizeGenresForDisplay(x.genres, extraGenres, false).includes(genreOpt));
      if (g.length) pool = g;
    }
    if (moodOpt !== 'any') {
      const mm = pool.filter((x) => normalizeMoodsForDisplay(x.mood, extraMoods, false).includes(moodOpt));
      if (mm.length) pool = mm;
    }
    if (pool.length) {
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      setPick(chosen);
      setAiPowered(false);
      setWhyTonight(`Matched to your active queue—ready to stream on ${chosen.ott || 'OTT'}.`);
      setExcludeIds((prev) => [...prev.slice(-8), chosen.id]);
    }
  };

  const runPick = async (isNext = false) => {
    const nextExcluded = isNext && pick ? [...excludeIds.slice(-8), pick.id] : excludeIds;
    if (guestPreview) {
      setBusy(true);
      setTimeout(() => {
        runLocalFallback(nextExcluded);
        setBusy(false);
      }, 220);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/pick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timeOpt,
          settingOpt,
          genreOpt,
          moodOpt,
          excludeIds: nextExcluded,
          localHour: new Date().getHours()
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data?.pick) {
        setPick(data.pick);
        setWhyTonight(data.whyTonight || '');
        setPacingLabel(data.pacingLabel || '');
        setAiPowered(Boolean(data.aiPowered));
        setExcludeIds((prev) => [...prev.slice(-8), String(data.pick.id)]);
      } else {
        runLocalFallback(nextExcluded);
      }
    } catch {
      runLocalFallback(nextExcluded);
    } finally {
      setBusy(false);
    }
  };

  const pickGenres = pick ? normalizeGenresForDisplay(pick.genres, extraGenres, false).slice(0, 3) : [];
  const pickMoods = pick ? normalizeMoodsForDisplay(pick.mood, extraMoods, false).slice(0, 2) : [];
  const explainable = useMemo(
    () =>
      pick
        ? computeExplainableMatch(pick, {
            watchlist,
            profileMemory,
            timeOpt,
            settingOpt,
            genreOpt,
            moodOpt
          })
        : null,
    [pick, watchlist, profileMemory, timeOpt, settingOpt, genreOpt, moodOpt]
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-gold/30 bg-gradient-to-b from-[#111524] via-[#0B0E18] to-[#080A11] p-5 shadow-[0_28px_72px_rgba(0,0,0,0.85)] sm:p-6"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">CineMate AI Concierge</p>
                <h3 className="mt-0.5 font-display text-xl font-bold text-white">Decide in 15 Seconds</h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Weighs your Watched Vault DNA, Favourites &amp; tonight&apos;s setting.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-zinc-300 transition hover:border-gold/50 hover:text-gold"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {/* Row 1: Time Available */}
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">Time Available</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['any', 'Any Time'],
                    ['short', '< 45m / Ep'],
                    ['movie', '~2 Hr Movie'],
                    ['binge', 'Weekend Binge']
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTimeOpt(id as any)}
                      className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs transition ${
                        timeOpt === id
                          ? 'border-gold/55 bg-gold/15 font-bold text-gold shadow-[0_0_16px_rgba(230,184,79,0.14)]'
                          : 'border-white/10 bg-white/[0.03] font-medium text-zinc-300 hover:border-gold/35 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Setting / Occasion */}
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">Setting</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['any', 'Any Setting'],
                    ['solo', 'Solo'],
                    ['date', 'Date Night'],
                    ['friends', 'Friends / Group'],
                    ['latenight', 'Late Night'],
                    ['dinner', 'Dinner / Light']
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSettingOpt(id as any)}
                      className={`min-h-[34px] rounded-xl border px-3 py-1 text-xs transition ${
                        settingOpt === id
                          ? 'border-gold/55 bg-gold/15 font-bold text-gold shadow-[0_0_16px_rgba(230,184,79,0.14)]'
                          : 'border-white/10 bg-white/[0.03] font-medium text-zinc-300 hover:border-gold/35 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 3: Genre (Dynamic from Approved Taste Profile in Active Queue — Champagne Gold) */}
              {availableGenres.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">Genre</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGenreOpt('any')}
                      className={`min-h-[32px] shrink-0 rounded-full border px-3 py-1 text-[11px] transition ${
                        genreOpt === 'any'
                          ? 'border-gold/55 bg-gold/15 font-semibold text-[#ebd594]'
                          : 'border-white/10 bg-white/[0.03] font-medium text-zinc-400 hover:border-gold/35 hover:text-zinc-200'
                      }`}
                    >
                      Any Genre
                    </button>
                    {availableGenres.map((g) => (
                      <button
                        key={g.label}
                        type="button"
                        disabled={!g.enabled}
                        title={g.enabled ? g.label : `No "${g.label}" titles in Cinephile yet`}
                        onClick={() => g.enabled && setGenreOpt(g.label)}
                        className={`min-h-[32px] shrink-0 rounded-full border px-3 py-1 text-[11px] transition ${
                          !g.enabled
                            ? 'cursor-not-allowed border-white/[0.04] bg-transparent font-normal text-zinc-600/70 opacity-30'
                            : genreOpt === g.label
                              ? 'border-gold/65 bg-gold/20 font-semibold text-[#f3df9e] shadow-[0_0_12px_rgba(230,184,79,0.16)]'
                              : 'border-white/20 bg-white/[0.06] font-medium text-zinc-100 hover:border-gold/45 hover:bg-white/[0.09] hover:text-white'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Row 4: Mood (Dynamic from Approved Taste Profile in Active Queue — Deep Emerald) */}
              {availableMoods.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">Mood</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMoodOpt('any')}
                      className={`min-h-[32px] shrink-0 rounded-full border px-3 py-1 text-[11px] transition ${
                        moodOpt === 'any'
                          ? 'border-emerald-400/45 bg-[#0d261e] font-semibold text-[#a7e3cb]'
                          : 'border-white/10 bg-white/[0.03] font-medium text-zinc-400 hover:border-emerald-400/30 hover:text-zinc-200'
                      }`}
                    >
                      Any Mood
                    </button>
                    {availableMoods.map((m) => (
                      <button
                        key={m.label}
                        type="button"
                        disabled={!m.enabled}
                        title={m.enabled ? m.label : `No "${m.label}" titles in Cinephile yet`}
                        onClick={() => m.enabled && setMoodOpt(m.label)}
                        className={`min-h-[32px] shrink-0 rounded-full border px-3 py-1 text-[11px] transition ${
                          !m.enabled
                            ? 'cursor-not-allowed border-white/[0.04] bg-transparent font-normal text-zinc-600/70 opacity-30'
                            : moodOpt === m.label
                              ? 'border-emerald-400/55 bg-[#0f2f24] font-semibold text-[#b4ebd5] shadow-[0_0_12px_rgba(52,211,153,0.14)]'
                              : 'border-white/20 bg-white/[0.06] font-medium text-zinc-100 hover:border-emerald-400/40 hover:bg-white/[0.09] hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => runPick(false)}
                className="btn-gold-luxury inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-70"
              >
                {busy ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Curating with CineMate AI…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> Reveal Tonight&apos;s Pick
                  </>
                )}
              </button>
            </div>

            {pick && (
              <motion.div
                key={pick.id}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="relative mt-4 overflow-hidden rounded-2xl border border-gold/35 bg-[#0A0D16]/95 p-4 shadow-xl"
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenDetails) {
                        onClose();
                        onOpenDetails(pick);
                      }
                    }}
                    className="poster-sheen relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-obsidian shadow-lg transition hover:border-gold/50"
                  >
                    <img
                      referrerPolicy="no-referrer"
                      src={pick.poster || FALLBACK_POSTER}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_POSTER;
                      }}
                      alt={pick.title}
                      className="h-full w-full object-cover object-top"
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-gold/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold">
                        <Sparkles className="h-2.5 w-2.5" />
                        {aiPowered ? 'AI Curated' : 'Taste DNA Match'}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ottBadgeClass(pick.ott)}`}>
                        {pick.ott || 'OTT'}
                      </span>
                    </div>
                    <h4 className="mt-1.5 font-display text-base font-bold leading-snug text-white">
                      {pick.title} {pick.year && <span className="font-sans text-xs font-semibold text-gold/90">({pick.year})</span>}
                    </h4>
                    {(pacingLabel || pick.runtime) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                        <span>{pacingLabel || pick.runtime}</span>
                      </div>
                    )}
                    {whyTonight && (
                      <p className="mt-2 border-l-2 border-gold/55 pl-2.5 text-xs leading-relaxed text-zinc-200">
                        {whyTonight}
                      </p>
                    )}
                    {(pickGenres.length > 0 || pickMoods.length > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {pickGenres.map((g) => (
                          <span
                            key={g}
                            className="rounded-full border border-gold/30 bg-gold/[0.08] px-2 py-0.5 text-[10px] font-medium text-[#ebd594]"
                          >
                            {g}
                          </span>
                        ))}
                        {pickMoods.map((m) => (
                          <span
                            key={m}
                            className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-2 py-0.5 text-[10px] font-medium text-[#a7e3cb]"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {/* Explainable AI — Taste DNA Match Breakdown */}
                {explainable && (
                  <div className="mt-3.5 rounded-xl border border-gold/25 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold/90">
                        Why This Pick • Taste DNA
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-[#0d261e]/90 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#a7e3cb]">
                        {explainable.score}% Match
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#133A2C] via-emerald-400 to-gold transition-all duration-500"
                        style={{ width: `${explainable.score}%` }}
                      />
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {explainable.signals.map((sig) => (
                        <div
                          key={sig.label}
                          className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#090B12]/80 px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">{sig.label}</p>
                            <p className="line-clamp-2 text-[11px] leading-snug text-zinc-200">{sig.detail}</p>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-[10px] font-bold tabular-nums ${
                              sig.weight === '+0%'
                                ? 'text-zinc-500'
                                : sig.tone === 'gold'
                                  ? 'text-gold'
                                  : sig.tone === 'emerald'
                                    ? 'text-[#a7e3cb]'
                                    : 'text-zinc-300'
                            }`}
                          >
                            {sig.weight}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-3.5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  {(pick.url || pick.ott) && (
                    <a
                      href={getCanonicalOttUrl(pick.url, pick.ott, pick.title)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handleSmartWatchClick(e, pick.url, pick.ott, pick.title)}
                      className="btn-gold-luxury inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" /> Watch Now
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onOpenTrailer({
                        title: pick.title,
                        year: pick.year,
                        type: pick.type,
                        key: pick.trailerKey
                      })
                    }
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-gold/35 bg-white/[0.03] px-3.5 py-1.5 text-xs font-semibold text-gold transition hover:bg-gold/10"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" /> Trailer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runPick(true)}
                    className="col-span-2 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-gold/45 hover:text-gold disabled:opacity-60 sm:col-span-1"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Next Pick
                  </button>
                </div>
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PinModal({
  open,
  onClose,
  onVerify
}: {
  open: boolean;
  onClose: () => void;
  onVerify: (pin: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const result = await onVerify(pin.trim());
    setBusy(false);
    if (result.ok) {
      setPin('');
      onClose();
    } else {
      setErr(result.error || 'Incorrect 4-digit PIN.');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <motion.form
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-b from-[#13171d] via-[#0e1117] to-[#0a0c10] p-6 shadow-2xl"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />
            <div className="flex items-center gap-2 text-gold">
              <Lock className="h-4 w-4" />
              <h3 className="font-display text-lg font-bold text-white">Unlock Edit Mode</h3>
            </div>
            <p className="mt-1 text-xs text-zinc-400">Enter your 4-digit CineMate PIN to edit or save changes.</p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              autoFocus
              className="mt-4 min-h-[46px] w-full rounded-xl border border-white/15 bg-obsidian/90 px-4 text-center text-lg tracking-[0.4em] text-white focus:border-gold focus:outline-none"
            />
            {err && <p className="mt-2 text-xs text-rose-400">{err}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-xl border border-white/12 bg-white/[0.03] px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury min-h-[42px] rounded-xl px-5 py-2 text-xs font-bold tracking-wide disabled:opacity-50"
              >
                {busy ? 'Checking...' : 'Unlock'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const CORE_OTTS = [
  'Netflix',
  'Prime Video',
  'JioHotstar',
  'SonyLIV',
  'ZEE5',
  'Apple TV+',
  'Amazon MX Player',
  'Airtel Xstream'
];

const CORE_LANGUAGES = [
  'English',
  'Hindi',
  'Marathi',
  'Malayalam (Hindi Dub)',
  'Tamil (Hindi Dub)',
  'Telugu (Hindi Dub)',
  'Kannada (Hindi Dub)'
];

export const CORE_GENRES = [
  'Action & Adventure',
  'Thriller & Mystery',
  'Crime & Detective',
  'Fantasy & Mythology',
  'Horror Comedy',
  'Drama',
  'Comedy & Satire',
  'Romance',
  'Documentary & True Crime',
  'Anime & Animation',
  'Historical & Period',
  'Biopic & Sports',
  'Family',
  'Indian Army & Historical War',
  'Book Adaptation',
  'Comedy Thriller'
];

export const CORE_MOODS = [
  'Light & Feel-Good',
  'Romantic / Heartwarming',
  'Mind-Bending / Smart',
  'Dark & Gritty',
  'Emotional / Tearjerker',
  'Laugh-Out-Loud Comedy',
  'Cozy / Comfort Watch',
  'Epic / High-Scale',
  'Slow-Burn / Atmospheric',
  'Fast-Paced / Bingeable',
  'Nostalgic'
];

export function SettingsModal({
  open,
  profileMemory,
  onClose,
  onSaveNotes,
  onExportBackup
}: {
  open: boolean;
  profileMemory: ProfileMemory;
  onClose: () => void;
  onSaveNotes: (notes: string) => void;
  onExportBackup: () => void;
}) {
  const [notes, setNotes] = useState('');
  useEffect(() => {
    setNotes(profileMemory?.tasteNotes || '');
  }, [profileMemory, open]);

  const lovedTitles = profileMemory?.watchedAndLoved || [];
  const ratingsMap = profileMemory?.watchedRatings || {};
  const dedupeCI = (list: string[]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of list) {
      const k = item.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        out.push(item.trim());
      }
    }
    return out;
  };
  const allGenres = dedupeCI([...CORE_GENRES, ...(profileMemory?.extraGenres || [])]);
  const allMoods = dedupeCI([...CORE_MOODS, ...(profileMemory?.extraMoods || [])]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 backdrop-blur-md sm:p-5"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-gold/25 bg-[#0A0C13] shadow-[0_32px_90px_rgba(0,0,0,0.95)]"
          >
            {/* Warm Top Gold Ambient Spotlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(circle_at_50%_0%,rgba(230,184,79,0.14),transparent_72%)]"
            />

            {/* Pinned Editorial Member Header */}
            <div className="relative z-10 flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3.5">
                {AVATAR_DATA_URI ? (
                  <img
                    src={AVATAR_DATA_URI}
                    alt="Profile avatar"
                    className="h-12 w-12 shrink-0 rounded-2xl border border-gold/50 object-cover shadow-[0_0_24px_rgba(230,184,79,0.18)]"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-gold/40 bg-gold/15 font-display text-lg font-bold text-gold">
                    S
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="truncate font-display text-xl font-bold tracking-tight text-white">
                    Taste Profile
                  </h3>
                  <p className="mt-0.5 text-xs font-medium tracking-wide text-gold/85">
                    Private India OTT Dossier
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Taste Profile"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.03] text-zinc-300 transition hover:border-gold/45 hover:text-gold"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Luxury Taste Dossier Body with subtle scroll fade cue */}
            <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 pb-8 sm:px-6 [scrollbar-color:rgba(212,175,55,0.45)_transparent] [scrollbar-width:thin]">
              {/* 1. Active India OTT Platforms (All 8 with authentic brand colors) */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold/90">
                    Active India OTTs
                  </p>
                  <span className="text-[11px] font-medium text-zinc-500 tabular-nums">
                    {CORE_OTTS.length} platforms
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {CORE_OTTS.map((ott) => (
                    <span
                      key={ott}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${ottBadgeClass(ott)}`}
                    >
                      {ott}
                    </span>
                  ))}
                </div>
              </div>

              <div className="h-px bg-white/[0.06]" />

              {/* 2. Languages & Audio */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold/90">
                    Languages &amp; Audio
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CORE_LANGUAGES.map((lang) => (
                    <span
                      key={lang}
                      className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-zinc-200"
                    >
                      {lang}
                    </span>
                  ))}
                </div>
              </div>

              <div className="h-px bg-white/[0.06]" />

              {/* 3. Selected Genres (Every genre explicitly in pills) */}
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold/90">
                    Favorite Genres
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allGenres.map((genre) => (
                    <span
                      key={genre}
                      className="rounded-full border border-gold/30 bg-gold/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#ebd594]"
                    >
                      {genre}
                    </span>
                  ))}
                </div>
              </div>

              <div className="h-px bg-white/[0.06]" />

              {/* 4. Selected Moods (Every mood explicitly in pills) */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold/90">
                    Curated Moods
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allMoods.map((mood) => (
                    <span
                      key={mood}
                      className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-2.5 py-1 text-[11px] font-medium text-[#a7e3cb]"
                    >
                      {mood}
                    </span>
                  ))}
                </div>
              </div>

              <div className="h-px bg-white/[0.06]" />

              {/* 5. Watched & Loved Starred Chips */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold/90">
                    Favourites
                  </p>
                  {lovedTitles.length > 0 && (
                    <span className="text-[11px] font-medium text-zinc-500 tabular-nums">
                      {lovedTitles.length} {lovedTitles.length === 1 ? 'title' : 'titles'}
                    </span>
                  )}
                </div>
                {lovedTitles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {lovedTitles.map((rawTitle) => {
                      const baseKey = String(rawTitle).replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
                      const r = ratingsMap[baseKey];
                      return (
                        <span
                          key={rawTitle}
                          className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-gold/[0.09] px-3 py-1 text-[11px] font-medium text-zinc-100"
                        >
                          <Star className="h-3 w-3 shrink-0 fill-gold text-gold" />
                          <span>{rawTitle}</span>
                          {r && <span className="ml-0.5 font-bold text-gold tabular-nums">{r}</span>}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400">
                    None logged yet — tell Curator in Chat what you watched &amp; loved.
                  </p>
                )}
              </div>

              <div className="h-px bg-white/[0.06]" />

              {/* 6. Custom Taste Notes */}
              <div>
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-gold/90">
                  Custom Taste Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add personal taste rules, favorite directors, or mood preferences..."
                  className="w-full resize-none rounded-2xl border border-white/12 bg-white/[0.03] p-3.5 text-xs leading-relaxed text-white placeholder-zinc-500 transition focus:border-gold/55 focus:outline-none"
                />
              </div>
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0A0C13] to-transparent"
              />
            </div>

            {/* Pinned Balanced 2-Column Footer */}
            <div className="relative z-10 grid grid-cols-2 gap-2.5 border-t border-white/[0.08] bg-[#080A10] px-5 py-3.5 sm:px-6">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-gold/40 hover:text-gold"
              >
                <Download className="h-3.5 w-3.5" /> Export JSON
              </button>
              <button
                type="button"
                onClick={() => onSaveNotes(notes)}
                className="btn-gold-luxury inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
              >
                <Save className="h-3.5 w-3.5" /> Save Notes
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}


export function PostWatchModal({
  item,
  onClose
}: {
  item: WatchlistItem | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!item) return;
    let alive = true;
    setLoading(true);
    setData(null);
    setErr('');
    fetch('/api/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'postWatch', title: item.title, year: item.year, type: item.type })
    })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d?.ok && d.deepDive) setData(d.deepDive);
        else setErr(d?.error || 'Could not load post-watch breakdown.');
      })
      .catch(() => {
        if (alive) setErr('Network error loading breakdown.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [item]);

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-gold/30 bg-[#0D1019] p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                  <Eye className="h-3 w-3" /> Spoilers Unlocked • Watched Vault
                </span>
                <h3 className="mt-2 font-display text-xl font-bold text-white sm:text-2xl">
                  {item.title} {item.year && <span className="text-base font-normal text-gold">({item.year})</span>}
                </h3>
                <p className="text-xs text-zinc-400">Ending Explained, Hidden Details &amp; Sequel Status</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-zinc-300 hover:border-gold hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loading && (
              <div className="py-12 text-center text-sm text-zinc-400">
                Unpacking the ending, subtle clues &amp; Easter eggs...
              </div>
            )}

            {err && <p className="py-8 text-center text-sm text-rose-400">{err}</p>}

            {data && (
              <div className="mt-5 space-y-5">
                <div className="rounded-2xl border border-gold/25 bg-gold/5 p-4">
                  <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-gold">Ending Explained</h4>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-100">{data.endingExplained}</p>
                </div>

                {Array.isArray(data.hiddenDetails) && data.hiddenDetails.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-amber-300">
                      Hidden Details &amp; Easter Eggs
                    </h4>
                    <ul className="mt-2.5 space-y-2">
                      {data.hiddenDetails.map((pt: string, i: number) => (
                        <li
                          key={i}
                          className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm leading-relaxed text-zinc-200"
                        >
                          {pt}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {data.realInspiration && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-sky-300">
                      Symbolism &amp; Behind the Scenes
                    </h4>
                    <p className="mt-1.5 text-sm leading-relaxed text-zinc-200">{data.realInspiration}</p>
                  </div>
                )}

                {data.sequelStatus && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
                      Sequel / Next Season Status
                    </h4>
                    <p className="mt-1.5 text-sm leading-relaxed text-zinc-100">{data.sequelStatus}</p>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function WrappedModal({
  open,
  vault,
  profileMemory,
  onClose,
  showToast
}: {
  open: boolean;
  vault: WatchlistItem[];
  profileMemory?: ProfileMemory;
  onClose: () => void;
  showToast: (msg: string) => void;
}) {
  const [slide, setSlide] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [aiPosterUrl, setAiPosterUrl] = useState<string>('');
  const [aiPosterBusy, setAiPosterBusy] = useState(false);
  const [aiPersona, setAiPersona] = useState<{ personaTitle: string; personaTagline: string; signatureNote?: string } | null>(null);

  useEffect(() => {
    if (open) setSlide(0);
  }, [open]);

  const dna = useMemo(() => computeVaultTasteDna(vault, profileMemory), [vault, profileMemory]);

  const lastPersonaFpRef = React.useRef<string>('');
  useEffect(() => {
    if (!open || !vault.length) return;
    if (lastPersonaFpRef.current === dna.fingerprint && aiPersona) return;
    let cancelled = false;
    setAiPersona(null);
    fetch('/api/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'wrappedPersona',
        crownJewel: dna.crownJewel?.title || '',
        topTitles: dna.topLovedTitles,
        topGenres: dna.topGenres,
        avgRating: dna.avg
      })
    })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.ok && d.persona?.personaTitle) {
          lastPersonaFpRef.current = dna.fingerprint;
          setAiPersona(d.persona);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, dna.fingerprint]);

  const summary = useMemo<WrappedSummary>(() => {
    const gLow = dna.topGenres.join(' ').toLowerCase();
    let fallbackTitle = 'The Obsidian Auteur';
    let fallbackTagline = 'Selective, sharp, and allergic to filler—your archive favours high-craft storytelling.';
    if (gLow.includes('thriller') || gLow.includes('crime') || gLow.includes('mystery')) {
      fallbackTitle = 'The Velvet Tactician';
      fallbackTagline = 'Drawn to layered suspense, razor-sharp screenplays, and unforgettable third-act payoffs.';
    } else if (gLow.includes('romance') || gLow.includes('comedy') || gLow.includes('drama')) {
      fallbackTitle = 'The Prestige Storyteller';
      fallbackTagline = 'You gravitate toward lived-in characters, emotional resonance, and timeless craft.';
    }

    return {
      totalTitles: dna.totalTitles,
      moviesCount: dna.mov,
      seriesCount: dna.ser,
      estHours: dna.estHours,
      avgRating: dna.avg === '—' ? '5.0' : dna.avg,
      topOtt: dna.topOtt || 'Multi-OTT',
      topGenres: dna.topGenres,
      personaTitle: aiPersona?.personaTitle || fallbackTitle,
      personaTagline: aiPersona?.personaTagline || fallbackTagline,
      crownJewel: dna.crownJewel
    };
  }, [dna, aiPersona]);

  const hasStarCast = dna.topActors.length > 0 || dna.topActresses.length > 0;
  const totalSlides = hasStarCast ? 5 : 4;
  const personaSlideIdx = hasStarCast ? 4 : 3;
  const editionYear = new Date().getFullYear();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 backdrop-blur-lg"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90dvh] min-h-[540px] w-full max-w-md flex-col justify-between overflow-y-auto rounded-[28px] border border-[#D4AF37]/40 bg-[#06070B] p-5 shadow-[0_36px_110px_rgba(0,0,0,0.98)] ring-1 ring-inset ring-[#D4AF37]/15 sm:min-h-[600px] sm:p-6"
          >
            {/* Inner Architectural Gold Hairline Frame */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2.5 rounded-[20px] border border-[#D4AF37]/15"
            />
            {/* Atmospheric Crown Jewel Velvet Wash */}
            {summary.crownJewel?.poster && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.16]">
                <img
                  referrerPolicy="no-referrer"
                  src={summary.crownJewel.poster}
                  alt=""
                  className="h-full w-full scale-110 object-cover blur-3xl saturate-125"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-[#07130f]/82 via-[#06070B]/90 to-[#06070B]/98" />
              </div>
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-52 bg-[radial-gradient(circle_at_50%_0%,rgba(212,175,55,0.2),transparent_70%)]"
            />

            {/* Top Progress Bars + Private Club Crest */}
            <div className="relative z-10">
              <div className="flex items-center gap-1.5">
                {Array.from({ length: totalSlides }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSlide(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/12"
                  >
                    <motion.div
                      initial={false}
                      animate={{ width: idx <= slide ? '100%' : '0%' }}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full rounded-full bg-gradient-to-r from-[#F7E8BC] via-[#D4AF37] to-[#9E7B23]"
                    />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Wrapped"
                  className="ml-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/25 bg-black/55 text-zinc-300 transition hover:border-[#D4AF37]/60 hover:text-[#F7E8BC]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 flex items-center justify-center gap-2">
                <img
                  src="/icon-192.png?v=a3"
                  alt="CineMate"
                  className="h-5 w-5 rounded-md border border-[#D4AF37]/45 object-cover"
                />
                <p className="text-[9.5px] font-bold uppercase tracking-[0.28em] text-[#D4AF37]">
                  CineMate Wrapped • {slide + 1} / {totalSlides}
                </p>
              </div>
            </div>

            {/* Slide Content */}
            <AnimatePresence mode="wait">
              <motion.div
                key={slide}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.98 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 my-6 flex flex-1 flex-col items-center justify-center text-center"
              >
                {slide === 0 && (
                  <>
                    <img
                      src="/emblem-dna.png"
                      alt=""
                      className="mb-2.5 h-14 w-14 opacity-90 drop-shadow-[0_0_16px_rgba(212,175,55,0.28)]"
                    />
                    <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#D4AF37]/85">
                      Edition {editionYear} • Watched Vault
                    </span>
                    <h3 className="mt-2.5 font-display text-3xl font-bold tracking-tight text-[#FAF6EC]">
                      Your Cinema Ledger
                    </h3>
                    <div className="mt-6 grid w-full grid-cols-2 gap-3">
                      {[
                        { label: 'Titles Archived', value: String(summary.totalTitles), cls: 'text-[#FAF6EC]' },
                        { label: 'Hours Immersed', value: `${summary.estHours}h`, cls: 'bg-gradient-to-b from-[#F7E8BC] to-[#C89F2F] bg-clip-text text-transparent' },
                        { label: 'Format Split', value: `${summary.moviesCount}M · ${summary.seriesCount}S`, cls: 'text-zinc-200 text-2xl' },
                        { label: 'Archive Score', value: `★ ${summary.avgRating}`, cls: 'text-emerald-300 text-2xl' }
                      ].map((st, idx) => (
                        <motion.div
                          key={st.label}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.26, delay: idx * 0.06 }}
                          className="rounded-2xl border border-[#D4AF37]/20 bg-gradient-to-b from-[#13110c]/90 to-[#090a0f]/90 p-4 shadow-[inset_0_1px_0_rgba(247,232,188,0.08)]"
                        >
                          <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-zinc-400">{st.label}</p>
                          <p className={`mt-1.5 font-display text-3xl font-bold tabular-nums ${st.cls}`}>{st.value}</p>
                        </motion.div>
                      ))}
                    </div>
                    {(dna.goatCount > 0 || dna.fiveStarCount > 0) && (
                      <p className="mt-4 text-[11px] font-medium tracking-wide text-[#D4AF37]/85">
                        {dna.goatCount > 0
                          ? `${dna.goatCount} crowned GOAT ${dna.goatCount === 1 ? 'masterpiece' : 'masterpieces'} • ${dna.fiveStarCount} top-rated (4.5★+)`
                          : `${dna.fiveStarCount} top-rated masterpieces (4.5★+) in your personal vault`}
                      </p>
                    )}
                  </>
                )}

                {slide === 1 && (
                  <>
                    <span className="crown-jewel-sheen inline-flex items-center gap-1.5 rounded-full border border-[#F5E6B8]/45 bg-gradient-to-r from-[#241b07]/90 via-[#312409]/90 to-[#1a1305]/90 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.24em] text-[#F7E8BC] shadow-[0_0_16px_rgba(212,175,55,0.22)]">
                      <GoatCrestIcon className="h-3.5 w-3.5 shrink-0" /> Crown Jewel
                    </span>
                    {summary.crownJewel ? (
                      <>
                        <motion.div
                          initial={{ opacity: 0, scale: 0.94 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                          className="relative mt-5"
                        >
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -inset-3 rounded-3xl bg-[radial-gradient(circle,rgba(212,175,55,0.28),transparent_70%)] blur-xl"
                          />
                          <div className="relative h-56 w-38 overflow-hidden rounded-2xl border border-[#D4AF37]/55 bg-obsidian shadow-[0_24px_60px_rgba(0,0,0,0.85)] ring-1 ring-inset ring-[#F7E8BC]/20">
                            <img
                              referrerPolicy="no-referrer"
                              src={summary.crownJewel.poster || FALLBACK_POSTER}
                              alt={summary.crownJewel.title}
                              className="h-full w-full object-cover object-top"
                            />
                          </div>
                        </motion.div>
                        <h3 className="mt-5 font-display text-2xl font-bold tracking-tight text-[#FAF6EC]">
                          {summary.crownJewel.title}
                        </h3>
                        <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/35 bg-[#15120b]/90 px-3.5 py-1 text-[11px] font-semibold text-[#F5E6B8]">
                          <span>{summary.crownJewel.year || 'Archive Pick'}</span>
                          <span className="text-[#D4AF37]/50">•</span>
                          <span className="text-[#D4AF37]">
                            ★ {Number(summary.crownJewel.rating || 5).toFixed(1)}
                          </span>
                          {isGoatItem(summary.crownJewel) && (
                            <>
                              <span className="text-[#D4AF37]/50">•</span>
                              <span className="inline-flex items-center gap-1 font-extrabold uppercase tracking-wider text-[#F7E8BC]">
                                <GoatCrestIcon className="h-3.5 w-3.5 shrink-0" /> GOAT
                              </span>
                            </>
                          )}
                          {summary.crownJewel.ott && (
                            <>
                              <span className="text-[#D4AF37]/50">•</span>
                              <span className="text-zinc-300">{summary.crownJewel.ott}</span>
                            </>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="mt-4 text-sm text-zinc-400">Rate titles in your Watched Vault to crown your #1 pick.</p>
                    )}
                  </>
                )}

                {slide === 2 && (
                  <>
                    <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#D4AF37]">
                      Weighted Taste DNA
                    </span>
                    <h3 className="mt-2.5 font-display text-3xl font-bold tracking-tight text-[#FAF6EC]">
                      {summary.topOtt}
                    </h3>
                    <p className="mt-1.5 text-xs tracking-wide text-zinc-400">
                      Your #1 home theatre{dna.topOttPct > 0 ? ` · ${dna.topOttPct}% of archive plays` : ''}
                    </p>
                    <div className="mt-6 w-full space-y-3 text-left">
                      <p className="text-center text-[10px] font-bold uppercase tracking-[0.24em] text-[#D4AF37]/85">
                        Signature Genres
                      </p>
                      <div className="space-y-2.5">
                        {(dna.topGenreShares.length > 0
                          ? dna.topGenreShares.slice(0, 4)
                          : summary.topGenres.map((g) => ({ name: g, pct: 33 }))
                        ).map((gs, idx) => {
                          const maxPct = dna.topGenreShares[0]?.pct || 100;
                          const barWidth = Math.max(18, Math.round((gs.pct / maxPct) * 100));
                          return (
                            <motion.div
                              key={gs.name}
                              initial={{ opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ duration: 0.28, delay: idx * 0.07 }}
                              className="rounded-xl border border-[#D4AF37]/25 bg-gradient-to-b from-[#17140d]/90 to-[#0b0a08]/90 px-3.5 py-2.5"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-[#F5E6B8]">
                                  {idx === 0 ? 'I. ' : idx === 1 ? 'II. ' : idx === 2 ? 'III. ' : 'IV. '}
                                  {gs.name}
                                </span>
                                <span className="font-bold tabular-nums text-[#D4AF37]">{gs.pct}%</span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${barWidth}%` }}
                                  transition={{ duration: 0.5, delay: 0.12 + idx * 0.08, ease: [0.22, 1, 0.36, 1] }}
                                  className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] via-[#F5E6B8] to-[#C89F2F]"
                                />
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {hasStarCast && slide === 3 && (
                  <>
                    <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#D4AF37]">
                      Star Cast Affinity
                    </span>
                    <h3 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#FAF6EC]">
                      Your Most Watched Stars
                    </h3>
                    <div className="mt-5 grid w-full grid-cols-1 gap-3.5 text-left">
                      {dna.topActors.length > 0 && (
                        <div className="rounded-2xl border border-[#D4AF37]/25 bg-gradient-to-b from-[#14110b]/90 to-[#090a0f]/90 p-3.5">
                          <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]/85">
                            Top Actors
                          </p>
                          <div className="space-y-2">
                            {dna.topActors.slice(0, 3).map((p, idx) => (
                              <div key={p.name} className="flex items-center gap-2.5">
                                {p.profileUrl ? (
                                  <img
                                    referrerPolicy="no-referrer"
                                    src={p.profileUrl}
                                    alt={p.name}
                                    className="h-9 w-9 shrink-0 rounded-full border border-[#D4AF37]/45 object-cover object-top"
                                  />
                                ) : (
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D4AF37]/35 bg-[#D4AF37]/12 text-xs font-bold text-[#F5E6B8]">
                                    {p.name.slice(0, 1)}
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold text-[#FAF6EC]">
                                    {idx + 1}. {p.name}
                                  </p>
                                  <p className="text-[11px] text-zinc-400">
                                    {p.count} {p.count === 1 ? 'title' : 'titles'}
                                    {p.avgRating > 0 ? ` · ★ ${p.avgRating.toFixed(1)}` : ''}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {dna.topActresses.length > 0 && (
                        <div className="rounded-2xl border border-emerald-400/25 bg-gradient-to-b from-[#0b1713]/90 to-[#090a0f]/90 p-3.5">
                          <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300/90">
                            Top Actresses
                          </p>
                          <div className="space-y-2">
                            {dna.topActresses.slice(0, 3).map((p, idx) => (
                              <div key={p.name} className="flex items-center gap-2.5">
                                {p.profileUrl ? (
                                  <img
                                    referrerPolicy="no-referrer"
                                    src={p.profileUrl}
                                    alt={p.name}
                                    className="h-9 w-9 shrink-0 rounded-full border border-emerald-400/45 object-cover object-top"
                                  />
                                ) : (
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-500/12 text-xs font-bold text-emerald-200">
                                    {p.name.slice(0, 1)}
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold text-[#FAF6EC]">
                                    {idx + 1}. {p.name}
                                  </p>
                                  <p className="text-[11px] text-zinc-400">
                                    {p.count} {p.count === 1 ? 'title' : 'titles'}
                                    {p.avgRating > 0 ? ` · ★ ${p.avgRating.toFixed(1)}` : ''}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {slide === personaSlideIdx && (
                  <>
                    <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#D4AF37]">
                      Cinema Persona
                    </span>
                    <h3 className="mt-3 bg-gradient-to-b from-[#FAF6EC] via-[#F5E6B8] to-[#C89F2F] bg-clip-text font-display text-3xl font-bold tracking-tight text-transparent">
                      {summary.personaTitle}
                    </h3>
                    <p className="mt-3 max-w-xs text-[13px] leading-relaxed text-zinc-300">
                      {summary.personaTagline}
                    </p>
                    {aiPersona?.signatureNote && (
                      <p className="mt-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]/80">
                        {aiPersona.signatureNote}
                      </p>
                    )}

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        disabled={sharing}
                        onClick={async () => {
                          setSharing(true);
                          try {
                            await generateAndShareWrappedCard(summary, showToast);
                          } finally {
                            setSharing(false);
                          }
                        }}
                        className="btn-gold-luxury inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold disabled:opacity-50"
                      >
                        <Share2 className="h-4 w-4" /> {sharing ? 'Rendering Card…' : 'Share Wrapped Card'}
                      </button>
                      <button
                        type="button"
                        disabled={aiPosterBusy}
                        onClick={async () => {
                          setAiPosterBusy(true);
                          try {
                            const res = await fetch('/api/insights', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'wrappedPoster',
                                personaTitle: summary.personaTitle,
                                topGenres: dna.topGenres,
                                topTitles: dna.topLovedTitles.slice(0, 4)
                              })
                            });
                            const d = await res.json();
                            if (d?.ok && d.imageBase64) {
                              setAiPosterUrl(`data:${d.mimeType || 'image/png'};base64,${d.imageBase64}`);
                              showToast?.('Editorial Poster crafted with Nano Banana 2!');
                            } else {
                              showToast?.(d?.error || 'Could not generate AI poster right now.');
                            }
                          } catch {
                            showToast?.('Network error generating AI poster.');
                          } finally {
                            setAiPosterBusy(false);
                          }
                        }}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-gradient-to-b from-[#17140d] to-[#0a0907] px-4 py-2.5 text-xs font-bold text-[#F7E8BC] shadow-[0_0_18px_rgba(212,175,55,0.16)] transition hover:border-[#D4AF37]/75 disabled:opacity-50"
                      >
                        <Sparkles className="h-4 w-4 text-[#D4AF37]" />{' '}
                        {aiPosterBusy ? 'Crafting Poster…' : aiPosterUrl ? 'Regenerate Poster' : 'AI Editorial Poster'}
                      </button>
                    </div>
                    {aiPosterUrl && (
                      <div className="mt-4 flex flex-col items-center gap-2">
                        <div className="rounded-2xl border border-[#D4AF37]/45 bg-black/50 p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.75)]">
                          <img
                            src={aiPosterUrl}
                            alt="CineMate Editorial Wrapped Poster"
                            className="max-h-48 rounded-xl object-contain"
                          />
                        </div>
                        <a
                          href={aiPosterUrl}
                          download="cinemate-editorial-wrapped.png"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 bg-[#D4AF37]/12 px-3 py-1 text-[11px] font-semibold text-[#F7E8BC] hover:bg-[#D4AF37]/25"
                        >
                          <Download className="h-3 w-3" /> Save Editorial Poster
                        </a>
                      </div>
                    )}
                  </>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Bottom Controls */}
            <div className="relative z-10 flex items-center justify-between border-t border-[#D4AF37]/15 pt-3">
              <button
                type="button"
                disabled={slide === 0}
                onClick={() => setSlide((s) => Math.max(0, s - 1))}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-[#D4AF37]/40 hover:text-[#F5E6B8] disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" /> Prev
              </button>
              <button
                type="button"
                onClick={() => (slide < totalSlides - 1 ? setSlide((s) => s + 1) : onClose())}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/15 px-4 py-2 text-xs font-bold text-[#F5E6B8] transition hover:bg-[#D4AF37]/25"
              >
                {slide < totalSlides - 1 ? (
                  <>
                    Next <ChevronRight className="h-4 w-4" />
                  </>
                ) : (
                  'Done'
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function DismissRecModal({
  item,
  source = 'recommended',
  onClose,
  onConfirm
}: {
  item: (RecommendedItem | WatchlistItem) | null;
  source?: 'recommended' | 'cinelounge' | 'cinephile';
  onClose: () => void;
  onConfirm: (
    item: RecommendedItem | WatchlistItem,
    reason: string,
    extra?: { rating?: number; review?: string; watchedVia?: 'ott' | 'theatre' }
  ) => void;
}) {
  const [selected, setSelected] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [watchedRating, setWatchedRating] = useState<number>(4);

  useEffect(() => {
    if (item) {
      setSelected('');
      setNote('');
      setWatchedRating(4);
    }
  }, [item]);

  const reasons = [
    'Watched in Theatre',
    'Already Watched',
    'Recommend Later',
    'Not Available on India OTT',
    'Not My Vibe',
    'No Hindi Dub',
    'Wrong OTT / Rent',
    'Too Dark / Slow',
    'Not Interested in Genre'
  ];

  const isTheatreWatch = selected === 'Watched in Theatre';
  const isAlreadyWatched = selected === 'Already Watched' || isTheatreWatch;
  const isSnooze =
    selected === 'Recommend Later' ||
    selected === 'Not Available on India OTT' ||
    /\blater\b|not right now|sometime later/i.test(note);

  const submit = (quick = false) => {
    if (!item) return;
    if (!quick && isAlreadyWatched) {
      onConfirm(item, isTheatreWatch ? 'Watched in Theatre' : 'Already Watched', {
        rating: watchedRating,
        review: note.trim(),
        watchedVia: isTheatreWatch ? 'theatre' : 'ott'
      });
      return;
    }
    const finalReason = quick
      ? 'Not Approved'
      : [selected, note.trim()].filter(Boolean).join(' — ') || 'Not Approved';
    onConfirm(item, finalReason);
  };

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-gold/25 bg-gradient-to-b from-[#141422] via-[#0B0D16] to-[#080910] p-5 shadow-[0_28px_72px_rgba(0,0,0,0.85)] sm:p-6"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/85">
                  {source === 'cinelounge' ? 'Drop from Cinelounge' : source === 'cinephile' ? 'Drop from Cinephile' : 'Drop from Cinepicks'}
                </p>
                <h3 className="mt-0.5 line-clamp-1 font-display text-lg font-bold text-white">
                  {item.title}{' '}
                  {item.year && <span className="font-sans text-xs font-semibold text-gold/90">({item.year})</span>}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {isTheatreWatch
                    ? 'Logs as a Theatre Watch in your Vault — zero drop penalty & positive cinema signal for AI.'
                    : isAlreadyWatched
                    ? 'Rate it to move straight into your Watched Vault & Taste DNA.'
                    : isSnooze
                    ? 'Snoozes for 45 days before Cinepicks re-checks or resurfaces it.'
                    : 'Optional — helps CineMate sharpen future recommendations.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-zinc-300 transition hover:border-gold/50 hover:text-gold"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">Quick Reason</p>
              <div className="flex flex-wrap gap-1.5">
                {reasons.map((r) => {
                  const active = selected === r;
                  const activeCls =
                    r === 'Watched in Theatre'
                      ? 'border-amber-400/65 bg-amber-500/20 font-semibold text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.24)]'
                      : r === 'Already Watched'
                      ? 'border-gold/60 bg-gold/20 font-semibold text-gold shadow-[0_0_14px_rgba(230,184,79,0.2)]'
                      : r === 'Recommend Later' || r === 'Not Available on India OTT'
                      ? 'border-emerald-400/55 bg-[#0d261e]/90 font-semibold text-[#a7e3cb] shadow-[0_0_14px_rgba(16,185,129,0.16)]'
                      : 'border-rose-400/55 bg-rose-500/20 font-semibold text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.16)]';
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSelected(active ? '' : r)}
                      className={`min-h-[34px] rounded-xl border px-3 py-1 text-xs transition ${
                        active
                          ? activeCls
                          : 'border-white/10 bg-white/[0.03] font-medium text-zinc-300 hover:border-gold/35 hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>

            {isAlreadyWatched && (
              <div className="mt-3.5 rounded-2xl border border-gold/25 bg-gold/[0.06] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold/90">Your Rating</p>
                <div className="mt-2 flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setWatchedRating(star)}
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border text-sm font-bold transition ${
                        star <= watchedRating
                          ? 'border-gold/65 bg-gold/20 text-gold shadow-[0_0_12px_rgba(230,184,79,0.2)]'
                          : 'border-white/10 bg-white/[0.03] text-zinc-500 hover:border-gold/35 hover:text-gold/70'
                      }`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ml-auto text-xs font-bold text-gold tabular-nums">{watchedRating} / 5</span>
                </div>
              </div>
            )}

            <div className="mt-3.5">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submit(false);
                }}
                placeholder={
                  isAlreadyWatched
                    ? 'Optional quick review note for your Watched Vault...'
                    : 'Or add a custom note (e.g., recommend me later, slow pacing)...'
                }
                className="w-full rounded-xl border border-white/12 bg-black/45 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 outline-none transition focus:border-gold/55"
              />
            </div>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => submit(true)}
                className="min-h-[42px] rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
              >
                Quick Drop
              </button>
              <button
                type="button"
                onClick={() => submit(false)}
                className={
                  isAlreadyWatched
                    ? 'btn-gold-luxury min-h-[42px] flex-1 rounded-xl px-4 py-2 text-xs font-bold tracking-wide transition'
                    : isSnooze
                    ? 'min-h-[42px] flex-1 rounded-xl border border-emerald-400/50 bg-gradient-to-b from-[#133A2C] to-[#0B241B] px-4 py-2 text-xs font-bold text-[#d2f5e6] transition hover:brightness-110'
                    : 'min-h-[42px] flex-1 rounded-xl border border-rose-400/50 bg-gradient-to-b from-[#4a1826] to-[#2c0e17] px-4 py-2 text-xs font-bold text-rose-100 transition hover:brightness-110'
                }
              >
                {isTheatreWatch
                  ? `Save Theatre Watch (${watchedRating}★)`
                  : isAlreadyWatched
                  ? `Save to Watched Vault (${watchedRating}★)`
                  : isSnooze
                  ? 'Snooze 45 Days'
                  : 'Drop & Teach CineMate'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
