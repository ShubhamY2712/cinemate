import { getRedis, loadState, saveState, syncWatchlistAndHealPosters, fetchTmdbIndiaInfo } from './_lib/curator.js';
import { runDiscoveryTask } from './discover.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const redis = getRedis();

    if (req.method === 'GET') {
      if (req.query && req.query.action === 'details' && req.query.title) {
        const info = await fetchTmdbIndiaInfo(String(req.query.title), String(req.query.year || ''), String(req.query.type || 'auto'));
        return res.status(200).json({ ok: true, details: info });
      }
      const state = await loadState(redis);
      const { mutated } = await syncWatchlistAndHealPosters(state);
      if (mutated) await saveState(redis, state);
      return res.status(200).json({
        ok: true,
        backend: 'vercel-upstash',
        initialized: state.initialized,
        watchlist: state.watchlist,
        recommended: state.recommended,
        dismissed: state.dismissed,
        chatHistory: state.chatHistory,
        profileMemory: state.profileMemory,
        lastDiscoveryAt: state.lastDiscoveryAt
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const expectedPin = String(process.env.EDIT_PIN || '1234');
      if (String(body.pin || '') !== expectedPin) {
        return res.status(401).json({ ok: false, error: 'Invalid 4-digit edit PIN.' });
      }

      if (body.action === 'verifyPin') {
        return res.status(200).json({ ok: true });
      }

      if (body.action === 'verifyPin') {
        return res.status(200).json({ ok: true });
      }

      const state = await loadState(redis);
      const action = body.action;

      if (action === 'seedBatch') {
        const existing = new Set(state.watchlist.map(x => String(x.id)));
        let added = 0;
        for (const item of (body.items || [])) {
          if (!existing.has(String(item.id))) {
            state.watchlist.push(item);
            existing.add(String(item.id));
            added++;
          }
        }
        if (Array.isArray(body.recommended) && !state.initialized) {
          state.recommended = body.recommended;
        }
        await saveState(redis, state);
        return res.status(200).json({ ok: true, added });
      }

      if (action === 'updateStatus') {
        const item = state.watchlist.find(x => String(x.id) === String(body.id));
        if (!item) return res.status(404).json({ ok: false, error: 'Title not found in Watchlist' });
        if (body.status !== undefined) item.status = body.status;
        if (body.progressNote !== undefined) item.progressNote = body.progressNote;
        if (body.dropReason !== undefined) item.dropReason = body.dropReason;
        if (body.parts !== undefined) item.parts = body.parts;
        if (body.addedAt !== undefined) item.addedAt = body.addedAt;
        if (body.rating !== undefined) item.rating = body.rating;
        if (body.userReview !== undefined) item.userReview = body.userReview;
        if (body.watchedAt !== undefined) item.watchedAt = body.watchedAt;
        item.updatedAt = new Date().toISOString();
        await saveState(redis, state);
        return res.status(200).json({ ok: true });
      }

      if (action === 'approve') {
        const idx = state.recommended.findIndex(x => String(x.id) === String(body.id));
        let rec = null;
        if (idx >= 0) {
          rec = state.recommended.splice(idx, 1)[0];
        } else if (body.item) {
          rec = body.item;
        }
        if (!rec) return res.status(404).json({ ok: false, error: 'Recommended item not found' });

        if (!state.watchlist.some(x => String(x.id) === String(rec.id) || x.title.toLowerCase() === String(rec.title).toLowerCase())) {
          state.watchlist.push({
            id: rec.id,
            type: rec.type || 'movie',
            section: body.section === 'future' ? 'future' : 'active',
            title: rec.title,
            year: rec.year || '',
            ott: rec.ott || '',
            ottTag: rec.ottTag || 'Included',
            runtime: rec.runtime || '',
            genres: rec.genres || [],
            language: rec.language || 'English',
            mood: rec.mood || [rec.setting || 'Solo Watch'],
            hook: rec.summary || rec.hook || '',
            poster: rec.poster || '',
            url: rec.url || '',
            status: 'To Watch',
            progressNote: '',
            dropReason: '',
            parts: [],
            releaseDate: rec.releaseDate || '',
            addedAt: new Date().toISOString()
          });
        }
        await saveState(redis, state);
        return res.status(200).json({ ok: true });
      }

      if (action === 'dismiss') {
        const idx = state.recommended.findIndex(x => String(x.id) === String(body.id));
        const rec = idx >= 0 ? state.recommended.splice(idx, 1)[0] : body.item;
        if (rec) {
          state.dismissed.push({
            id: rec.id,
            title: rec.title,
            year: rec.year || '',
            reason: body.reason || 'Skip',
            dismissedAt: new Date().toISOString()
          });
        }
        await saveState(redis, state);
        return res.status(200).json({ ok: true });
      }

      if (action === 'updateProfile') {
        const pm = body.profileMemory || {};
        state.profileMemory = {
          watchedAndLoved: Array.isArray(pm.watchedAndLoved) ? pm.watchedAndLoved : (state.profileMemory?.watchedAndLoved || []),
          extraGenres: Array.isArray(pm.extraGenres) ? pm.extraGenres : (state.profileMemory?.extraGenres || []),
          extraMoods: Array.isArray(pm.extraMoods) ? pm.extraMoods : (state.profileMemory?.extraMoods || []),
          tasteNotes: typeof pm.tasteNotes === 'string' ? pm.tasteNotes : (state.profileMemory?.tasteNotes || '')
        };
        await syncWatchlistAndHealPosters(state);
        await saveState(redis, state);
        return res.status(200).json({ ok: true, profileMemory: state.profileMemory, watchlist: state.watchlist });
      }

      if (action === 'clearChat') {
        state.chatHistory = [];
        await saveState(redis, state);
        return res.status(200).json({ ok: true });
      }

      if (action === 'triggerDiscovery') {
        const result = await runDiscoveryTask(redis);
        return res.status(200).json({ ok: true, ...result });
      }

      return res.status(400).json({ ok: false, error: 'Unknown action' });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
}
