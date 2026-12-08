import * as webpush from 'web-push';

const SUBS_KEY = 'cinemate:push_subs:v1';

export interface StoredPushSub {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel?: string;
  createdAt?: string;
}

export interface RichPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  image?: string;
  icon?: string;
  badge?: string;
  vibrate?: number[];
  actionUrl?: string;
  actions?: Array<{ action: string; title: string }>;
}

export function isPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function configureVapid() {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails('mailto:cinemate@shubham.app', pub, priv);
  return true;
}

export async function loadPushSubs(redis: any): Promise<StoredPushSub[]> {
  try {
    const raw = await redis.get(SUBS_KEY);
    if (!raw) return [];
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function savePushSubs(redis: any, subs: StoredPushSub[]): Promise<void> {
  await redis.set(SUBS_KEY, JSON.stringify(subs));
}

export async function sendPushToAll(
  redis: any,
  payload: RichPushPayload
): Promise<{ sent: number; removed: number }> {
  if (!configureVapid()) return { sent: 0, removed: 0 };
  const subs = await loadPushSubs(redis);
  if (!subs.length) return { sent: 0, removed: 0 };

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/?tab=cinebell',
    tag: payload.tag || 'cinemate-alert',
    image: payload.image || '',
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/badge-monochrome.png',
    vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [60, 40, 90],
    timestamp: Date.now(),
    actionUrl: payload.actionUrl || '',
    actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : []
  });

  const keep: StoredPushSub[] = [];
  let sent = 0;
  let removed = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(sub as any, body, { urgency: 'high', TTL: 86400 });
        sent++;
        keep.push(sub);
      } catch (err: any) {
        const code = err?.statusCode || 0;
        if (code === 404 || code === 410) {
          removed++;
        } else {
          keep.push(sub);
        }
      }
    })
  );

  if (removed > 0) {
    await savePushSubs(redis, keep);
  }
  return { sent, removed };
}
