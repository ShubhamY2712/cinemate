import { NextRequest, NextResponse } from 'next/server';
import { getRedis, loadState, fetchTmdbIndiaInfo, callGemini } from '@/lib/curator.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const DEEP_CACHE_KEY = 'cinemate:health_deep_cache_v1';
const DEEP_TTL_SECONDS = 600; // 10-minute cache/rate-limit so deep Gemini probe can't be spammed

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const { searchParams } = new URL(req.url);
  const deep = searchParams.get('deep') === '1' || searchParams.get('deep') === 'true';

  const result: Record<string, any> = {
    ok: true,
    checkedAt: new Date().toISOString(),
    deep,
    redis: { ok: false, latencyMs: 0 },
    stateSummary: null,
    tmdb: { ok: null, latencyMs: 0 },
    chatGemini: { ok: null, cached: false, latencyMs: 0, model: 'gemini-4-hydrogen', error: '' },
    searchGrounding: { ok: null, cached: false, latencyMs: 0, error: '' }
  };

  let redis: any = null;
  try {
    const t0 = Date.now();
    redis = getRedis();
    const state = await loadState(redis);
    result.redis = { ok: true, latencyMs: Date.now() - t0 };
    const wl = Array.isArray(state?.watchlist) ? state.watchlist : [];
    const recs = Array.isArray(state?.recommended) ? state.recommended : [];
    const radar = Array.isArray(state?.cineradar) ? state.cineradar : [];
    const subs = Array.isArray(state?.pushSubscriptions) ? state.pushSubscriptions : [];
    result.stateSummary = {
      watchlistCount: wl.length,
      activeCinephileCount: wl.filter((x: any) => x.section !== 'future' && ((x.status || 'To Watch') === 'To Watch' || x.status === 'Half-Watched')).length,
      cineloungeCount: wl.filter((x: any) => x.section === 'future').length,
      watchedVaultCount: wl.filter((x: any) => x.status === 'Watched').length,
      recommendedCount: recs.length,
      cineradarCount: radar.length,
      pushSubscriptionCount: subs.length,
      chatHistoryCount: Array.isArray(state?.chatHistory) ? state.chatHistory.length : 0,
      lastDiscoveryAt: state?.lastDiscoveryAt || null,
      pendingDiscoveryRetry: Boolean(state?.pendingDiscoveryRetry)
    };
  } catch (err: any) {
    result.ok = false;
    result.redis = { ok: false, latencyMs: 0, error: String(err?.message || err).slice(0, 180) };
  }

  if (deep && redis) {
    // Check 10-minute cached deep probe first to prevent spam/cost
    let cached: any = null;
    try {
      const rawCache = await redis.get(DEEP_CACHE_KEY);
      if (rawCache) {
        cached = typeof rawCache === 'string' ? JSON.parse(rawCache) : rawCache;
      }
    } catch {}

    if (cached && cached.checkedAt) {
      result.tmdb = { ...cached.tmdb, cached: true };
      result.chatGemini = { ...cached.chatGemini, cached: true };
      result.searchGrounding = { ...cached.searchGrounding, cached: true };
      result.deepCachedAt = cached.checkedAt;
      if (!result.tmdb.ok || !result.chatGemini.ok) result.ok = false;
    } else {
      // 1. Live TMDB probe
      const tTmdb = Date.now();
      try {
        const tmdb = await fetchTmdbIndiaInfo('Panchayat', '2020', 'series');
        const tmdbOk = Boolean(tmdb && (tmdb.poster || tmdb.voteAverage));
        result.tmdb = { ok: tmdbOk, latencyMs: Date.now() - tTmdb, sampleRating: tmdb?.voteAverage || '' };
        if (!tmdbOk) result.ok = false;
      } catch (err: any) {
        result.ok = false;
        result.tmdb = { ok: false, latencyMs: Date.now() - tTmdb, error: String(err?.message || err).slice(0, 160) };
      }

      // 2. Live Gemini Chat model + Google Search grounding dry-run (zero personal data, zero Redis writes)
      const tGem = Date.now();
      try {
        const raw = await Promise.race([
          callGemini({
            parts: [{ text: 'Health check: Verify which Indian OTT platform streams Panchayat (2020) and reply ONLY with JSON: {"ok":true,"ott":"Prime Video"}' }],
            temperature: 0.1,
            jsonMode: true,
            useSearch: true,
            model: 'gemini-4-hydrogen',
            thinkingBudget: 0,
            timeoutMs: 18000
          }),
          new Promise<string>((_, reject) => setTimeout(() => reject(new Error('health_gemini_timeout_18s')), 18000))
        ]);
        const latency = Date.now() - tGem;
        const parsedOk = /"ok"\s*:\s*true/i.test(String(raw || '')) || /prime/i.test(String(raw || ''));
        result.chatGemini = { ok: parsedOk, cached: false, latencyMs: latency, model: 'gemini-4-hydrogen', error: parsedOk ? '' : 'unexpected_reply' };
        result.searchGrounding = { ok: parsedOk, cached: false, latencyMs: latency, error: parsedOk ? '' : 'grounding_check_failed' };
        if (!parsedOk) result.ok = false;
      } catch (err: any) {
        const latency = Date.now() - tGem;
        const msg = String(err?.message || err).slice(0, 200);
        result.ok = false;
        result.chatGemini = { ok: false, cached: false, latencyMs: latency, model: 'gemini-4-hydrogen', error: msg };
        result.searchGrounding = { ok: false, cached: false, latencyMs: latency, error: msg };
      }

      // Cache result for 10 minutes
      try {
        await redis.set(
          DEEP_CACHE_KEY,
          JSON.stringify({
            checkedAt: new Date().toISOString(),
            tmdb: result.tmdb,
            chatGemini: result.chatGemini,
            searchGrounding: result.searchGrounding
          }),
          { ex: DEEP_TTL_SECONDS }
        );
      } catch {}
    }
  }

  result.totalLatencyMs = Date.now() - startedAt;
  return NextResponse.json(result, {
    status: result.ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' }
  });
}
