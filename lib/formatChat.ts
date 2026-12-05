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
  if (l.includes('plot') || l.includes('summary') || l.includes('synopsis')) return { kind: 'plot' as const };
  if (l.includes('where to watch') || l.includes('ott') || l.includes('platform') || l.includes('stream')) {
    return { kind: 'badge' as const, pill: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300', val: 'text-emerald-100 font-medium' };
  }
  if (l.includes('genre') || l.includes('mood')) {
    return { kind: 'badge' as const, pill: 'border-amber-400/35 bg-amber-400/15 text-amber-200', val: 'text-zinc-200' };
  }
  if (l.includes('language') || l.includes('audio') || l.includes('dub')) {
    return { kind: 'badge' as const, pill: 'border-sky-400/35 bg-sky-400/15 text-sky-300', val: 'text-zinc-200' };
  }
  if (l.includes('runtime') || l.includes('season') || l.includes('episode')) {
    return { kind: 'badge' as const, pill: 'border-violet-400/35 bg-violet-400/15 text-violet-300', val: 'text-zinc-200' };
  }
  if (l.includes('binge') || l.includes('pacing')) {
    return { kind: 'badge' as const, pill: 'border-cyan-400/35 bg-cyan-400/15 text-cyan-300', val: 'text-zinc-200' };
  }
  if (l.includes('watch order') || l.includes('sequel') || l.includes('franchise')) {
    return { kind: 'badge' as const, pill: 'border-indigo-400/35 bg-indigo-400/15 text-indigo-300', val: 'text-zinc-200' };
  }
  return { kind: 'badge' as const, pill: 'border-gold/30 bg-gold/10 text-gold', val: 'text-zinc-200' };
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
  if (source === 'watchlist' && diffDays < -2) return null;
  if (diffDays > 45) return null;
  if (diffDays <= 0) {
    return { badge: 'Streaming Now', tone: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' };
  }
  return { badge: `Releases in ${diffDays}d`, tone: 'border-gold/40 bg-gold/15 text-gold' };
}
