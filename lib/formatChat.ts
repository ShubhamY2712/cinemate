export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineMarkdown(escaped: string): string {
  let s = escaped;
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    (_, label, url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer" class="font-medium text-gold underline decoration-gold/40 underline-offset-2 hover:text-goldHover">${label}</a>`
  );
  s = s.replace(
    /`([^`]+)`/g,
    '<code class="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-amber-200">$1</code>'
  );
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong class="font-semibold text-white">$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em class="italic text-zinc-300">$2</em>');
  s = s.replace(/\*\*/g, '');
  return s;
}

function getFieldTheme(label: string) {
  const l = label.toLowerCase();
  if (l.includes('verdict')) return { kind: 'verdict' as const };
  if (l.includes('plot') || l.includes('summary') || l.includes('synopsis') || l.includes('storyline')) {
    return { kind: 'plot' as const };
  }
  if (l.includes('where to watch') || l.includes('ott') || l.includes('platform') || l.includes('stream')) {
    return { kind: 'badge' as const, pill: 'border-gold/35 bg-gold/10 text-gold', val: 'text-white font-medium' };
  }
  return { kind: 'badge' as const, pill: 'border-white/12 bg-white/[0.04] text-zinc-300', val: 'text-zinc-200' };
}

export function formatChatReplyHtml(rawText: string): string {
  const safe = escapeHtml(rawText || '').replace(/\r\n/g, '\n');
  const lines = safe.split('\n');
  const out: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</div>');
      inList = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      closeList();
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      closeList();
      out.push('<div class="my-5 h-px bg-gradient-to-r from-gold/30 via-white/10 to-transparent"></div>');
      continue;
    }
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      closeList();
      out.push(
        `<h4 class="mt-5 mb-2.5 flex items-center gap-2 border-b border-gold/20 pb-1.5 font-display text-[14px] font-bold tracking-wide text-gold">${formatInlineMarkdown(headingMatch[2])}</h4>`
      );
      continue;
    }
    const quoteMatch = line.match(/^&gt;\s*(.+)$/);
    if (quoteMatch) {
      closeList();
      out.push(
        `<blockquote class="my-3.5 rounded-r-xl border-l-2 border-gold/60 bg-white/[0.03] px-4 py-2.5 text-[14px] italic leading-relaxed text-zinc-300">${formatInlineMarkdown(quoteMatch[1])}</blockquote>`
      );
      continue;
    }
    const bulletMatch = line.match(/^(?:[-*•]|(\d+)\.)\s+(.+)$/);
    const content = bulletMatch ? bulletMatch[2] : line;

    const titleBannerMatch = content.match(
      /^\*\*([^*]+)\*\*\s*(?:—|–|-)\s*(Movie|Web Series|Series|Documentary|Short Film|Limited Series|Mini-Series|Anime|Show)(.*)$/i
    );
    if (titleBannerMatch) {
      closeList();
      const titleText = titleBannerMatch[1].trim();
      const mediaType = titleBannerMatch[2].trim();
      const extra = titleBannerMatch[3] ? formatInlineMarkdown(titleBannerMatch[3].trim()) : '';
      out.push(`
        <div class="mt-4 mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-gold/30 bg-gradient-to-r from-gold/15 via-gold/5 to-transparent px-4 py-3">
          <span class="font-display text-[16px] font-bold tracking-tight text-white">${formatInlineMarkdown(titleText)}</span>
          <span class="rounded-full border border-gold/40 bg-gold/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gold">${mediaType}${extra ? ' ' + extra : ''}</span>
        </div>`);
      continue;
    }

    const kvMatch =
      content.match(/^\*\*([^*:]{2,48}?):\*\*\s*(.+)$/) ||
      content.match(/^\*\*([^*:]{2,48}?)\*\*:\s*(.+)$/);
    if (kvMatch) {
      const label = kvMatch[1].trim();
      const valueHtml = formatInlineMarkdown(kvMatch[2].trim());
      const theme = getFieldTheme(label);

      if (theme.kind === 'verdict') {
        closeList();
        out.push(`
          <div class="mt-4 mb-2 rounded-2xl border border-gold/30 bg-gold/[0.08] px-4 py-3.5">
            <p class="text-[11px] font-bold uppercase tracking-wider text-gold">&#9733; ${label}</p>
            <p class="mt-1.5 text-[14px] leading-[1.7] text-zinc-100">${valueHtml}</p>
          </div>`);
        continue;
      }
      if (theme.kind === 'plot') {
        closeList();
        out.push(`
          <div class="my-3.5 border-l-2 border-gold/45 pl-4 py-1">
            <span class="text-[11px] font-bold uppercase tracking-wider text-zinc-400">${label}</span>
            <p class="mt-1.5 text-[14px] leading-[1.7] text-zinc-200">${valueHtml}</p>
          </div>`);
        continue;
      }
      if (!inList) {
        out.push('<div class="my-4 space-y-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">');
        inList = true;
      }
      out.push(`
        <div class="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3">
          <span class="inline-block w-fit shrink-0 rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${theme.pill}">${label}</span>
          <span class="text-[14px] leading-[1.65] ${theme.val}">${valueHtml}</span>
        </div>`);
      continue;
    }

    if (bulletMatch) {
      closeList();
      const marker = bulletMatch[1]
        ? `<span class="mt-0.5 shrink-0 font-mono text-xs font-bold text-gold">${bulletMatch[1]}.</span>`
        : `<span class="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold/80"></span>`;
      out.push(
        `<div class="my-2.5 flex items-start gap-3 text-[14px] leading-[1.7] text-zinc-200">${marker}<div>${formatInlineMarkdown(content)}</div></div>`
      );
      continue;
    }

    closeList();
    out.push(`<p class="my-2.5 text-[14.5px] leading-[1.7] text-zinc-200">${formatInlineMarkdown(line)}</p>`);
  }
  closeList();
  return out.join('');
}

export function ottBadgeClass(ott: string): string {
  const s = String(ott || '').toLowerCase();
  if (s.includes('netflix')) return 'border-red-500/45 bg-red-500/12 text-red-400';
  if (s.includes('mx')) return 'border-cyan-400/45 bg-cyan-500/12 text-cyan-300';
  if (s.includes('prime')) return 'border-sky-400/45 bg-sky-500/12 text-sky-300';
  if (s.includes('hotstar') || s.includes('jio')) return 'border-blue-400/45 bg-blue-500/12 text-blue-300';
  if (s.includes('sony')) return 'border-purple-400/45 bg-purple-500/12 text-purple-300';
  if (s.includes('zee')) return 'border-fuchsia-400/45 bg-fuchsia-500/12 text-fuchsia-300';
  if (s.includes('airtel') || s.includes('xstream')) return 'border-rose-500/45 bg-rose-500/12 text-rose-400';
  if (s.includes('apple')) return 'border-zinc-300/40 bg-white/10 text-zinc-100';
  return 'border-gold/40 bg-gold/15 text-gold';
}

export function formatStars(val?: number): string {
  const r = Number(val || 0);
  if (!r) return '';
  return `${'★'.repeat(Math.floor(r))}${r % 1 >= 0.5 ? '½' : ''}${'☆'.repeat(Math.max(0, 5 - Math.ceil(r)))}`;
}

export function isStaleForBell(item: any): boolean {
  if (!item || item.section === 'future' || (item.status && item.status !== 'To Watch')) return false;
  if (!item.addedAt) return false;
  const days = (Date.now() - new Date(item.addedAt).getTime()) / (1000 * 60 * 60 * 24);
  return days >= 60;
}

export function getReleaseAlertInfo(item: any, source: 'watchlist' | 'recommended' = 'watchlist') {
  if (!item?.releaseDate) return null;
  const target = new Date(item.releaseDate);
  if (isNaN(target.getTime())) return null;
  const now = new Date();
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < -7) return null;
  if (diffDays > 30) return null;
  if (diffDays <= 0) {
    return { badge: 'Streaming Now', tone: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' };
  }
  return { badge: `Releases in ${diffDays}d`, tone: 'border-gold/40 bg-gold/15 text-gold' };
}

export const APPROVED_CORE_GENRES = [
  'Action & Adventure',
  'Thriller & Mystery',
  'Crime & Detective',
  'Fantasy & Mythology',
  'Horror Comedy',
  'Drama',
  'Comedy & Satire',
  'Comedy Thriller',
  'Romance',
  'Documentary & True Crime',
  'Anime & Animation',
  'Historical & Period',
  'Biopic & Sports',
  'Family',
  'Indian Army & Historical War',
  'Book Adaptation'
];

export const APPROVED_CORE_MOODS = [
  'Light & Feel-Good',
  'Romantic / Heartwarming',
  'Mind-Bending / Smart',
  'Dark & Gritty',
  'Emotional / Tearjerker',
  'Laugh-Out-Loud Comedy',
  'Cozy / Comfort Watch',
  'Epic / High-Scale',
  'Slow-Burn / Atmospheric',
  'Fast-Paced / Bingeable',
  'Nostalgic'
];

const NOISE_TAGS = new Set([
  'holiday',
  'christmas',
  'festive',
  'solo',
  'solo watch',
  'date night',
  'family night',
  'watched & loved',
  'royal rom-com',
  'festive rom-com',
  'slapstick',
  'warm',
  'witty',
  'edge-of-seat / tense',
  'edge-of-seat',
  'tense',
  'solo / late night',
  'solo / date night / family',
  'late night'
]);

const GENRE_ALIAS_MAP: Record<string, string[]> = {
  'action': ['Action & Adventure'],
  'adventure': ['Action & Adventure'],
  'action & thriller': ['Action & Adventure', 'Thriller & Mystery'],
  'thriller': ['Thriller & Mystery'],
  'mystery': ['Thriller & Mystery'],
  'crime': ['Crime & Detective'],
  'detective': ['Crime & Detective'],
  'fantasy': ['Fantasy & Mythology'],
  'mythology': ['Fantasy & Mythology'],
  'fantasy & family': ['Fantasy & Mythology', 'Family'],
  'comedy': ['Comedy & Satire'],
  'satire': ['Comedy & Satire'],
  'comedy & romance': ['Comedy & Satire', 'Romance'],
  'rom-com': ['Comedy & Satire', 'Romance'],
  'romcom': ['Comedy & Satire', 'Romance'],
  'drama & mystery': ['Drama', 'Thriller & Mystery'],
  'animation': ['Anime & Animation'],
  'anime': ['Anime & Animation'],
  'documentary': ['Documentary & True Crime'],
  'true crime': ['Documentary & True Crime'],
  'historical': ['Historical & Period'],
  'period': ['Historical & Period'],
  'biopic': ['Biopic & Sports'],
  'biography': ['Biopic & Sports'],
  'sports': ['Biopic & Sports'],
  'war': ['Indian Army & Historical War'],
  'book adapted': ['Book Adaptation'],
  'book adaption': ['Book Adaptation'],
  'novel adaptation': ['Book Adaptation'],
  'based on a book': ['Book Adaptation'],
  'literary adaptation': ['Book Adaptation'],
  'book to screen': ['Book Adaptation'],
  'book-to-screen': ['Book Adaptation'],
  'spy': ['Thriller & Mystery'],
  'espionage': ['Thriller & Mystery'],
  'spy / espionage': ['Thriller & Mystery']
};

const MOOD_ALIAS_MAP: Record<string, string> = {
  'feel-good': 'Light & Feel-Good',
  'feel good': 'Light & Feel-Good',
  'lighthearted': 'Light & Feel-Good',
  'light & feel-good': 'Light & Feel-Good',
  'romantic': 'Romantic / Heartwarming',
  'heartwarming': 'Romantic / Heartwarming',
  'romantic / heartwarming': 'Romantic / Heartwarming',
  'mind-bending': 'Mind-Bending / Smart',
  'smart': 'Mind-Bending / Smart',
  'dark': 'Dark & Gritty',
  'gritty': 'Dark & Gritty',
  'emotional': 'Emotional / Tearjerker',
  'tearjerker': 'Emotional / Tearjerker',
  'laugh-out-loud': 'Laugh-Out-Loud Comedy',
  'cozy': 'Cozy / Comfort Watch',
  'comfort watch': 'Cozy / Comfort Watch',
  'epic': 'Epic / High-Scale',
  'high-scale': 'Epic / High-Scale',
  'slow-burn': 'Slow-Burn / Atmospheric',
  'atmospheric': 'Slow-Burn / Atmospheric',
  'fast-paced': 'Fast-Paced / Bingeable',
  'bingeable': 'Fast-Paced / Bingeable',
  'gripping': 'Fast-Paced / Bingeable',
  'gripping & intense': 'Fast-Paced / Bingeable',
  'edge-of-the-seat': 'Fast-Paced / Bingeable',
  'nostalgic': 'Nostalgic'
};

export function normalizeGenresForDisplay(
  rawGenres: unknown,
  extraGenres: string[] = [],
  allowNew = false
): string[] {
  const approvedMap = new Map<string, string>();
  [...APPROVED_CORE_GENRES, ...(extraGenres || [])].forEach((g) => {
    const clean = String(g || '').trim();
    if (clean) approvedMap.set(clean.toLowerCase(), clean);
  });

  const rawList = Array.isArray(rawGenres)
    ? rawGenres
    : rawGenres
    ? String(rawGenres).split(',').map((s) => s.trim())
    : [];

  const out: string[] = [];
  const seen = new Set<string>();
  const push = (val: string) => {
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(val);
    }
  };

  for (const raw of rawList) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (NOISE_TAGS.has(low)) continue;
    if (approvedMap.has(low)) {
      push(approvedMap.get(low)!);
      continue;
    }
    if (GENRE_ALIAS_MAP[low]) {
      GENRE_ALIAS_MAP[low].forEach((mapped) => {
        if (approvedMap.has(mapped.toLowerCase())) push(approvedMap.get(mapped.toLowerCase())!);
      });
      continue;
    }
    if (allowNew) {
      push(clean);
    }
  }
  return out;
}

export function normalizeMoodsForDisplay(
  rawMood: unknown,
  extraMoods: string[] = [],
  allowNew = false
): string[] {
  const approvedMap = new Map<string, string>();
  [...APPROVED_CORE_MOODS, ...(extraMoods || [])].forEach((m) => {
    const clean = String(m || '').trim();
    if (clean) approvedMap.set(clean.toLowerCase(), clean);
  });

  const rawList: string[] = [];
  if (Array.isArray(rawMood)) {
    rawMood.forEach((m) => {
      String(m || '')
        .split(',')
        .forEach((part) => {
          const p = part.trim();
          if (p) rawList.push(p);
        });
    });
  } else if (rawMood) {
    String(rawMood)
      .split(',')
      .forEach((part) => {
        const p = part.trim();
        if (p) rawList.push(p);
      });
  }

  const out: string[] = [];
  const seen = new Set<string>();
  const push = (val: string) => {
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(val);
    }
  };

  for (const clean of rawList) {
    const low = clean.toLowerCase();
    if (NOISE_TAGS.has(low)) continue;
    if (approvedMap.has(low)) {
      push(approvedMap.get(low)!);
      continue;
    }
    if (MOOD_ALIAS_MAP[low] && approvedMap.has(MOOD_ALIAS_MAP[low].toLowerCase())) {
      push(approvedMap.get(MOOD_ALIAS_MAP[low].toLowerCase())!);
      continue;
    }
    if (allowNew) {
      push(clean);
    }
  }
  return out;
}


export function formatLanguagePill(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return 'English';
  const low = s.toLowerCase();
  // Clean common verbose forms into concise standardized format
  if (/^english\s*\(hindi audio\/subtitles/i.test(s) || /^english\s*\(hindi audio/i.test(s)) return 'English, Hindi';
  if (/^english\s*\(subtitles/i.test(s)) return 'English';
  if (/^norwegian\s*\/\s*english.*sub/i.test(s)) return 'Norwegian (English Sub)';
  if (/\(hindi dubbed\)/i.test(s)) return s.replace(/\(hindi dubbed\)/i, '(Hindi Dub)').trim();
  if (/\(subtitles on [a-z0-9 +]+\)/i.test(s)) {
    const base = s.replace(/\s*\(subtitles on [a-z0-9 +]+\)/i, '').trim();
    return base.toLowerCase() === 'english' || base.toLowerCase() === 'hindi' ? base : `${base} (English Sub)`;
  }
  if (low.includes(' on netflix') || low.includes(' on prime') || low.includes(' on hotstar')) {
    return s.replace(/\s*on\s+(netflix|prime video|jiohotstar|hotstar|apple tv\+)/gi, '').trim();
  }
  return s;
}

export function splitOttList(raw?: string): string[] {
  const s = String(raw || '').trim();
  if (!s) return [];
  const parts = s.split(/\s*[\/|,&+]\s*/).map((p) => p.trim()).filter(Boolean);
  return parts.length ? Array.from(new Set(parts)) : [s];
}

export function getDisplayOtt(ott?: string, language?: string): string {
  const rawOtt = String(ott || '').trim();
  const rawLang = String(language || '').trim();
  if (!rawOtt) return '';
  // For South Indian language titles, if language explicitly names the Hindi-dubbed OTT platform,
  // display ONLY the Hindi-dubbed platform(s) and hide original-language-only OTT pills.
  const isSouthLang = /\b(telugu|tamil|malayalam|kannada)\b/i.test(rawLang);
  if (isSouthLang) {
    const dubMatch = rawLang.match(/hindi\s*dub(?:bed)?\s*(?:on|via)\s*([^),;]+)/i);
    if (dubMatch && dubMatch[1]) {
      const dubPlatforms = splitOttList(dubMatch[1]).map((p) => {
        const low = p.toLowerCase();
        if (low === 'hotstar' || low === 'disney+ hotstar') return 'JioHotstar';
        if (low === 'amazon prime' || low === 'amazon prime video' || low === 'prime') return 'Prime Video';
        if (low === 'mx player') return 'Amazon MX Player';
        if (low === 'zee5') return 'ZEE5';
        if (low === 'sonyliv') return 'SonyLIV';
        return p.trim();
      });
      if (dubPlatforms.length > 0) {
        return Array.from(new Set(dubPlatforms)).join(' / ');
      }
    }
  }
  return rawOtt;
}
