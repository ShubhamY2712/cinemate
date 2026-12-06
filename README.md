<div align="center">

<a href="https://cinemate-shubham.vercel.app/">
  <img src="./public/readme-hero.svg" alt="CineMate — AI-Native Personal OTT Curator for India" width="100%" />
</a>

<br />
<br />

<a href="https://cinemate-shubham.vercel.app/">
  <img src="https://img.shields.io/badge/LIVE_DEMO-CineMate_PWA-D4AF37?style=for-the-badge&logo=vercel&logoColor=0B0D14&labelColor=0B0D14" alt="Live Demo" />
</a>
<img src="https://img.shields.io/badge/ROLE-AI_Product_Manager_(0→1)-133A2C?style=for-the-badge&labelColor=0B0D14" alt="AI Product Manager" />
<img src="https://img.shields.io/badge/MODEL-Gemini_AI_+_TMDB_India-0B0D14?style=for-the-badge&logo=googlegemini&logoColor=D4AF37&color=1B1F2E" alt="Gemini AI + TMDB India" />
<img src="https://img.shields.io/badge/STACK-Next.js_14_•_Upstash_Redis-0B0D14?style=for-the-badge&logo=nextdotjs&logoColor=E5E7EB&color=1B1F2E" alt="Next.js 14 + Upstash Redis" />

</div>

<br />

## Product Vision & Problem Statement

Indian OTT viewers face acute **choice paralysis and catalog fragmentation** across Netflix, Prime Video, JioHotstar, SonyLIV, and Zee5. Existing watchlists are passive lists, while generic LLM recommendations routinely **hallucinate regional availability**, ignore personal taste nuance, and fail to track when theatrical releases or returning seasons actually land on Indian streaming platforms.

**CineMate** is an end-to-end **AI-native Progressive Web App (PWA)** designed, scoped, and shipped from **0 → 1** to turn fragmented streaming discovery into an automated, taste-aware private cinema concierge.

---

## Key AI Product Decisions & Trade-Offs

| User Pain Point | Product & AI Solution | UX & System Impact |
| :--- | :--- | :--- |
| **LLM Hallucinations on India OTT Availability** | Grounded Gemini curation directly against live **TMDB India Watch Providers & Release Dates** before surfacing recommendations. | Eliminates fake availability; auto-corrects guessed premiere dates against authoritative TMDB data. |
| **Decision Fatigue ("What do I watch tonight?")** | Built **Taste DNA** deterministic ranking (~50% Watched Vault ratings & Favourites, ~35% TMDB quality, ~15% freshness) paired with an on-demand **Pick for Me** AI concierge (`Time`, `Setting`, `Genre`, `Mood`). | Cuts evening selection time from 20+ minutes to a single 1-line **Why Tonight** verdict. |
| **Binary Dismissals Lose Signal** | Designed a structured **Drop Reason Feedback Loop**: `Already Watched` captures a 1–5★ rating straight into **Watched Vault**; `Recommend Later` & `Not Available on India OTT` trigger a **45-day cooldown** instead of permanent deletion. | Turns drops into high-signal taste memory; expired cooldowns re-check live India OTT availability and resurface as bonus picks separate from the 3 fresh picks. |
| **Forgotten Sequels & Theatrical → OTT Drops** | Engineered a zero-LLM-cost **Next Chapters** TMDB scanner tracking Watched Vault returning seasons & movie sequels through a strict lifecycle: `Announced` → `In Theatres` → `Premiere Calendar` → 7-day `Streaming Now`. | Zero cross-section duplicate cards; automatic transition into **Premiere Calendar** the moment TMDB publishes an India digital date. |
| **Alert Fatigue from Generic Notifications** | Implemented **5 deduplicated, anti-spam bundled Web Push triggers** with 16:9 artwork banners and direct **`Watch Now` / `Review Picks`** action buttons. | High-signal engagement limited strictly to approved watchlist drops, OTT date announcements, new Cinepicks, and Watched Vault sequels. |
| **Zero-Budget AI Reliability** | Architected multi-key Gemini failover with a **15-minute cooldown auto-resume** hook on quota limits, running scheduled discovery on Vercel Cron. | **$0/month** serverless operating cost with graceful recovery from free-tier rate limits. |

---

## Core Product Modules

| Module | Purpose & Key Capabilities |
| :--- | :--- |
| **Cinephile** | Active watchlist anchored by a Pure Cinema auto-advancing **Tonight's Feature** spotlight, clickable KPI filters, **Pick for Me** AI concierge, and `Announced` / `In Theatres` pre-OTT status tracking. |
| **Cinepicks** | Scheduled AI discovery inbox delivering 3 fresh India-verified picks per cycle (+ up to 2 bonus resurfaced cooldown picks) with one-tap **`Add to Cinephile`**, **`Cinelounge`**, or structured **`Drop`**. |
| **Cinebell** | Unified single-column luxury alert feed across three zero-duplicate tiers: **Streaming Now** (7-day window), **Premiere Calendar** (Gilded Chronograph Plaque with `DAYS · HRS · MIN` countdown), and **Next Chapters** (Watched Vault returning seasons & sequels). |
| **Cinelounge** | Low-commitment parking bay for upcoming or later-watch titles with **`Move to Cinephile`** and reason-tracked **`Drop`**. |
| **Watched Vault** | Rated watch history (1–5★), Favourites seal, shareable collector cards, and the live **Taste DNA** engine powering Spotlight ranking and Gemini prompts. |
| **AI Concierge Chat** | Conversational assistant with native Android **Web Share Target** support (share Instagram Reels, links, or multi-screenshots straight into CineMate for instant extraction & India OTT verification). |

---

## System & AI Architecture

```mermaid
flowchart LR
    U["User • Mobile PWA / Desktop"] --> UI["Next.js 14 App Router UI\n(Framer Motion • Quiet-Luxury DS)"]
    UI --> API["Serverless API Layer\n/state • /discover • /pick • /chat • /push"]
    CRON["Vercel Cron\n(Scheduled Discovery)"] --> API

    API --> GEM["Gemini AI\nMulti-Key Failover + Auto-Resume"]
    API --> TMDB["TMDB India Live API\nProviders • Digital Dates • Sequels"]
    API --> REDIS["Upstash Redis\nState • Taste DNA • Push Subs"]

    API --> SW["Service Worker (Web Push)\n16:9 Artwork • Direct Actions"]
    SW --> U
```

---

## Design System — "Private Cinema Club"

Crafted around a restrained **Quiet-Luxury** visual hierarchy inspired by private screening rooms—prioritizing high-contrast legibility, uncropped `2:3` collector poster framing, and semantic color restraint.

| Token | Hex | Semantic Role |
| :--- | :--- | :--- |
| ![Velvet Obsidian](https://img.shields.io/badge/Velvet_Obsidian-%230B0D14-0B0D14?style=flat-square) | `#0B0D14` | Primary canvas, frosted glass cards, smoked typography overlays |
| ![Champagne Gold](https://img.shields.io/badge/Champagne_Gold-%23D4AF37-D4AF37?style=flat-square) | `#D4AF37` | Genres, primary luxury CTAs, ratings, premiere hairlines & monograms |
| ![British Racing Emerald](https://img.shields.io/badge/British_Racing_Emerald-%23133A2C-133A2C?style=flat-square) | `#133A2C` | Moods, Watched state, `Streaming Now` & `Announced` status pills |
| ![Smoked Platinum](https://img.shields.io/badge/Smoked_Platinum-%23E5E7EB-E5E7EB?style=flat-square) | `#E5E7EB` | Editorial titles, language metadata, secondary neutral pills |

---

## Tech Stack & Ownership

<p>
  <img src="https://img.shields.io/badge/Next.js_14-0B0D14?style=flat-square&logo=nextdotjs&logoColor=E5E7EB" alt="Next.js 14" />
  <img src="https://img.shields.io/badge/TypeScript-0B0D14?style=flat-square&logo=typescript&logoColor=D4AF37" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-0B0D14?style=flat-square&logo=tailwindcss&logoColor=34D399" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Framer_Motion-0B0D14?style=flat-square&logo=framer&logoColor=D4AF37" alt="Framer Motion" />
  <img src="https://img.shields.io/badge/Google_Gemini_API-0B0D14?style=flat-square&logo=googlegemini&logoColor=D4AF37" alt="Google Gemini API" />
  <img src="https://img.shields.io/badge/TMDB_India_API-0B0D14?style=flat-square&logo=themoviedatabase&logoColor=34D399" alt="TMDB API" />
  <img src="https://img.shields.io/badge/Upstash_Redis-0B0D14?style=flat-square&logo=redis&logoColor=D4AF37" alt="Upstash Redis" />
  <img src="https://img.shields.io/badge/Web_Push_PWA-0B0D14?style=flat-square&logo=pwa&logoColor=34D399" alt="Web Push PWA" />
  <img src="https://img.shields.io/badge/Vercel_Cron-0B0D14?style=flat-square&logo=vercel&logoColor=E5E7EB" alt="Vercel" />
</p>

**Ownership:** End-to-end **Product Strategy, AI Workflow & Grounding Design, UX/Design System Architecture, and Full-Stack Execution** by **Shubham Yawalkar**.
