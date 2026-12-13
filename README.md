<div align="center">

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/readme-hero.svg" alt="CineMate — AI-Native Personal OTT Curator & Release Intelligence Platform for India" width="100%" />
</a>

<br />

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/readme-action-bar.svg" alt="Launch Live CineMate PWA • AI Product Manager (0 to 1) • Next.js 14 & Upstash Redis • Gemini AI & TMDB India" width="100%" />
</a>

<br />

[![Release](https://img.shields.io/badge/release-v3.6.4-D4AF37?style=for-the-badge&labelColor=0A0C13)](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.6.4)
[![Changelog](https://img.shields.io/badge/changelog-v1.0.0%20%E2%86%92%20v3.6.4-10B981?style=for-the-badge&labelColor=0A0C13)](./CHANGELOG.md)
[![Live PWA](https://img.shields.io/badge/live-cinemate--shubham.vercel.app-E6B84F?style=for-the-badge&labelColor=0A0C13)](https://cinemate-shubham.vercel.app/)

</div>

<br />

## Live Product Preview

<div align="center">

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/preview-cinephile-desktop.png" alt="CineMate Desktop — Cinephile Watchlist & Pick for Me" width="100%" />
</a>
<p><sub><b>Cinephile Dashboard (Desktop)</b> — Weighted Taste DNA queue, Tonight's Feature hero, India OTT provider filters, collapsible Emerald Cinelounge & Velvet Cineradar, and one-tap <b>Pick for Me</b>.</sub></p>

<br />

<table>
  <tr>
    <td width="68%" align="center" valign="top">
      <a href="https://cinemate-shubham.vercel.app/">
        <img src="public/preview-cinebell-desktop.png" alt="CineMate Desktop — Cinebell 3-Tier Release Radar" width="100%" />
      </a>
      <br />
      <sub><b>Cinebell Release Radar (Desktop)</b> — Unified single-column 7-day Streaming Now feed, gilded Premiere Chronograph, and Next Chapters.</sub>
    </td>
    <td width="32%" align="center" valign="top">
      <a href="https://cinemate-shubham.vercel.app/">
        <img src="public/preview-mobile.png" alt="CineMate Mobile PWA — Installable Personal OTT Concierge" width="100%" />
      </a>
      <br />
      <sub><b>Installable Mobile PWA</b> — Native bottom navigation, Android Share Target, Inline Trailer Drawer, and VAPID Web Push alerts.</sub>
    </td>
  </tr>
</table>

</div>

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Product Vision & Problem Statement

Indian OTT viewers face acute **choice paralysis** and **catalog fragmentation** across Netflix, Prime Video, JioHotstar, SonyLIV, ZEE5, Apple TV+, Amazon MX Player, and Airtel Xstream. Existing watchlists are passive static lists, while generic LLM recommendations routinely hallucinate India streaming availability, ignore personal taste nuance (such as Hindi-dub availability, favourite actors, or genre dealbreakers), and fail to track when theatrical releases or returning seasons actually land on Indian platforms.

**CineMate (`v3.6.4`)** is an end-to-end AI-native Progressive Web App (PWA) scoped, designed, and shipped from **0 → 1** to turn fragmented streaming discovery into an automated, taste-aware private cinema concierge—powered by **Vertex AI Gemini 4 + Google Search Grounding**, **Live TMDB India verification**, and **Vercel Fluid Compute**.

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Core Product Capabilities

<div align="center">
  <img src="public/readme-features.svg" alt="CineMate Core Product Features — Taste DNA, Live TMDB India Grounding, 45-Day Cooldown Loop, Cinebell 3-Tier Feed, Theatrical to OTT Tracking, Rich Push & Share PWA" width="100%" />
</div>

- **Weighted Taste DNA & Star Cast Affinity (`v3.5.0`):** Dynamically computes normalized Signature Genres, episode-aware watch hours, composite Crown Jewel prestige, and **Most Watched Actors & Actresses (Top 3 / Top 5)** with TMDB headshots—feeding favourite star affinity directly into weekly **Cinepicks**.
- **Velvet Burgundy Cineradar & Emerald Cinelounge (`v3.4.0`–`v3.5.0`):** Tracks announced `Date TBA` sequels & returning seasons with parent-anchored Gemini Search verification (`OTT TBA` & lineage pills), paired with a collapsible animated Emerald Cinelounge shelf.
- **Swipeable Multi-Part Franchise Drawers & Inline Trailer Preview (`v3.1.0`–`v3.5.0`):** Unified multi-season and movie-franchise drawers with per-part ratings, Redis-cached 3–5 sentence synopses, Universe Watch-Order sequencing, Previously On recaps, and an expandable **16:9 Inline Trailer Preview Drawer**.
- **Watched in Theatre & 5-Slide CineMate Wrapped 2.0 (`v3.5.0`):** Log cinema hall watches directly from Drop modals with zero negative penalty (feeding high-conviction taste signals to AI), and explore a 5-slide editorial Wrapped experience with animated genre share bars, Top Stars, and **Nano Banana 2** AI Editorial Posters.
- **Multi-Modal Concierge Chat (`v3.2.0`–`v3.5.0`):** Supports 10-file Instagram Reel/screenshot extraction, Vibe Search, Cinephile/Cinelounge bookmark picker with instant undo, isolated multi-part Watched vs. Watchlist tracking, and **Radio CineMate** TTS audio.

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Key AI Product Decisions & Trade-Offs

| Product Challenge | Decision Shipped | Trade-Off & Measurable Outcome |
| :--- | :--- | :--- |
| **LLM Regional Hallucinations** | **Verify-Before-Render Pipeline:** Every Gemini recommendation is cross-checked against live TMDB India watch-provider APIs (`region=IN`) and Google Search Grounding before entering the UI. | Trades ~350ms extra latency per batch for **100% verified Indian OTT availability**, eliminating broken watch links and sequel OTT echoes. |
| **False Negative Drops (Theatre Watches)** | **Theatre Watch Positive Signal (`v3.5.0`):** Dedicated *Watched in Theatre* flow inside Drop modals moves titles into Watched Vault (`watchedVia: 'theatre'`) instead of `dismissed[]`. | Preserves clean negative-drop training data while capturing high-conviction theatrical taste for AI recommendations. |
| **Repetitive Skipped Suggestions** | **45-Day Cooldown & Bonus Resurfacer:** Titles marked *Recommend Later* or *Not Available on India OTT* enter a 45-day cooldown and auto-resurface (max +2 bonus picks/run) once India streaming rights go live. | Keeps weekly Cinepicks uncluttered while preventing high-intent titles from being permanently lost. |
| **Passive Watchlist & Sequel Decay** | **3-Tier Cinebell + Cineradar Lifecycle:** Automated state machine moves titles from *Cineradar* (`Date TBA`) → *Next Chapters* → *Premiere Calendar* (`DAYS · HRS · MIN` chronograph) → *Streaming Now* (7-day window) with **5 VAPID Web Push triggers**. | Converts a static watchlist into a proactive retention loop with zero manual release polling. |
| **Deep AI Synthesis Reliability** | **Hybrid Vertex AI Routing + Fluid Compute (`300s`):** Routes fast Chat/recaps to `gemini-4-hydrogen` and deep Friday Cinepicks curation to `gemini-4-neon` (`MEDIUM` thinking) with explicit abort budgets. | Eliminates serverless timeouts during multi-step grounded discovery while keeping response latency crisp. |

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## System & AI Architecture

```mermaid
flowchart TD
    U["User PWA & Android Share Target"] -->|"Reels, Chat, 1-5★ Ratings & Theatre Watches"| API["Next.js 14 App Router API (Vercel Fluid Compute)"]

    subgraph AI["Hybrid Vertex AI & Grounding Pipeline"]
        direction LR
        API -->|"Taste DNA, Top Stars & Dealbreakers"| LLM["Vertex AI Gemini 4 (Hydrogen / Neon / Carbon + Search)"]
        LLM -->|"Candidate Titles & TBA Checks"| TMDB["Live TMDB India Verifier (region=IN + Credits + Videos)"]
    end

    TMDB -->|"Verified OTT, Cast Profiles & Trailers"| DB[("Upstash Serverless Redis (Vault, 45d Cooldown & Cache)")]

    subgraph EXP["Product Surfaces & Automated Retention"]
        direction LR
        DB -->|"Weighted Queue & Star Affinity"| CP["Cinephile, Cinelounge & Pick for Me"]
        DB -->|"Date TBA / Chronograph / 7d Live"| CB["Cineradar & Cinebell 3-Tier Feed"]
        DB -->|"Normalized DNA & Top Stars"| WR["History & DNA + Wrapped 2.0"]
        CB -->|"5 Automated Triggers"| PUSH["VAPID Rich Web Push"]
    end

    PUSH -.->|"Poster-Backed Alerts"| U
```

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Quiet-Luxury Design System

<div align="center">
  <img src="public/readme-design-system.svg" alt="CineMate Private Cinema Club Design System — Velvet Obsidian, Champagne Gold, British Racing Emerald, Smoked Platinum" width="100%" />
</div>

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Tech Stack & Product Ownership

| Layer | Technology | PM Ownership & Rationale |
| :--- | :--- | :--- |
| **Frontend & PWA** | Next.js 14 (App Router), React, TypeScript, Tailwind CSS, Framer Motion, Service Worker | Installable mobile-first PWA with Web Share Target, reduced-motion accessibility, and zero app-store distribution friction. |
| **AI & Grounding** | Vertex AI Gemini 4 (`hydrogen` / `neon` / `carbon`) + Google Search Grounding + TMDB India API | Combines deep taste & star-affinity synthesis with deterministic regional availability, credits, and trailer verification. |
| **State & Caching** | Upstash Serverless Redis | Sub-50ms reads for Cinephile queue, Watched Vault ratings & cast profiles, 45-day cooldown ledger, synopsis cache, and Cinebell/Cineradar state. |
| **Engagement** | Web Push (VAPID) + Automated Friday 9 PM IST Cron | Delivers 5 rich poster-backed push triggers (New OTT Drop, Premiere Day, Returning Season, Cooldown Resurface, Theatrical → OTT). |
| **Deployment** | Vercel Fluid Compute (`maxDuration: 300s`) | Continuous GitHub-to-production deployment with full observability and zero idle server overhead. |

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Release History

CineMate follows Semantic Versioning from Day 1 (`v1.0.0`) through the current production release (**[`v3.6.4`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.6.4)**):

- **[`v3.6.4`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.6.4)** — Nano Banana 3 remastered & unified `CM` logo suite, Chat-saved Watched cast persistence (`vaultCastBackfillV2`), 144-title genre audit cleanup (`genreAuditCleanupV1`), synced Watched Vault KPI & per-season Wrapped hours accuracy
- **[`v3.6.3`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.6.3)** — Bespoke `GoatCrestIcon` & Crown Jewel sheen, unified `5.0 GOAT` gallery pill, exact multi-part avg ratings, South Hindi-dub-only OTT pills & real-time high-urgency Web Push overhaul
- **[`v3.6.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.6.0)** — GOAT Crown Tier (5★+ unlocked at 5.0★ for titles & individual seasons/parts), Tier-0 Crown Jewel & 3.5× Taste DNA boost, Cinepicks North-Star Benchmarks & Watched Vault GOAT filter
- **[`v3.5.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.5.0)** — Star Cast DNA (Top Actors & Actresses + Cinepicks Affinity), Watched in Theatre, Inline 16:9 Trailer Preview Drawer, Wrapped 2.0, Cinelounge Animated Crest & Accessibility Polish
- **[`v3.4.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.4.0)** — Velvet Burgundy Cineradar (Date TBA), Deep Emerald Cinelounge, Auto-Enriched Part Synopses & 300s Fluid Compute Reliability
- **[`v3.3.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.3.0)** — Swipeable Chat Cards, Dynamic Follow-Ups, Universe Watch-Order & Obsidian-Gold Slipcases
- **[`v3.2.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.2.0)** — Vertex AI Hybrid Engine, 10-File Reel Extractor, Vibe Search, Radio CineMate & AI Wrapped Poster
- **[`v3.1.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.1.0)** — Swipeable Multi-Part Franchise Drawers, Explainable AI Pick-for-Me & Smart OTT Deep-Linking
- **[`v3.0.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v3.0.0)** — Next.js 14 Quiet-Luxury Redesign, 3-Tier Cinebell, 45-Day Cooldown & Android Web Share Target
- **[`v2.0.0`](https://github.com/ShubhamY2712/cinemate/releases/tag/v2.0.0)** — Installable PWA, Mobile Bottom Bar, Trailer Lightbox & Batch Photo Extraction
- **[`v1.0.0` → `v1.3.0`](https://github.com/ShubhamY2712/cinemate/releases)** — Serverless India OTT Curator, Persistent Chat & Profile Memory, Live TMDB India Grounding & Watched Vault Half-Star Ratings

Read the full release notes in **[CHANGELOG.md](./CHANGELOG.md)** or browse all **[GitHub Releases](https://github.com/ShubhamY2712/cinemate/releases)**.

<br />

<div align="center">

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/readme-footer.svg" alt="Built end-to-end by Shubham Yawalkar — Launch Live CineMate PWA" width="100%" />
</a>

<br />

**[▶ Launch Live CineMate PWA](https://cinemate-shubham.vercel.app/)** &nbsp;&nbsp;•&nbsp;&nbsp; **[Explore GitHub Profile](https://github.com/ShubhamY2712)**

</div>
