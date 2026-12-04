# CineMate OTT Watchlist — ₹0 Setup Guide

Host your 2-page **Watchlist + Recommended Content** web app on **GitHub Pages** with **Google Sheets + Apps Script** as your free cross-device backend and **Gemini API** auto-discovery every 2 days.

---

## Step 1: Create Your Free Google Sheet Backend

1. Open [Google Sheets](https://sheets.google.com) and create a blank spreadsheet named **CineMate OTT Watchlist**.
2. Click **Extensions → Apps Script**.
3. Delete the starter code and paste the full contents of **`Code.gs`**.
4. In the left sidebar, click **Project Settings** (gear icon) → **Script Properties → Add script property**:
   - `EDIT_PIN`: `1234` *(or any 4-digit PIN you want)*
   - `GEMINI_API_KEY`: Get your free key from [Google AI Studio](https://aistudio.google.com/apikey)
   - `TMDB_API_KEY` *(optional, for auto-posters)*: Get a free key from [TMDB API Settings](https://www.themoviedb.org/settings/api)
5. Back in the code editor, select `setupSheets` from the top dropdown and click **Run** (grant permissions when prompted). This creates 3 tabs: `Watchlist`, `Recommended`, and `Dismissed_Log`.

## Step 2: Deploy the Web App API

1. Click **Deploy → New deployment**.
2. Click the gear icon next to *Select type* → choose **Web app**.
3. Set **Execute as**: `Me` and **Who has access**: `Anyone`.
4. Click **Deploy** and copy the **Web App URL** (`https://script.google.com/macros/s/.../exec`).

## Step 3: Turn On Every-2-Days Auto-Discovery

1. In Apps Script, click **Triggers** (alarm clock icon in the left sidebar) → **+ Add Trigger**.
2. Choose function: `runAutoDiscovery`.
3. Event source: **Time-driven** → **Day timer** → **Every 2 days** → pick a time (e.g., `6pm to 7pm`).
4. Click **Save**. Now your 4-agent team automatically drops **3 fresh picks** (Trending, New Release, Hidden Gem) into your `Recommended` inbox every 2 days.

## Step 4: Host `index.html` Free on GitHub Pages

1. Create a new public repository on [GitHub](https://github.com/new) (for example, `ott-watchlist`).
2. Upload **`index.html`** to the root of the repository.
3. Go to **Settings → Pages → Build and deployment**:
   - Source: **Deploy from a branch**
   - Branch: `main` / `/ (root)` → **Save**.
4. Wait ~1 minute and open your live URL: `https://<your-username>.github.io/ott-watchlist/`.

## Step 5: Connect the App to Your Google Sheet

1. Open your live GitHub Pages URL on your phone or laptop.
2. Click the **Settings (gear)** button in the top bar.
3. Paste your **Google Apps Script Web App URL** and enter your **4-digit Edit PIN**.
4. Click **Sync & Push Starter Watchlist** once—all 44 of your existing Holiday, Up Next, and Future Watch titles will sync straight into your Google Sheet!
