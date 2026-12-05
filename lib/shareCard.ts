import type { WatchlistItem } from './types';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/[.,;:\s]*$/, '') + '…';
  }
  return lines;
}

export async function generateAndShareCard(
  item: WatchlistItem,
  onStatus?: (msg: string) => void
): Promise<void> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Deep midnight-obsidian base
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#0D101B');
  bgGrad.addColorStop(0.55, '#090B12');
  bgGrad.addColorStop(1, '#0F0C16');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Load poster via same-origin CORS proxy so canvas stays clean
  const rawPoster = item.poster || '';
  const proxyUrl = rawPoster.startsWith('https://')
    ? `/api/poster?url=${encodeURIComponent(rawPoster)}`
    : rawPoster;
  const posterImg = proxyUrl ? await loadImage(proxyUrl) : null;

  // 2. Soft blurred poster ambient bleed at top
  if (posterImg) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.filter = 'blur(42px) saturate(1.35)';
    const scale = Math.max(W / posterImg.width, (H * 0.65) / posterImg.height);
    const dw = posterImg.width * scale;
    const dh = posterImg.height * scale;
    ctx.drawImage(posterImg, (W - dw) / 2, -60, dw, dh);
    ctx.restore();
  }

  // Champagne & Indigo cinema ambient orbs
  const orb1 = ctx.createRadialGradient(200, 140, 20, 200, 140, 560);
  orb1.addColorStop(0, 'rgba(230, 184, 79, 0.20)');
  orb1.addColorStop(1, 'rgba(230, 184, 79, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, W, H);

  const orb2 = ctx.createRadialGradient(900, 480, 20, 900, 480, 520);
  orb2.addColorStop(0, 'rgba(99, 102, 241, 0.16)');
  orb2.addColorStop(1, 'rgba(99, 102, 241, 0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, W, H);

  // Dark bottom fade for crisp text contrast
  const fade = ctx.createLinearGradient(0, 420, 0, H);
  fade.addColorStop(0, 'rgba(9, 11, 18, 0)');
  fade.addColorStop(0.55, 'rgba(9, 11, 18, 0.82)');
  fade.addColorStop(1, 'rgba(9, 11, 18, 0.96)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  // 3. Architectural champagne hairline frame
  drawRoundedRect(ctx, 42, 42, W - 84, H - 84, 42);
  ctx.strokeStyle = 'rgba(230, 184, 79, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top eyebrow
  const isWatched = item.status === 'Watched';
  const eyebrow = isWatched ? 'CINEMATE  •  WATCHED & LOVED' : 'CINEMATE  •  CURATED PICK';
  ctx.fillStyle = '#E6B84F';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(eyebrow, W / 2, 112);

  // 4. Centered framed 2:3 Poster
  const pw = 420;
  const ph = 630;
  const px = (W - pw) / 2;
  const py = 154;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 22;
  drawRoundedRect(ctx, px, py, pw, ph, 26);
  ctx.fillStyle = '#121521';
  ctx.fill();
  ctx.restore();

  if (posterImg) {
    ctx.save();
    drawRoundedRect(ctx, px, py, pw, ph, 26);
    ctx.clip();
    const s = Math.max(pw / posterImg.width, ph / posterImg.height);
    const sw = posterImg.width * s;
    const sh = posterImg.height * s;
    ctx.drawImage(posterImg, px + (pw - sw) / 2, py + (ph - sh) / 2, sw, sh);
    ctx.restore();
  }

  drawRoundedRect(ctx, px, py, pw, ph, 26);
  ctx.strokeStyle = 'rgba(230, 184, 79, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 5. Title + Year
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 54px "Playfair Display", Georgia, serif';
  const titleText = item.year ? `${item.title} (${item.year})` : item.title;
  const titleLines = wrapLines(ctx, titleText, W - 160, 2);
  let curY = 862;
  for (const tl of titleLines) {
    ctx.fillText(tl, W / 2, curY);
    curY += 64;
  }

  // 6. Metadata pills (OTT • Format • Rating)
  const pills: Array<{ text: string; bg: string; border: string; color: string }> = [];
  if (item.ott) {
    pills.push({
      text: `${item.ott} • ${item.ottTag || 'Included'}`,
      bg: 'rgba(230, 184, 79, 0.16)',
      border: 'rgba(230, 184, 79, 0.5)',
      color: '#F4D584'
    });
  }
  pills.push({
    text: item.type === 'series' ? 'WEB SERIES' : 'MOVIE',
    bg: 'rgba(255, 255, 255, 0.08)',
    border: 'rgba(255, 255, 255, 0.2)',
    color: '#E4E4E7'
  });
  if (isWatched && Number(item.rating) > 0) {
    pills.push({
      text: `★ ${item.rating} / 5`,
      bg: 'rgba(16, 185, 129, 0.18)',
      border: 'rgba(16, 185, 129, 0.5)',
      color: '#6EE7B7'
    });
  } else if (item.runtime) {
    pills.push({
      text: item.runtime,
      bg: 'rgba(139, 92, 246, 0.16)',
      border: 'rgba(139, 92, 246, 0.45)',
      color: '#DDD6FE'
    });
  }

  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  const pillH = 48;
  const pillGap = 16;
  const pillWidths = pills.map((p) => ctx.measureText(p.text).width + 44);
  const totalW = pillWidths.reduce((a, b) => a + b, 0) + pillGap * (pills.length - 1);
  let pillX = (W - totalW) / 2;
  const pillY = curY - 10;

  pills.forEach((p, idx) => {
    const w = pillWidths[idx];
    drawRoundedRect(ctx, pillX, pillY, w, pillH, 24);
    ctx.fillStyle = p.bg;
    ctx.fill();
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.textAlign = 'center';
    ctx.fillText(p.text, pillX + w / 2, pillY + 31);
    pillX += w + pillGap;
  });

  // 7. User review or Plot hook
  const quote = (item.userReview || item.hook || item.summary || '').trim();
  if (quote) {
    ctx.fillStyle = '#D4D4D8';
    ctx.font = '400 28px "Plus Jakarta Sans", system-ui, sans-serif';
    const qLines = wrapLines(ctx, item.userReview ? `“${quote}”` : quote, W - 200, 3);
    let qY = pillY + 102;
    for (const ql of qLines) {
      ctx.fillText(ql, W / 2, qY);
      qY += 40;
    }
  }

  // 8. Footer signature
  ctx.fillStyle = 'rgba(230, 184, 79, 0.65)';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('CINEMATE  •  PERSONAL OTT CURATOR', W / 2, H - 82);

  // Convert to PNG Blob and trigger Native Web Share or Download
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) return;

  const safeSlug = (item.title || 'cinemate-pick').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const filename = `cinemate-${safeSlug}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: `${item.title} — CineMate`,
        text: `${item.title}${item.year ? ` (${item.year})` : ''} • Streaming on ${item.ott || 'OTT'}`
      });
      onStatus?.('Share Card ready!');
      return;
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  onStatus?.('Saved luxury Share Card PNG!');
}

export interface WrappedSummary {
  totalTitles: number;
  moviesCount: number;
  seriesCount: number;
  estHours: number;
  avgRating: string;
  topOtt: string;
  topGenres: string[];
  personaTitle: string;
  personaTagline: string;
  crownJewel: WatchlistItem | null;
}

export async function generateAndShareWrappedCard(
  data: WrappedSummary,
  onStatus?: (msg: string) => void
): Promise<void> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Midnight-obsidian luxury gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0F1220');
  bgGrad.addColorStop(0.5, '#090B12');
  bgGrad.addColorStop(1, '#120E19');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Ambient champagne + violet cinema orbs
  const orb1 = ctx.createRadialGradient(220, 180, 20, 220, 180, 620);
  orb1.addColorStop(0, 'rgba(230, 184, 79, 0.24)');
  orb1.addColorStop(1, 'rgba(230, 184, 79, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, W, H);

  const orb2 = ctx.createRadialGradient(880, 960, 20, 880, 960, 560);
  orb2.addColorStop(0, 'rgba(139, 92, 246, 0.18)');
  orb2.addColorStop(1, 'rgba(139, 92, 246, 0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, W, H);

  // Champagne hairline border
  drawRoundedRect(ctx, 42, 42, W - 84, H - 84, 42);
  ctx.strokeStyle = 'rgba(230, 184, 79, 0.34)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#E6B84F';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('CINEMATE WRAPPED  •  TASTE DNA', W / 2, 118);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 58px "Playfair Display", Georgia, serif';
  ctx.fillText(data.personaTitle, W / 2, 196);

  ctx.fillStyle = '#D4D4D8';
  ctx.font = '400 26px "Plus Jakarta Sans", system-ui, sans-serif';
  const tagLines = wrapLines(ctx, data.personaTagline, W - 180, 2);
  let ty = 246;
  for (const l of tagLines) {
    ctx.fillText(l, W / 2, ty);
    ty += 36;
  }

  // Crown Jewel Poster
  if (data.crownJewel?.poster) {
    const proxyUrl = data.crownJewel.poster.startsWith('https://')
      ? `/api/poster?url=${encodeURIComponent(data.crownJewel.poster)}`
      : data.crownJewel.poster;
    const posterImg = await loadImage(proxyUrl);
    if (posterImg) {
      const pw = 290;
      const ph = 435;
      const px = (W - pw) / 2;
      const py = 320;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 18;
      drawRoundedRect(ctx, px, py, pw, ph, 22);
      ctx.fillStyle = '#121521';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, px, py, pw, ph, 22);
      ctx.clip();
      const s = Math.max(pw / posterImg.width, ph / posterImg.height);
      ctx.drawImage(posterImg, px + (pw - posterImg.width * s) / 2, py + (ph - posterImg.height * s) / 2, posterImg.width * s, posterImg.height * s);
      ctx.restore();

      drawRoundedRect(ctx, px, py, pw, ph, 22);
      ctx.strokeStyle = 'rgba(230, 184, 79, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#F4D584';
      ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`★ CROWN JEWEL: ${data.crownJewel.title.toUpperCase()}`, W / 2, 798);
    }
  }

  // 4-Stat Luxury Glass Grid
  const stats = [
    { label: 'WATCHED', value: `${data.totalTitles}` },
    { label: 'EST. HOURS', value: `${data.estHours}h` },
    { label: 'AVG RATING', value: `★ ${data.avgRating}` },
    { label: 'TOP OTT', value: data.topOtt || 'Multi-OTT' }
  ];
  const boxW = 420;
  const boxH = 132;
  const gap = 28;
  const startX = (W - (boxW * 2 + gap)) / 2;
  const startY = 852;

  stats.forEach((st, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = startX + col * (boxW + gap);
    const by = startY + row * (boxH + gap);
    drawRoundedRect(ctx, bx, by, boxW, boxH, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(st.label, bx + boxW / 2, by + 48);

    ctx.fillStyle = i === 2 ? '#F4D584' : '#FFFFFF';
    ctx.font = '700 42px "Playfair Display", Georgia, serif';
    ctx.fillText(st.value.slice(0, 16), bx + boxW / 2, by + 102);
  });

  // Top Genres line
  if (data.topGenres.length) {
    ctx.fillStyle = '#E6B84F';
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`SIGNATURE GENRES:  ${data.topGenres.join('  •  ').toUpperCase()}`, W / 2, 1200);
  }

  ctx.fillStyle = 'rgba(230, 184, 79, 0.65)';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('CINEMATE  •  PERSONAL OTT CURATOR', W / 2, H - 82);

  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) return;

  const file = new File([blob], 'cinemate-wrapped.png', { type: 'image/png' });
  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'My CineMate Wrapped',
        text: `${data.personaTitle} • ${data.totalTitles} titles watched (${data.estHours}h) on CineMate`
      });
      onStatus?.('Wrapped Card shared!');
      return;
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cinemate-wrapped.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  onStatus?.('Saved CineMate Wrapped PNG!');
}
