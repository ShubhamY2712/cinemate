'use client';

import React, { useId } from 'react';

export function GoatCrestIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const bodyGradId = `goat-gold-${uid}`;
  const bandGradId = `goat-band-${uid}`;
  const gemGradId = `goat-gem-${uid}`;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bodyGradId} x1="3" y1="4" x2="21" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF7DC" />
          <stop offset="38%" stopColor="#F0C869" />
          <stop offset="72%" stopColor="#D4A238" />
          <stop offset="100%" stopColor="#8F6314" />
        </linearGradient>
        <linearGradient id={bandGradId} x1="4" y1="17" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C8962E" />
          <stop offset="48%" stopColor="#FFF0BD" />
          <stop offset="100%" stopColor="#8E6214" />
        </linearGradient>
        <linearGradient id={gemGradId} x1="12" y1="8.5" x2="12" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#FFF3C8" />
          <stop offset="100%" stopColor="#DFB047" />
        </linearGradient>
      </defs>

      {/* Sculpted 3-peak imperial crown body */}
      <path
        d="M3.2 16.4L2.2 8.2C2.1 7.45 2.95 7.05 3.52 7.52L7.55 10.85L11.35 4.45C11.65 3.95 12.35 3.95 12.65 4.45L16.45 10.85L20.48 7.52C21.05 7.05 21.9 7.45 21.8 8.2L20.8 16.4C20.72 17.02 20.2 17.5 19.57 17.5H4.43C3.8 17.5 3.28 17.02 3.2 16.4Z"
        fill={`url(#${bodyGradId})`}
        stroke="#FFF5D4"
        strokeOpacity="0.42"
        strokeWidth="0.65"
        strokeLinejoin="round"
      />

      {/* Micro crown-tip pearls */}
      <circle cx="12" cy="3.6" r="1.15" fill="#FFF7DC" />
      <circle cx="2.7" cy="6.85" r="0.9" fill="#F6D782" />
      <circle cx="21.3" cy="6.85" r="0.9" fill="#F6D782" />

      {/* Center diamond facet */}
      <path
        d="M12 8.9L13.75 11.45L12 14L10.25 11.45L12 8.9Z"
        fill={`url(#${gemGradId})`}
        stroke="#8B5F12"
        strokeOpacity="0.45"
        strokeWidth="0.45"
      />

      {/* Embossed gold base band */}
      <rect
        x="4.1"
        y="18.35"
        width="15.8"
        height="2.15"
        rx="1.05"
        fill={`url(#${bandGradId})`}
        stroke="#FFF6D8"
        strokeOpacity="0.35"
        strokeWidth="0.45"
      />
    </svg>
  );
}
