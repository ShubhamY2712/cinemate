import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const fd = await req.formData();
    const parts = [fd.get('title'), fd.get('text'), fd.get('url')]
      .map((x) => String(x || '').trim())
      .filter(Boolean);
    const qs = new URLSearchParams({ tab: 'chat', shared: '1' });
    if (parts.length) qs.set('sharedText', parts.join(' ').slice(0, 400));
    return NextResponse.redirect(new URL(`/?${qs.toString()}`, req.url), 303);
  } catch {
    return NextResponse.redirect(new URL('/?tab=chat', req.url), 303);
  }
}

export async function GET(req: NextRequest) {
  return NextResponse.redirect(new URL('/?tab=chat', req.url), 302);
}
