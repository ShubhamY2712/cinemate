import { NextRequest, NextResponse } from 'next/server';
import { getRedis } from '@/lib/curator.js';
import { runDiscoveryTask, runNextChaptersScanOnly, runWatchedVaultPartsOnly } from '@/lib/discoverTask';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  try {
    const redis = getRedis();
    const mode = new URL(req.url).searchParams.get('mode');
    if (mode === 'watchedOnly') {
      const result = await runWatchedVaultPartsOnly(redis);
      return NextResponse.json({ ok: true, mode: 'watchedOnly', ...result });
    }
    if (mode === 'nextChapters') {
      const result = await runNextChaptersScanOnly(redis);
      return NextResponse.json({ ok: true, mode: 'nextChapters', ...result });
    }
    const result = await runDiscoveryTask(redis);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
