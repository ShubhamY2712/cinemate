// Smart OTT App Deep-Linking:
// - Android: launches installed native OTT app via Chrome intent:// with automatic S.browser_fallback_url to website
// - iOS: uses canonical Universal Links (hands off to installed app, falls back to Safari)
// - Desktop: opens canonical direct OTT website URL

interface OttAppSpec {
  key: string;
  pkg: string;
  host: string;
  searchUrl: (title: string) => string;
}

const OTT_SPECS: OttAppSpec[] = [
  {
    key: 'netflix',
    pkg: 'com.netflix.mediaclient',
    host: 'www.netflix.com',
    searchUrl: (t) => `https://www.netflix.com/search?q=${encodeURIComponent(t)}`
  },
  {
    key: 'prime',
    pkg: 'com.amazon.avod.thirdpartyclient',
    host: 'www.primevideo.com',
    searchUrl: (t) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${encodeURIComponent(t)}`
  },
  {
    key: 'hotstar',
    pkg: 'in.startv.hotstar',
    host: 'www.hotstar.com',
    searchUrl: (t) => `https://www.hotstar.com/in/explore?search_query=${encodeURIComponent(t)}`
  },
  {
    key: 'sonyliv',
    pkg: 'com.sonyliv',
    host: 'www.sonyliv.com',
    searchUrl: (t) => `https://www.sonyliv.com/search?q=${encodeURIComponent(t)}`
  },
  {
    key: 'zee5',
    pkg: 'com.graymatrix.did',
    host: 'www.zee5.com',
    searchUrl: (t) => `https://www.zee5.com/search?q=${encodeURIComponent(t)}`
  },
  {
    key: 'apple',
    pkg: 'com.apple.atve.androidtv.appletv',
    host: 'tv.apple.com',
    searchUrl: (t) => `https://tv.apple.com/in/search?term=${encodeURIComponent(t)}`
  },
  {
    key: 'lionsgate',
    pkg: 'com.lionsgateplay.videoapp',
    host: 'lionsgateplay.com',
    searchUrl: (t) => `https://lionsgateplay.com/en/search?q=${encodeURIComponent(t)}`
  },
  {
    key: 'mx',
    pkg: 'com.mxtech.videoplayer.ad',
    host: 'www.mxplayer.in',
    searchUrl: (t) => `https://www.mxplayer.in/search?q=${encodeURIComponent(t)}`
  }
];

function detectSpec(ott?: string, url?: string): OttAppSpec | null {
  const hay = `${ott || ''} ${url || ''}`.toLowerCase();
  if (hay.includes('netflix')) return OTT_SPECS[0];
  if (hay.includes('prime') || hay.includes('amazon')) return OTT_SPECS[1];
  if (hay.includes('hotstar') || hay.includes('jio')) return OTT_SPECS[2];
  if (hay.includes('sonyliv') || hay.includes('sony')) return OTT_SPECS[3];
  if (hay.includes('zee5') || hay.includes('zee')) return OTT_SPECS[4];
  if (hay.includes('apple')) return OTT_SPECS[5];
  if (hay.includes('lionsgate')) return OTT_SPECS[6];
  if (hay.includes('mx')) return OTT_SPECS[7];
  return null;
}

export function getCanonicalOttUrl(url?: string, ott?: string, title?: string): string {
  const trimmed = (url || '').trim();
  const spec = detectSpec(ott, trimmed);
  if (trimmed && /^https?:\/\//i.test(trimmed)) {
    // If stored URL is a generic Google search, upgrade it to the direct OTT platform URL
    if (/google\.com\/search/i.test(trimmed) && spec && title) {
      return spec.searchUrl(title);
    }
    return trimmed;
  }
  if (spec && title) return spec.searchUrl(title);
  return trimmed;
}

export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

export function buildAndroidIntentUrl(httpsUrl: string, ott?: string): string | null {
  const spec = detectSpec(ott, httpsUrl);
  if (!spec) return null;
  try {
    const parsed = new URL(httpsUrl);
    let hostAndPath = `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
    // Prime Video Android (com.amazon.avod.thirdpartyclient) only intercepts app.primevideo.com App Links,
    // not www.primevideo.com. Rewrite the intent host to app.primevideo.com while keeping httpsUrl as web fallback.
    if (spec.key === 'prime') {
      const detailMatch = parsed.pathname.match(/\/detail\/([A-Za-z0-9]+)/);
      const phrase = parsed.searchParams.get('phrase') || parsed.searchParams.get('k') || parsed.searchParams.get('q');
      if (detailMatch) {
        hostAndPath = `app.primevideo.com/detail?gti=${encodeURIComponent(detailMatch[1])}`;
      } else if (phrase) {
        hostAndPath = `app.primevideo.com/search?phrase=${encodeURIComponent(phrase)}`;
      } else {
        hostAndPath = `app.primevideo.com${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
    }
    return `intent://${hostAndPath}#Intent;scheme=https;package=${spec.pkg};S.browser_fallback_url=${encodeURIComponent(httpsUrl)};end`;
  } catch {
    return null;
  }
}

/**
 * Click handler for "Watch Now" links:
 * - On Android: intercepts click and fires Chrome intent:// to launch the installed OTT app directly,
 *   automatically falling back to the OTT website if the app is not installed (with zero orphan blank tab).
 * - On iOS & Desktop: lets the standard <a href={canonicalUrl} target="_blank"> open normally.
 */
export function handleSmartWatchClick(
  e: React.MouseEvent<HTMLAnchorElement>,
  url?: string,
  ott?: string,
  title?: string
): void {
  e.stopPropagation();
  const canonical = getCanonicalOttUrl(url, ott, title);
  if (!canonical) return;

  if (isAndroidBrowser()) {
    const intentUrl = buildAndroidIntentUrl(canonical, ott);
    if (intentUrl) {
      e.preventDefault();
      window.location.href = intentUrl;
    }
  }
}
