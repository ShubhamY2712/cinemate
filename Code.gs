/**
 * CineMate OTT Watchlist & Auto-Discovery Backend (Google Apps Script)
 * --------------------------------------------------------------------
 * Setup:
 * 1. Open a new Google Sheet -> Extensions -> Apps Script -> paste this file.
 * 2. Project Settings -> Script Properties -> add:
 *    - EDIT_PIN: "1234" (your 4-digit PIN)
 *    - GEMINI_API_KEY: your free key from https://aistudio.google.com/apikey
 *    - TMDB_API_KEY: (optional) your free key from https://www.themoviedb.org/settings/api
 * 3. Run `setupSheets()` once to create Watchlist, Recommended, and Dismissed_Log tabs.
 * 4. Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone.
 * 5. Copy the Web App URL into the Settings modal of your GitHub Pages app.
 * 6. Triggers -> Add Trigger -> `runAutoDiscovery` -> Time-driven -> Day timer -> Every 2 days.
 */

const TABS = {
  WATCHLIST: 'Watchlist',
  RECOMMENDED: 'Recommended',
  DISMISSED: 'Dismissed_Log'
};

function getProp_(key, fallback = '') {
  return PropertiesService.getScriptProperties().getProperty(key) || fallback;
}

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureTab_(ss, TABS.WATCHLIST, [
    'id', 'type', 'section', 'title', 'year', 'ott', 'ottTag', 'runtime',
    'genres', 'language', 'mood', 'hook', 'poster', 'url', 'status',
    'progressNote', 'dropReason', 'partsJson', 'addedAt', 'updatedAt',
    'rating', 'userReview', 'watchedAt', 'releaseDate'
  ]);
  ensureTab_(ss, TABS.RECOMMENDED, [
    'id', 'type', 'title', 'year', 'summary', 'genres', 'setting',
    'language', 'ott', 'ottTag', 'runtime', 'finalBossReason', 'badge',
    'poster', 'url', 'releaseDate', 'createdAt'
  ]);
  ensureTab_(ss, TABS.DISMISSED, [
    'id', 'title', 'year', 'reason', 'dismissedAt'
  ]);
  return 'Sheets ready.';
}

function ensureTab_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function sheetToObjects_(sheet) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1).filter(r => r[0] !== '').map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      let val = row[i];
      if ((h === 'genres' || h === 'mood') && typeof val === 'string') {
        val = val ? val.split('|').map(s => s.trim()).filter(Boolean) : [];
      }
      if (h === 'partsJson' && typeof val === 'string') {
        try { obj.parts = val ? JSON.parse(val) : []; } catch (e) { obj.parts = []; }
        return;
      }
      obj[h] = val;
    });
    return obj;
  });
}

function jsonOut_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  setupSheets();
  const action = (e && e.parameter && e.parameter.action) || 'getAll';

  if (action === 'getAll') {
    const watchlist = sheetToObjects_(ss.getSheetByName(TABS.WATCHLIST));
    const recommended = sheetToObjects_(ss.getSheetByName(TABS.RECOMMENDED));
    const dismissed = sheetToObjects_(ss.getSheetByName(TABS.DISMISSED));
    return jsonOut_({ ok: true, watchlist, recommended, dismissed });
  }
  return jsonOut_({ ok: false, error: 'Unknown GET action' });
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const expectedPin = getProp_('EDIT_PIN', '1234');
    if (String(body.pin || '') !== String(expectedPin)) {
      return jsonOut_({ ok: false, error: 'Invalid 4-digit edit PIN.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    setupSheets();
    const action = body.action;

    if (action === 'updateStatus') {
      return jsonOut_(updateWatchlistStatus_(ss, body));
    }
    if (action === 'approve') {
      return jsonOut_(approveRecommended_(ss, body.id));
    }
    if (action === 'dismiss') {
      return jsonOut_(dismissRecommended_(ss, body.id, body.reason || 'Skip'));
    }
    if (action === 'seedBatch') {
      return jsonOut_(seedBatch_(ss, body.items || []));
    }
    if (action === 'triggerDiscovery') {
      const added = runAutoDiscovery();
      return jsonOut_({ ok: true, added });
    }
    return jsonOut_({ ok: false, error: 'Unknown POST action' });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function updateWatchlistStatus_(ss, body) {
  const sheet = ss.getSheetByName(TABS.WATCHLIST);
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idIdx = headers.indexOf('id');
  const statusIdx = headers.indexOf('status');
  const noteIdx = headers.indexOf('progressNote');
  const dropIdx = headers.indexOf('dropReason');
  const partsIdx = headers.indexOf('partsJson');
  const addedIdx = headers.indexOf('addedAt');
  const updIdx = headers.indexOf('updatedAt');
  const ratingIdx = headers.indexOf('rating');
  const reviewIdx = headers.indexOf('userReview');
  const watchedIdx = headers.indexOf('watchedAt');

  for (let r = 1; r < data.length; r++) {
    if (String(data[r][idIdx]) === String(body.id)) {
      if (body.status !== undefined) sheet.getRange(r + 1, statusIdx + 1).setValue(body.status);
      if (noteIdx >= 0 && body.progressNote !== undefined) sheet.getRange(r + 1, noteIdx + 1).setValue(body.progressNote);
      if (dropIdx >= 0 && body.dropReason !== undefined) sheet.getRange(r + 1, dropIdx + 1).setValue(body.dropReason);
      if (partsIdx >= 0 && body.parts !== undefined) sheet.getRange(r + 1, partsIdx + 1).setValue(JSON.stringify(body.parts));
      if (addedIdx >= 0 && body.addedAt !== undefined) sheet.getRange(r + 1, addedIdx + 1).setValue(body.addedAt);
      if (ratingIdx >= 0 && body.rating !== undefined) sheet.getRange(r + 1, ratingIdx + 1).setValue(body.rating);
      if (reviewIdx >= 0 && body.userReview !== undefined) sheet.getRange(r + 1, reviewIdx + 1).setValue(body.userReview);
      if (watchedIdx >= 0 && body.watchedAt !== undefined) sheet.getRange(r + 1, watchedIdx + 1).setValue(body.watchedAt);
      if (updIdx >= 0) sheet.getRange(r + 1, updIdx + 1).setValue(new Date().toISOString());
      return { ok: true };
    }
  }
  return { ok: false, error: 'Title not found in Watchlist' };
}

function approveRecommended_(ss, id) {
  const recSheet = ss.getSheetByName(TABS.RECOMMENDED);
  const wlSheet = ss.getSheetByName(TABS.WATCHLIST);
  const recObjs = sheetToObjects_(recSheet);
  const idx = recObjs.findIndex(x => String(x.id) === String(id));
  if (idx < 0) return { ok: false, error: 'Recommended item not found' };

  const item = recObjs[idx];
  const nowIso = new Date().toISOString();
  wlSheet.appendRow([
    item.id,
    item.type || 'movie',
    'active',
    item.title,
    item.year,
    item.ott,
    item.ottTag || 'Included',
    item.runtime || '',
    Array.isArray(item.genres) ? item.genres.join(' | ') : (item.genres || ''),
    item.language || 'English',
    item.setting || 'Solo Watch',
    item.summary || '',
    item.poster || '',
    item.url || '',
    'To Watch',
    '',
    '',
    '[]',
    nowIso,
    nowIso,
    '',
    '',
    '',
    item.releaseDate || ''
  ]);
  recSheet.deleteRow(idx + 2);
  return { ok: true };
}

function dismissRecommended_(ss, id, reason) {
  const recSheet = ss.getSheetByName(TABS.RECOMMENDED);
  const disSheet = ss.getSheetByName(TABS.DISMISSED);
  const recObjs = sheetToObjects_(recSheet);
  const idx = recObjs.findIndex(x => String(x.id) === String(id));
  if (idx < 0) return { ok: false, error: 'Recommended item not found' };

  const item = recObjs[idx];
  disSheet.appendRow([
    item.id,
    item.title,
    item.year,
    reason,
    new Date().toISOString()
  ]);
  recSheet.deleteRow(idx + 2);
  return { ok: true };
}

function seedBatch_(ss, items) {
  const wlSheet = ss.getSheetByName(TABS.WATCHLIST);
  const existing = new Set(sheetToObjects_(wlSheet).map(x => String(x.id)));
  const nowIso = new Date().toISOString();
  let count = 0;
  items.forEach(item => {
    if (existing.has(String(item.id))) return;
    wlSheet.appendRow([
      item.id,
      item.type || 'movie',
      item.section || 'active',
      item.title,
      item.year || '',
      item.ott || '',
      item.ottTag || 'Included',
      item.runtime || '',
      Array.isArray(item.genres) ? item.genres.join(' | ') : (item.genres || ''),
      item.language || '',
      Array.isArray(item.mood) ? item.mood.join(' | ') : (item.mood || ''),
      item.hook || '',
      item.poster || '',
      item.url || '',
      item.status || 'To Watch',
      item.progressNote || '',
      item.dropReason || '',
      JSON.stringify(item.parts || []),
      item.addedAt || nowIso,
      nowIso,
      item.rating || '',
      item.userReview || '',
      item.watchedAt || '',
      item.releaseDate || ''
    ]);
    count++;
  });
  return { ok: true, added: count };
}

/**
 * Scheduled every 2 days: appends 3 fresh picks to Recommended without deleting
 * any older unreviewed picks, and skips titles already in Watchlist/Recommended/Dismissed.
 */
function runAutoDiscovery() {
  const apiKey = getProp_('GEMINI_API_KEY');
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY in Script Properties');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  setupSheets();
  const wl = sheetToObjects_(ss.getSheetByName(TABS.WATCHLIST));
  const rec = sheetToObjects_(ss.getSheetByName(TABS.RECOMMENDED));
  const dis = sheetToObjects_(ss.getSheetByName(TABS.DISMISSED));

  const existingTitleSet = new Set(
    [...wl, ...rec, ...dis].map(x => String(x.title || '').toLowerCase().trim())
  );
  const excludeTitles = [...wl, ...rec, ...dis].map(x => `${x.title} (${x.year})`).slice(0, 140);
  const droppedNotes = [
    ...wl.filter(x => x.status === 'Dropped').map(x => `${x.title}: ${x.dropReason}`),
    ...dis.map(x => `${x.title}: ${x.reason}`)
  ].slice(0, 30);

  const prompt = [
    'You are the 4-agent CineMate ott-watchlist-curator (Trend & Gem Scout + OTT & Fact Verifier + Final Boss).',
    'User Profile (India):',
    '- Active OTTs: Netflix, Amazon Prime Video, JioHotstar, SonyLIV, ZEE5, Apple TV+, Amazon MX Player, Airtel Xstream.',
    '- Languages: English, Hindi, Marathi; Malayalam/Tamil/Telugu/Kannada ONLY if Hindi Dubbed is available.',
    '- Favorite Genres: Action & Adventure, Thriller & Mystery, Crime & Detective, Fantasy & Mythology, Horror Comedy (horror ONLY as comedy), Drama, Comedy & Satire, Romance, Documentary & True Crime, Anime, Historical & Period, Biopic & Sports, Family, Indian Army & Historical War.',
    '- STRICT VETO: NO Sci-Fi. No cancelled cliffhanger series.',
    '- Exclude already tracked/recommended/dismissed titles: ' + JSON.stringify(excludeTitles),
    '- Avoid patterns from past drops/dismissals: ' + JSON.stringify(droppedNotes),
    '',
    'Task: Use Google Search to find 3 verified picks in India matching this profile (streaming now OR upcoming/releasing soon on their active OTTs):',
    '1) Trending on Instagram Reels/Reddit/India Top 10, 2) Recent New Release or Upcoming OTT Release, 3) Underrated Hidden Gem.',
    'Return ONLY a valid JSON array of 3 objects with keys:',
    'type ("movie"|"series"), title, year, summary (2-sentence spoiler-free plot), genres (array of strings),',
    'setting (e.g. "Solo / Weekend"), language, ott, ottTag ("Included"|"Rent"), runtime, finalBossReason, badge ("Trending"|"New Release"|"Upcoming"|"Hidden Gem"), url (official OTT link), releaseDate (YYYY-MM-DD if upcoming/recent, else "").'
  ].join('\n');

  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=' + encodeURIComponent(apiKey);
  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.5 }
  };

  const res = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const data = JSON.parse(res.getContentText());
  const rawText = (((data.candidates || [])[0] || {}).content || {}).parts
    ? data.candidates[0].content.parts.map(p => p.text || '').join('\n')
    : '[]';

  const jsonMatch = rawText.match(/\[[\s\S]*\]/);
  if (!jsonMatch) return 0;
  const picks = JSON.parse(jsonMatch[0]);
  const recSheet = ss.getSheetByName(TABS.RECOMMENDED);
  const tmdbKey = getProp_('TMDB_API_KEY');
  let added = 0;

  picks.forEach(p => {
    const cleanTitle = String(p.title || '').toLowerCase().trim();
    if (!cleanTitle || existingTitleSet.has(cleanTitle)) return;
    existingTitleSet.add(cleanTitle);

    const id = 'rec_' + Utilities.getUuid().slice(0, 8);
    const poster = tmdbKey ? fetchTmdbPoster_(p.title, p.year, p.type, tmdbKey) : '';
    recSheet.appendRow([
      id,
      p.type || 'movie',
      p.title || '',
      p.year || '',
      p.summary || '',
      Array.isArray(p.genres) ? p.genres.join(' | ') : (p.genres || ''),
      p.setting || 'Solo Watch',
      p.language || 'English',
      p.ott || 'Netflix',
      p.ottTag || 'Included',
      p.runtime || '',
      p.finalBossReason || '',
      p.badge || 'Recommended',
      poster,
      p.url || '',
      p.releaseDate || '',
      new Date().toISOString()
    ]);
    added++;
  });
  return added;
}

function fetchTmdbPoster_(title, year, type, tmdbKey) {
  try {
    const media = type === 'series' ? 'tv' : 'movie';
    const url = 'https://api.themoviedb.org/3/search/' + media +
      '?api_key=' + encodeURIComponent(tmdbKey) +
      '&query=' + encodeURIComponent(title) +
      (year ? '&year=' + encodeURIComponent(year) : '');
    const res = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText());
    const hit = (res.results || [])[0];
    return hit && hit.poster_path ? 'https://image.tmdb.org/t/p/w500' + hit.poster_path : '';
  } catch (e) {
    return '';
  }
}
