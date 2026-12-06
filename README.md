<div align="center">

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/readme-hero.svg" alt="CineMate — AI-Native Personal OTT Curator & Release Intelligence Platform for India" width="100%" />
</a>

<br />

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/readme-action-bar.svg" alt="Launch Live CineMate PWA • AI Product Manager (0 to 1) • Next.js 14 & Upstash Redis • Gemini AI & TMDB India" width="100%" />
</a>

</div>

<br />

## Live Product Preview

<div align="center">

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/preview-cinephile-desktop.png" alt="CineMate Desktop — Cinephile Watchlist & Pick for Me" width="100%" />
</a>
<p><sub><b>Cinephile Dashboard (Desktop)</b> — Weighted Taste DNA queue, Tonight's Feature hero, India OTT provider filters, and one-tap <b>Pick for Me</b>.</sub></p>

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
      <sub><b>Installable Mobile PWA</b> — Native bottom navigation, Android Share Target, and VAPID Web Push alerts.</sub>
    </td>
  </tr>
</table>

</div>

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Product Vision & Problem Statement

Indian OTT viewers face acute **choice paralysis** and **catalog fragmentation** across Netflix, Prime Video, JioHotstar, and Apple TV+. Existing watchlists are passive static lists, while generic LLM recommendations routinely hallucinate India streaming availability, ignore personal taste nuance (such as Hindi-dub availability or genre dealbreakers), and fail to track when theatrical releases or returning seasons actually land on Indian platforms.

**CineMate** is an end-to-end AI-native Progressive Web App (PWA) scoped, designed, and shipped from **0 → 1** to turn fragmented streaming discovery into an automated, taste-aware private cinema concierge—operating at **₹0 / mo** serverless infrastructure cost.

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Core Product Capabilities

<div align="center">
  <img src="public/readme-features.svg" alt="CineMate Core Product Features — Taste DNA, Live TMDB India Grounding, 45-Day Cooldown Loop, Cinebell 3-Tier Feed, Theatrical to OTT Tracking, Rich Push & Share PWA" width="100%" />
</div>

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## Key AI Product Decisions & Trade-Offs

| Product Challenge | Decision Shipped | Trade-Off & Measurable Outcome |
| :--- | :--- | :--- |
| **LLM Regional Hallucinations** | **Verify-Before-Render Pipeline:** Every Gemini recommendation is cross-checked against live TMDB India watch-provider APIs (`region=IN`) before entering the UI. | Trades ~350ms extra latency per batch for **100% verified Indian OTT availability**, eliminating broken watch links. |
| **Repetitive Skipped Suggestions** | **45-Day Cooldown & Bonus Resurfacer:** Titles marked *Recommend Later* or *Not Available on India OTT* enter a 45-day cooldown and auto-resurface (max +2 bonus picks/run) once India streaming rights go live. | Keeps the 3 fresh daily Cinepicks uncluttered while preventing high-intent titles from being permanently lost. |
| **Passive Watchlist Decay** | **3-Tier Cinebell Lifecycle:** Automated state machine moves titles from *Next Chapters* (`Announced` / `In Theatres`) → *Premiere Calendar* (`DAYS · HRS · MIN` chronograph) → *Streaming Now* (7-day window) backed by **5 VAPID Web Push triggers**. | Converts a passive bookmark list into a proactive retention loop without requiring manual user polling. |
| **High-Friction Content Capture** | **PWA Web Share Target + Multi-Modal Ingest:** Installed Android PWA receives shared Instagram Reels and URLs directly into the AI extraction & TMDB verification queue. | Cuts title-logging friction from 5+ manual steps to a single OS share tap. |
| **Zero-Budget Production Ops** | **Serverless Edge Architecture:** Next.js 14 App Router on Vercel + Upstash Redis JSON state + scheduled verification cron. | Sustains full real-time state, AI curation, and rich push notifications at **₹0 / mo** recurring cost. |

<br />

<img src="public/readme-divider.svg" alt="" width="100%" />

## System & AI Architecture

```mermaid
flowchart TD
    U["User PWA & Android Share Target"] -->|"Reels, Queries & 1-5★ Vault Ratings"| API["Next.js 14 App Router API"]

    subgraph AI["AI Curation & Zero-Hallucination Grounding"]
        direction LR
        API -->|"Taste DNA + Dealbreakers"| LLM["Gemini AI Curator"]
        LLM -->|"Candidate Titles"| TMDB["Live TMDB India Verifier (region=IN)"]
    end

    TMDB -->|"Verified India OTT + Uncropped 2:3 Posters"| DB[("Upstash Serverless Redis + 45-Day Cooldown")]

    subgraph EXP["Product Surfaces & Automated Retention"]
        direction LR
        DB -->|"Weighted Queue"| CP["Cinephile & Pick for Me"]
        DB -->|"7d Live / Chronograph / Next Chapters"| CB["Cinebell 3-Tier Release Radar"]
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
| **Frontend & PWA** | Next.js 14 (App Router), React, TypeScript, Tailwind CSS, Service Worker | Installable mobile-first PWA with Web Share Target and zero app-store distribution friction. |
| **AI & Grounding** | Google Gemini API + Live TMDB India Watch Providers API | Combines generative taste synthesis with deterministic regional availability verification. |
| **State & Caching** | Upstash Serverless Redis | Sub-50ms reads for Cinephile queue, Watched Vault ratings, 45-day cooldown ledger, and Cinebell state. |
| **Engagement** | Web Push (VAPID) + Automated Lifecycle Cron | Delivers 5 rich poster-backed push triggers (New OTT Drop, Premiere Day, Returning Season, Cooldown Resurface, Theatrical → OTT). |
| **Deployment** | Vercel Edge & Serverless Functions | Continuous GitHub-to-production deployment at **₹0 / mo** operating cost. |

<br />

<div align="center">

<a href="https://cinemate-shubham.vercel.app/">
  <img src="public/readme-footer.svg" alt="Built end-to-end by Shubham Yawalkar — Launch Live CineMate PWA" width="100%" />
</a>

<br />

**[▶ Launch Live CineMate PWA](https://cinemate-shubham.vercel.app/)** &nbsp;&nbsp;•&nbsp;&nbsp; **[Explore GitHub Profile](https://github.com/ShubhamY2712)**

</div>
