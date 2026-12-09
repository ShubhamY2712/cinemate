# Changelog

All notable changes to **CineMate** are documented in this file following [Semantic Versioning](https://semver.org/) and [Keep a Changelog](https://keepachangelog.com/).

## [3.6.2] - 2026-12-09
### Added
- **Studio-Grade Luxury Cinema Brand Assets:** Generated and wired 5 bespoke obsidian-and-champagne-gold assets across the PWA and share surfaces: `public/og-image.png` (`1200×630` OpenGraph & Twitter link-preview banner in `app/layout.tsx`), `public/icon-maskable-512.png` (`512×512` Android adaptive maskable icon in `public/manifest.json`), `public/wrapped-frame.jpg` (`1080×1920` editorial frame for `lib/shareCard.ts`), `public/emblem-cinelounge.png` (empty-state vintage projector emblem), and `public/emblem-dna.png` (Taste DNA crest in `DetailDrawer` Slide 0 & Wrapped).
- **Read-Only Health & Deep Probe Endpoint (`GET /api/health`):** Added `app/api/health/route.ts` with safe aggregate watchlist/queue/notification metrics and an optional 10-minute Redis-cached `?deep=1` probe that verifies live Upstash Redis, TMDB, Chat Gemini (`gemini-4-hydrogen`), and Google Search grounding without exposing user data or requiring the PIN.
- **3-Tier Live Ratings Backfill & Gemini Search Fallback:** Added `reviewSource` tracking (`lib/types.ts`), a one-time `tmdbRatingsBackfillV1` migration in `app/api/state/route.ts` (48/48 active Cinephile titles enriched with TMDB ratings & cast), and a live Gemini Google Search rating fallback in `app/api/pick/route.ts` for brand-new or unlisted titles.

### Changed
- **Decide in 15 Seconds — Honest 4-Box Taste DNA Engine:** Replaced the legacy hardcoded `India Grounded` (`+21%`) + `Guardrails` (`+7–11%`) breakdown and artificial `84%` floor with an honest, transparent 4-box rubric in `lib/guestShowcase.ts` synced into `app/api/pick/route.ts`: **Vault & GOAT DNA** (`0–35%`, honoring `3.5×` GOAT Crown weight across all `4★+` Watched Vault titles), **Context Fit** (`0–30%`, strictly matching selected Time/Setting/Genre/Mood), **Craft & Rating** (`0–20%`, scaled from real TMDB/Search scores), and **Favourites & Cast** (`0–15%`, 4 honest states including `4★+` Vault cast overlap).
- **Reliable Fast-Concierge Hybrid Pick:** Increased `/api/pick` `maxDuration` to `45s` with a `22s` Gemini concierge timeout and `aiDebug` telemetry so live AI editorial rationale completes cleanly alongside the deterministic 4-box breakdown.
- **Paused Queue & Picker Filter Polish:** Included `Paused` (`Half-Watched`) titles in **Decide in 15 Seconds** alongside `Unwatched`, added genre/mood alias normalization (`normalizeGenresForDisplay`/`normalizeMoodsForDisplay`), strengthened enabled vs. disabled (`opacity-30`) chip contrast in `PickForMeModal`, and auto-populated TMDB genres & inferred moods for plain-text Chat adds.

## [3.6.1] - 2026-12-08
### Added
- **Bespoke Luxury GOAT Crest (`GoatCrestIcon`):** Custom sculpted 3-peak metallic champagne-gold crown hallmark SVG with embossed base band and center diamond facet across Gallery poster pills, `DetailDrawer`, `WatchedRatingModal`, `Crown Jewel`, and `WrappedModal`.
- **Quiet-Luxury Metallic Sheen:** Subtle diagonal brushed-gold light sweep on Gallery `GOAT` rating pills (`.goat-pill-sheen`) and the `Crown Jewel` showcase pill (`.crown-jewel-sheen`), respecting `prefers-reduced-motion`.
- **Pure White Monochrome Push Badge:** Added `/badge-monochrome.png` (`96×96` transparent white `CM` monogram silhouette) for clean Android status-bar notification icons.

### Changed
- **Real-Time High-Urgency Web Push Overhaul:** Added `{ urgency: 'high', TTL: 86400 }` in `lib/pushNotify.ts` so FCM wakes Android devices immediately instead of queuing notifications until app launch, alongside crisp 1-line collapsed headlines, 2-line previews, 16:9 TMDB backdrops, and tailored haptic vibration cadences across all 7 notification types.
- **Gallery GOAT Rating Pill & Clean Status Filter:** Merged the floating GOAT badge into a unified top-right `5.0 GOAT` pill with `GoatCrestIcon`, removed the GOAT chip from the OTT platform bar, and added a clean-typography `GOAT Only` option in the Status dropdown.
- **South-Language Hindi-Dub-Only OTT Pills:** Added `getDisplayOtt()` in `lib/formatChat.ts` and updated `lib/curator.js` so South Indian titles (`Telugu`, `Tamil`, `Malayalam`, `Kannada`) with confirmed Hindi dubs display strictly the Hindi-dubbed OTT platform(s) instead of mixing original-language-only platforms.

### Fixed
- **Exact Multi-Part Average Ratings Everywhere:** Removed the `70/30` blend in `getEffectiveRating()` so Watched Vault cards, History & Taste DNA, and `DetailDrawer` Overview (Slide 0) all compute and display the pure arithmetic average of rated watched parts.

## [3.6.0] - 2026-12-08
### Added
- **GOAT Crown Tier (5★+ Masterpiece Seal):** Unlocked automatically when rating a title or individual season/part `5.0★` in `WatchedRatingModal` and `DetailDrawer`, keeping the `1–5★` average rating mathematically clean while letting you crown generational masterpieces.
- **Tier-0 Crown Jewel & 3.5× Taste DNA Weighting:** Crowned GOAT titles automatically lead Crown Jewel selection and receive a `3.5×` genre & star-cast weight in `lib/tasteDna.ts`.
- **Cinepicks North-Star Benchmarks:** Crowned GOAT titles (including individual crowned seasons/parts) are injected into `buildProfilePrompt` as top-priority craft benchmarks for weekly Cinepicks and Chat recommendations.
- **Watched Vault GOAT Filter & Quiet-Luxury Seals:** Added a one-tap champagne-gold `GOAT` filter pill in Watched Vault plus subtle `<Crown /> GOAT` badges on poster tiles, `DetailDrawer`, and `WrappedModal`.

## [3.5.0] - 2026-12-08
### Added
- **Most Watched Stars (Actors & Actresses):** Weighted Top 3 (expandable to Top 5) Actors & Actresses with official TMDB headshots in **History & Taste DNA** and **CineMate Wrapped**, backed by one-time + automatic TMDB credits enrichment and wired into weekly **Cinepicks** as a positive Star Affinity signal.
- **Watched in Theatre:** Dedicated `Watched in Theatre` option inside Drop modals (Cinepicks, Cinelounge, and Cinephile) with 1–5★ rating, moving titles straight into the Watched Vault with zero drop penalty and a positive high-conviction cinema taste signal.
- **Inline Trailer Preview Drawer:** Expandable 16:9 YouTube trailer player directly inside `DetailDrawer` with `Hide Trailer` toggle and YouTube fallback.
- **Cinelounge Animated Emerald Timepiece Crest:** Custom animated emerald timepiece SVG + pulsing status dot matching Cineradar's signature header treatment.
- **Chat Cinephile/Cinelounge Picker & Instant Undo:** Cinepicks-style destination picker (`+ Add to Cinephile` / `Cinelounge`) and Option A instant undo on Chat recommendation cards.

### Changed
- **History & Taste DNA:** Fixed Completed title count parity (`Movies + Series`), normalized per-title Signature Genre weighting with primary-genre boost, added episode-aware series watch-hour estimation, upgraded Crown Jewel to automatic composite prestige scoring, and removed the redundant `Private Archive • Taste DNA` eyebrow.
- **CineMate Wrapped 2.0:** Upgraded to a 5-slide editorial cinema experience with dynamic year, live vault-fingerprint persona invalidation, animated Signature Genre share bars, a new Most Watched Stars slide, and responsive mobile scrolling.
- **Taste Profile & UI/UX Accessibility:** Added styled gold scrollbar + subtle bottom scroll fade in `TasteProfileModal`, lifted muted metadata contrast, bumped modal chip tap targets (`min-h-[40px]`), and enabled `<MotionConfig reducedMotion="user">` + CSS `prefers-reduced-motion` support.

### Fixed
- Isolated multi-part Chat card Watched vs. Watchlist state so marking parts watched and queueing upcoming parts never overwrite each other.
- Backfilled missing `watchedAt` metadata and `castProfiles` across the Watched Vault.

## [3.4.0] - 2026-12-07
### Added
- **Velvet Burgundy Cineradar:** Dedicated Date TBA tracking shelf for announced sequels and returning seasons with strict parent-anchored Gemini Search verification, `OTT TBA` / lineage pills, and Gallery/List views.
- **Deep Emerald Cinelounge:** Collapsible parking shelf with vertically centered headers, matching count pills, and smooth spring transitions.
- **Auto-Enriched Part Synopses:** Automatic 3–5 sentence spoiler-free part/season synopsis enrichment with Redis caching in `partDetails`.
- **Automated Lifecycle Windows:** 45-day Auto-Cinephile promotion, 30-day Premiere Calendar, and unified swipeable auto-queue merges for returning franchise parts (*Panchayat*, *Scam*).

### Changed
- Increased `/api/discover` `maxDuration` to `300s` on Vercel Fluid Compute with explicit abort budgets and sequel OTT echo guards.

### Fixed
- Persisted one-time migration flags in `saveState` so auto-queued franchise parts stay intact across reloads.

## [3.3.0] - 2026-12-07
### Added
- **Swipeable Chat Cards:** Multi-part Chat recommendations with isolated per-part Watched and Rating state.
- **Dynamic AI Follow-Ups & Universe Sequencing:** Contextual follow-up chips in Chat and structured How-to-Watch sequencing in Universe Order.
- **Collector's Slipcase Fallbacks:** Animated Obsidian-Gold slipcase & spotlight backdrop fallbacks when posters are unavailable.
- **`Book Adaptation` Core Genre:** Added to Taste Profile with duplicate genre/mood sanitization.

### Changed
- Upgraded Spotlight to Taste DNA + daily rotation with stacked luxury toasts and richer Android Web Push alerts.

## [3.2.0] - 2026-12-07
### Added
- **Vertex AI Hybrid Engine:** Global Vertex AI authentication with Gemini 4 Hydrogen / Neon / Carbon routing and live Google Search grounding.
- **Multi-Modal 10-File Reel Extractor:** Batch extraction from Instagram Reels, videos, and up to 10 screenshots.
- **Vibe Search & DNA Match %:** Semantic vibe discovery with real-time Taste DNA compatibility badges.
- **Editorial AI Companion Tools:** Previously On Recaps, Connected Universe Graph, **Radio CineMate** (TTS audio), **Nano Banana 2** AI Editorial Wrapped Poster, and Voice-Note & Couch Concierge.
- **Weekly Schedule:** Automated Friday 9:00 PM IST Cinepicks & New Chapters cadence.

## [3.1.0] - 2026-12-06
### Added
- **Swipeable Multi-Part DetailDrawer:** Multi-season web series and movie franchise drawers with per-season/per-part ratings and TMDB collection auto-lookup.
- **Explainable AI Pick-for-Me:** Concierge recommendations explaining exact Taste DNA match reasons.
- **Smart OTT Deep-Linking & Owner Device Recognition:** Direct native app deep links (including Prime Video Android intent) and zero-flicker owner device hydration.
- **Library Standardization:** Unified Genres & Moods across the library with Watched Vault Taste Profile auto-learning.

## [3.0.0] - 2026-12-06
### Added
- **Next.js 14 Quiet-Luxury Rewrite:** Complete architectural migration to Next.js 14 App Router, React, TypeScript, Tailwind CSS, Framer Motion, and Lucide icons.
- **Private Cinema Club Brand System:** Bespoke British Racing Emerald & Champagne Gold UI across **Cinephile**, **Cinepicks**, **Cinelounge**, and **Cinebell**.
- **3-Tier Cinebell Release Radar:** Automated lifecycle across *Streaming Now* (7-day window), *Premiere Calendar* (`DAYS · HRS · MIN` chronograph), and *Next Chapters*, backed by **5 VAPID Web Push triggers**.
- **45-Day Cooldown & Bonus Resurfacer:** Velvet Obsidian Drop Reason modal teaching AI taste memory and auto-resurfacing snoozed titles once live on India OTT.
- **Android Web Share Target & Share Card PNG Export:** Native OS share integration and 1-tap luxury PNG share cards.

## [2.0.0] - 2026-12-05
### Added
- **Installable Progressive Web App (PWA):** Added `manifest.json`, mobile bottom navigation bar, Trailer Lightbox, Detail Drawer, TMDB live India catalog discovery, and batch photo extraction.

## [1.3.0] - 2026-12-05
### Added
- **Watched Vault & Half-Star Ratings:** 1–5★ half-star ratings in Chat and Watched modal, dynamic Chat-to-Vault auto-sync, TMDB TV auto-detection, and unified Movie/Series Vault cards.

## [1.2.0] - 2026-12-04
### Added
- **Live TMDB India Verification:** Real-time `region=IN` watch-provider grounding across chat and discovery.
- **Conditional Curator Sub-Agents:** Binge & Pacing Advisor for web series and Watch-Order Mapper for multi-part franchises, plus Dark Cinema luxury Chat formatting and TMDB poster healing.

## [1.1.0] - 2026-12-04
### Added
- **Persistent Chat & Profile Memory:** Upstash Redis chat history persistence, automatic Profile Memory learning, Gemini 4 Hydrogen upgrade with resilient retries, Watch Trailer, Find Similar, Backup Export, `EDIT_PIN` security, and Park for Later.

## [1.0.0] - 2026-12-04
### Added
- **Initial Launch:** Core CineMate web application backed by Vercel serverless functions and Upstash Redis (`api/state`, `api/discover`, `api/chat`) for personalized India OTT curation.
