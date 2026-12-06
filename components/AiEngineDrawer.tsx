'use client';

import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Cpu, Sparkles, ShieldCheck, BellRing, Database, ExternalLink, Eye } from 'lucide-react';

interface AiEngineDrawerProps {
  open: boolean;
  onClose: () => void;
  activeQueueCount: number;
  watchedVaultCount: number;
  cinebellCount: number;
  cooldownCount: number;
  isUnlocked: boolean;
  isOwnerDevice: boolean;
  manualPreview: boolean;
  onToggleManualPreview: () => void;
}

export default function AiEngineDrawer({
  open,
  onClose,
  activeQueueCount,
  watchedVaultCount,
  cinebellCount,
  cooldownCount,
  isUnlocked,
  isOwnerDevice,
  manualPreview,
  onToggleManualPreview
}: AiEngineDrawerProps) {
  const previewActive = !isUnlocked && (!isOwnerDevice || manualPreview);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ y: 24, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 18, opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-gold/35 bg-gradient-to-b from-[#111524] via-[#0B0D14] to-[#080A10] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.9)] sm:rounded-3xl sm:p-6"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent" />

            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-[#0d261e]/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#a7e3cb]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Live AI Telemetry
                </div>
                <h3 className="mt-2 font-display text-xl font-bold tracking-tight text-white">
                  CineMate AI Engine
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Real-time production state, zero-hallucination India grounding &amp; serverless ops.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close AI Engine"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-zinc-300 transition hover:border-gold/50 hover:text-gold"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Telemetry Metrics Grid */}
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">Active Queue</p>
                <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">{activeQueueCount}</p>
                <p className="text-[10px] text-zinc-500">Taste-ranked titles</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">Watched Vault</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#a7e3cb] tabular-nums">{watchedVaultCount}</p>
                <p className="text-[10px] text-zinc-500">1–5★ training signals</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">Cinebell Radar</p>
                <p className="mt-1 font-display text-2xl font-bold text-gold tabular-nums">{cinebellCount}</p>
                <p className="text-[10px] text-zinc-500">Live, Premiere &amp; Next</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">45d Cooldown</p>
                <p className="mt-1 font-display text-2xl font-bold text-zinc-100 tabular-nums">{cooldownCount}</p>
                <p className="text-[10px] text-zinc-500">Auto-resurface ledger</p>
              </div>
              <div className="rounded-2xl border border-emerald-400/25 bg-[#0d261e]/45 p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#a7e3cb]">TMDB India (IN)</p>
                <p className="mt-1 font-display text-2xl font-bold text-emerald-300 tabular-nums">100%</p>
                <p className="text-[10px] text-emerald-200/70">Verify-before-render</p>
              </div>
              <div className="rounded-2xl border border-gold/30 bg-gold/[0.06] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold/90">Operating Cost</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#f7e7b8] tabular-nums">₹0 / mo</p>
                <p className="text-[10px] text-gold/70">Vercel + Upstash Redis</p>
              </div>
            </div>

            {/* 4-Step AI Pipeline Trace */}
            <div className="mt-5 rounded-2xl border border-white/10 bg-[#090B12]/90 p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold/85">
                4-Step AI Curation &amp; Grounding Pipeline
              </p>
              <div className="mt-3 space-y-2.5">
                {[
                  {
                    icon: Sparkles,
                    step: '01',
                    title: 'Taste DNA Weighting',
                    desc: 'Scores 1–5★ Watched Vault ratings, moods, Hindi-dub rules & dealbreakers.',
                    accent: 'text-gold border-gold/35 bg-gold/10'
                  },
                  {
                    icon: Cpu,
                    step: '02',
                    title: 'Gemini AI Curator',
                    desc: 'Synthesizes tailored picks, chat queries, and shared Instagram Reels.',
                    accent: 'text-zinc-200 border-white/15 bg-white/[0.05]'
                  },
                  {
                    icon: ShieldCheck,
                    step: '03',
                    title: 'Live TMDB India Verifier (region=IN)',
                    desc: 'Eliminates OTT hallucinations, heals release dates & preserves 2:3 posters.',
                    accent: 'text-[#a7e3cb] border-emerald-400/35 bg-[#0d261e]/85'
                  },
                  {
                    icon: BellRing,
                    step: '04',
                    title: 'Automated Lifecycle & 5 Push Triggers',
                    desc: 'Tracks Theatrical → India OTT transitions, 45d cooldowns & VAPID alerts.',
                    accent: 'text-gold border-gold/35 bg-gold/10'
                  }
                ].map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.step} className="flex items-start gap-3">
                      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${row.accent}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-zinc-500">{row.step}</span>
                          <p className="text-xs font-bold text-white">{row.title}</p>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">{row.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Preview Toggle (Cleanly labeled "Preview" only) */}
            {!isUnlocked && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Eye className="h-4 w-4 shrink-0 text-gold" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">Preview</p>
                    <p className="text-[11px] text-zinc-400">
                      {previewActive
                        ? 'Interactive read-only showcase active (₹0 API quota, zero writes).'
                        : 'Personal device recognized — interactive preview hidden.'}
                    </p>
                  </div>
                </div>
                {isOwnerDevice ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={manualPreview}
                    onClick={onToggleManualPreview}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition ${
                      manualPreview
                        ? 'border-gold/60 bg-gold/25'
                        : 'border-white/15 bg-white/10'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full transition ${
                        manualPreview ? 'translate-x-6 bg-gold' : 'translate-x-1 bg-zinc-400'
                      }`}
                    />
                  </button>
                ) : (
                  <span className="shrink-0 rounded-full border border-emerald-400/35 bg-[#0d261e]/90 px-2.5 py-0.5 text-[10px] font-bold text-[#a7e3cb]">
                    Active
                  </span>
                )}
              </div>
            )}

            {/* Footer Link to GitHub Case Study */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Database className="h-3.5 w-3.5 text-gold/80" />
                <span>Built 0 → 1 by Shubham Yawalkar</span>
              </div>
              <a
                href="https://github.com/ShubhamY2712/cinemate"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3.5 py-2 text-xs font-bold text-[#ebd594] transition hover:border-gold/70 hover:bg-gold/20"
              >
                AI PM Case Study <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
