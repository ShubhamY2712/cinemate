import { NextResponse } from 'next/server';
import { getRedis } from '@/lib/curator.js';
import { runDiscoveryTask } from '@/lib/discoverTask';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  try {
    const redis = getRedis();
    const result = await runDiscoveryTask(redis);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

export async function POST() {
  return GET();
}
