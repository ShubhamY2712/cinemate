import { NextRequest, NextResponse } from 'next/server';
import { getRedis } from '@/lib/curator.js';
import {
  isPushConfigured,
  loadPushSubs,
  savePushSubs,
  sendPushToAll
} from '@/lib/pushNotify';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      configured: isPushConfigured(),
      publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const redis = getRedis();

    if (action === 'subscribe') {
      const sub = body.subscription;
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return NextResponse.json({ ok: false, error: 'Invalid push subscription' }, { status: 400 });
      }
      const subs = await loadPushSubs(redis);
      const filtered = subs.filter((s) => s.endpoint !== sub.endpoint);
      filtered.push({
        endpoint: sub.endpoint,
        expirationTime: sub.expirationTime ?? null,
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        deviceLabel: String(body.deviceLabel || 'Device').slice(0, 60),
        createdAt: new Date().toISOString()
      });
      await savePushSubs(redis, filtered.slice(-10));
      return NextResponse.json({ ok: true, count: filtered.length });
    }

    if (action === 'unsubscribe') {
      const endpoint = String(body.endpoint || '');
      if (!endpoint) return NextResponse.json({ ok: true });
      const subs = await loadPushSubs(redis);
      const next = subs.filter((s) => s.endpoint !== endpoint);
      await savePushSubs(redis, next);
      return NextResponse.json({ ok: true, count: next.length });
    }

    if (action === 'test') {
      if (!isPushConfigured()) {
        return NextResponse.json({ ok: false, error: 'Push VAPID keys not configured.' }, { status: 500 });
      }
      const res = await sendPushToAll(redis, {
        title: 'CineMate Concierge • Armed',
        body: 'Real-time India OTT drops, Friday Cinepicks & returning chapters are live.',
        url: '/?tab=cinebell',
        tag: 'cinemate-test',
        image: 'https://cinemate-shubham.vercel.app/preview-cinebell-desktop.png',
        icon: '/icon-192.png',
        badge: '/badge-monochrome.png',
        vibrate: [60, 40, 90],
        actions: [{ action: 'open', title: 'Open Cinebell' }]
      });
      return NextResponse.json({ ok: true, ...res });
    }

    return NextResponse.json({ ok: false, error: 'Unknown push action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
