'use client';

import React, { useEffect, useState } from 'react';
import { FALLBACK_POSTER } from '@/lib/seed';

export function LuxuryPosterPlate({
  title,
  year,
  subtitle,
  compact = false,
  className = ''
}: {
  title: string;
  year?: string;
  subtitle?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#16130c] via-[#0b0a08] to-[#060504] select-none ${
        compact ? 'p-1.5' : 'p-3.5'
      } ${className}`}
    >
      {/* Radial champagne-gold ambient spotlight */}
      <div
        aria-hidden="true"
        className="luxury-backdrop-aura pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 62% at 50% 42%, rgba(212,175,55,0.16), rgba(184,134,40,0.04) 55%, transparent 80%)'
        }}
      />

      {/* Animated diagonal champagne-gold specular sheen */}
      <div
        aria-hidden="true"
        className="luxury-slipcase-sweep pointer-events-none absolute -inset-y-8 -left-1/2 w-[55%] rotate-[22deg]"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(247,232,188,0.09) 48%, rgba(212,175,55,0.14) 52%, transparent 100%)'
        }}
      />

      {/* Art-Deco outer & inner hairline champagne-gold frame */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-[inherit] border border-[#D4AF37]/38 ${
          compact ? 'inset-1' : 'inset-2'
        }`}
      />
      {!compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 rounded-lg border border-[#D4AF37]/14"
        />
      )}

      {/* Corner filigree ticks */}
      {!compact && (
        <>
          <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 h-2.5 w-2.5 border-l border-t border-[#F4D584]/70" />
          <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-2.5 w-2.5 border-r border-t border-[#F4D584]/70" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b border-l border-[#F4D584]/70" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 border-b border-r border-[#F4D584]/70" />
        </>
      )}

      {/* Bespoke 24k gold cinema crest */}
      <svg
        viewBox="0 0 36 36"
        className={`relative z-10 shrink-0 ${compact ? 'mb-1 h-4 w-4' : 'mb-2.5 h-7 w-7'}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="cmCrestGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FAF0D0" />
            <stop offset="50%" stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#9A7220" />
          </linearGradient>
        </defs>
        <circle cx="18" cy="18" r="15" fill="none" stroke="url(#cmCrestGold)" strokeWidth="1.15" strokeOpacity="0.8" />
        <circle cx="18" cy="18" r="11.2" fill="none" stroke="url(#cmCrestGold)" strokeWidth="0.6" strokeDasharray="2 2.2" strokeOpacity="0.55" />
        <path d="M18 8.5 L19.8 16.2 L27.5 18 L19.8 19.8 L18 27.5 L16.2 19.8 L8.5 18 L16.2 16.2 Z" fill="url(#cmCrestGold)" />
      </svg>

      {/* Editorial serif title & year */}
      <p
        className={`relative z-10 text-center font-display font-bold leading-tight tracking-tight text-[#FAF0D0] ${
          compact ? 'line-clamp-3 text-[9px] px-0.5' : 'line-clamp-3 text-sm sm:text-[15px] px-1.5'
        }`}
      >
        {title || 'CineMate'}
      </p>

      {year && (
        <span
          className={`relative z-10 font-medium tabular-nums tracking-[0.18em] text-[#D4AF37]/85 ${
            compact ? 'mt-0.5 text-[7.5px]' : 'mt-1.5 text-[10px]'
          }`}
        >
          {year}
        </span>
      )}

      {!compact && (
        <span className="relative z-10 mt-2.5 border-t border-[#D4AF37]/25 pt-1.5 text-[8px] font-semibold uppercase tracking-[0.26em] text-[#B9A472]/75">
          {subtitle || 'Curated Edition'}
        </span>
      )}
    </div>
  );
}

export function LuxuryBackdropPlate({
  title,
  className = ''
}: {
  title?: string;
  className?: string;
}) {
  return (
    <div
      aria-label={title ? `${title} collector backdrop` : 'CineMate collector backdrop'}
      className={`relative h-full w-full overflow-hidden bg-gradient-to-br from-[#17130b] via-[#0c0a07] to-[#060504] ${className}`}
    >
      {/* Breathing champagne-gold curtain spotlight */}
      <div
        aria-hidden="true"
        className="luxury-backdrop-aura pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 85% at 52% 28%, rgba(212,175,55,0.22), rgba(168,125,38,0.06) 52%, transparent 78%)'
        }}
      />
      {/* Subtle diagonal champagne shimmer */}
      <div
        aria-hidden="true"
        className="luxury-slipcase-sweep pointer-events-none absolute -inset-y-10 -left-1/2 w-[45%] rotate-[18deg]"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(247,232,188,0.07) 50%, transparent 100%)'
        }}
      />
      {/* Subtle geometric Art-Deco hairline horizon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-6 h-px bg-gradient-to-r from-transparent via-[#D4AF37]/30 to-transparent"
      />
    </div>
  );
}

export function SmartPosterImg({
  src,
  title,
  year,
  subtitle,
  compact = false,
  className = '',
  loading,
  onLoad
}: {
  src?: string;
  title: string;
  year?: string;
  subtitle?: string;
  compact?: boolean;
  className?: string;
  loading?: 'lazy' | 'eager';
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const hasValidSrc = Boolean(src && src.trim() && src !== FALLBACK_POSTER && !failed);

  if (!hasValidSrc) {
    return <LuxuryPosterPlate title={title} year={year} subtitle={subtitle} compact={compact} />;
  }

  return (
    <img
      referrerPolicy="no-referrer"
      src={src}
      alt={title}
      loading={loading}
      onLoad={onLoad}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
