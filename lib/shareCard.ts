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

function getOttCanvasStyle(ott?: string): { bg: string; border: string; color: string } {
  const s = String(ott || '').toLowerCase();
  if (s.includes('netflix')) return { bg: 'rgba(239, 68, 68, 0.14)', border: 'rgba(239, 68, 68, 0.50)', color: '#F87171' };
  if (s.includes('mx')) return { bg: 'rgba(34, 211, 238, 0.14)', border: 'rgba(34, 211, 238, 0.48)', color: '#67E8F9' };
  if (s.includes('prime')) return { bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.48)', color: '#7DD3FC' };
  if (s.includes('hotstar') || s.includes('jio')) return { bg: 'rgba(59, 130, 246, 0.14)', border: 'rgba(96, 165, 250, 0.48)', color: '#93C5FD' };
  if (s.includes('sony')) return { bg: 'rgba(168, 85, 247, 0.14)', border: 'rgba(192, 132, 252, 0.48)', color: '#D8B4FE' };
  if (s.includes('zee')) return { bg: 'rgba(217, 70, 239, 0.14)', border: 'rgba(232, 121, 249, 0.48)', color: '#F0ABFC' };
  if (s.includes('airtel') || s.includes('xstream')) return { bg: 'rgba(244, 63, 94, 0.14)', border: 'rgba(251, 113, 133, 0.48)', color: '#FDA4AF' };
  if (s.includes('apple')) return { bg: 'rgba(255, 255, 255, 0.10)', border: 'rgba(228, 228, 231, 0.42)', color: '#F4F4F5' };
  return { bg: 'rgba(230, 184, 79, 0.16)', border: 'rgba(230, 184, 79, 0.50)', color: '#F4D584' };
}

function drawArchitecturalFrame(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // Outer champagne hairline
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 44);
  ctx.strokeStyle = 'rgba(230, 184, 79, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner subtle double hairline
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 36);
  ctx.strokeStyle = 'rgba(230, 184, 79, 0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawBrandFooter(ctx: CanvasRenderingContext2D, logoImg: HTMLImageElement | null, W: number, H: number) {
  const cy = H - 88;
  const logoSize = 44;
  ctx.font = '700 22px "Playfair Display", Georgia, serif';
  const label = 'CINEMATE';
  const textW = ctx.measureText(label).width;
  const gap = 14;
  const totalW = (logoImg ? logoSize + gap : 0) + textW;
  const startX = (W - totalW) / 2;

  if (logoImg) {
    const lx = startX;
    const ly = cy - logoSize / 2;
    ctx.save();
    drawRoundedRect(ctx, lx, ly, logoSize, logoSize, 11);
    ctx.clip();
    ctx.drawImage(logoImg, lx, ly, logoSize, logoSize);
    ctx.restore();

    drawRoundedRect(ctx, lx, ly, logoSize, logoSize, 11);
    ctx.strokeStyle = 'rgba(230, 184, 79, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.fillStyle = '#E6B84F';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, startX + (logoImg ? logoSize + gap : 0), cy + 1);
  ctx.textBaseline = 'alphabetic';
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

  // 1. Deep velvet obsidian base
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#0C1013');
  bgGrad.addColorStop(0.5, '#080A0F');
  bgGrad.addColorStop(1, '#070D0B');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Load poster & A3 CM Crest in parallel
  const rawPoster = item.poster || '';
  const proxyUrl = rawPoster.startsWith('https://')
    ? `/api/poster?url=${encodeURIComponent(rawPoster)}`
    : rawPoster;
  const [posterImg, logoImg] = await Promise.all([
    proxyUrl ? loadImage(proxyUrl) : Promise.resolve(null),
    loadImage('/icon-192.png?v=a4')
  ]);

  // 2. Soft blurred poster ambient bleed at top
  if (posterImg) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.filter = 'blur(44px) saturate(1.3)';
    const scale = Math.max(W / posterImg.width, (H * 0.62) / posterImg.height);
    const dw = posterImg.width * scale;
    const dh = posterImg.height * scale;
    ctx.drawImage(posterImg, (W - dw) / 2, -60, dw, dh);
    ctx.restore();
  }

  // Champagne gold & subtle British Racing Emerald luxury ambient washes
  const orbGold = ctx.createRadialGradient(220, 140, 20, 220, 140, 580);
  orbGold.addColorStop(0, 'rgba(230, 184, 79, 0.18)');
  orbGold.addColorStop(1, 'rgba(230, 184, 79, 0)');
  ctx.fillStyle = orbGold;
  ctx.fillRect(0, 0, W, H);

  const orbEmerald = ctx.createRadialGradient(880, 1140, 20, 880, 1140, 560);
  orbEmerald.addColorStop(0, 'rgba(8, 56, 40, 0.34)');
  orbEmerald.addColorStop(1, 'rgba(8, 56, 40, 0)');
  ctx.fillStyle = orbEmerald;
  ctx.fillRect(0, 0, W, H);

  // Dark bottom fade for crisp editorial contrast
  const fade = ctx.createLinearGradient(0, 440, 0, H);
  fade.addColorStop(0, 'rgba(8, 10, 15, 0)');
  fade.addColorStop(0.52, 'rgba(8, 10, 15, 0.84)');
  fade.addColorStop(1, 'rgba(8, 10, 15, 0.96)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  // 3. Double architectural champagne hairline frame
  drawArchitecturalFrame(ctx, W, H);

  // Top eyebrow
  const isWatched = item.status === 'Watched';
  const eyebrow = isWatched ? 'WATCHED & LOVED' : 'CINEPHILE PICK';
  ctx.fillStyle = '#E6B84F';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(eyebrow, W / 2, 110);

  // 4. Centered framed 2:3 Poster
  const pw = 412;
  const ph = 618;
  const px = (W - pw) / 2;
  const py = 148;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 24;
  drawRoundedRect(ctx, px, py, pw, ph, 26);
  ctx.fillStyle = '#10131C';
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
  ctx.strokeStyle = 'rgba(230, 184, 79, 0.50)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 5. Editorial Serif Title + Year
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 52px "Playfair Display", Georgia, serif';
  ctx.textAlign = 'center';
  const titleText = item.year ? `${item.title} (${item.year})` : item.title;
  const titleLines = wrapLines(ctx, titleText, W - 160, 2);
  let curY = 842;
  for (const tl of titleLines) {
    ctx.fillText(tl, W / 2, curY);
    curY += 62;
  }

  // 6. Brand-Colored OTT Pill + Clean Metadata Pills
  const pills: Array<{ text: string; bg: string; border: string; color: string }> = [];
  if (item.ott) {
    const ottStyle = getOttCanvasStyle(item.ott);
    pills.push({
      text: `${item.ott} • ${item.ottTag || 'Included'}`,
      ...ottStyle
    });
  }
  pills.push({
    text: item.type === 'series' ? 'WEB SERIES' : 'MOVIE',
    bg: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(255, 255, 255, 0.16)',
    color: '#E4E4E7'
  });
  if (isWatched && Number(item.rating) > 0) {
    pills.push({
      text: `★ ${item.rating} / 5`,
      bg: 'rgba(230, 184, 79, 0.15)',
      border: 'rgba(230, 184, 79, 0.50)',
      color: '#F4D584'
    });
  } else if (item.runtime) {
    pills.push({
      text: item.runtime,
      bg: 'rgba(255, 255, 255, 0.06)',
      border: 'rgba(255, 255, 255, 0.16)',
      color: '#D4D4D8'
    });
  }

  ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
  const pillH = 46;
  const pillGap = 14;
  const pillWidths = pills.map((p) => ctx.measureText(p.text).width + 42);
  const totalW = pillWidths.reduce((a, b) => a + b, 0) + pillGap * (pills.length - 1);
  let pillX = (W - totalW) / 2;
  const pillY = curY - 12;

  pills.forEach((p, idx) => {
    const w = pillWidths[idx];
    drawRoundedRect(ctx, pillX, pillY, w, pillH, 23);
    ctx.fillStyle = p.bg;
    ctx.fill();
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.textAlign = 'center';
    ctx.fillText(p.text, pillX + w / 2, pillY + 30);
    pillX += w + pillGap;
  });

  // 7. Editorial Review or Plot Quote (2-3 lines)
  const quote = (item.userReview || item.hook || item.summary || '').trim();
  if (quote) {
    ctx.fillStyle = '#D4D4D8';
    ctx.font = '400 27px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const qLines = wrapLines(ctx, item.userReview ? `“${quote}”` : quote, W - 210, 3);
    let qY = pillY + 98;
    for (const ql of qLines) {
      ctx.fillText(ql, W / 2, qY);
      qY += 38;
    }
  }

  // 8. Bespoke Footer Signature: CM Crest + CINEMATE
  drawBrandFooter(ctx, logoImg, W, H);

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

  // Obsidian + subtle British Racing Emerald heritage base
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#091410');
  bgGrad.addColorStop(0.45, '#080A0F');
  bgGrad.addColorStop(1, '#0A0D12');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Warm champagne gold + deep emerald cinema ambient glow (zero violet AI orbs)
  const orbGold = ctx.createRadialGradient(540, 140, 20, 540, 140, 620);
  orbGold.addColorStop(0, 'rgba(230, 184, 79, 0.20)');
  orbGold.addColorStop(1, 'rgba(230, 184, 79, 0)');
  ctx.fillStyle = orbGold;
  ctx.fillRect(0, 0, W, H);

  const orbEmerald = ctx.createRadialGradient(180, 1080, 20, 180, 1080, 560);
  orbEmerald.addColorStop(0, 'rgba(8, 60, 42, 0.36)');
  orbEmerald.addColorStop(1, 'rgba(8, 60, 42, 0)');
  ctx.fillStyle = orbEmerald;
  ctx.fillRect(0, 0, W, H);

  // Load A3 CM crest + Crown Jewel poster in parallel
  const crownPosterUrl = data.crownJewel?.poster
    ? data.crownJewel.poster.startsWith('https://')
      ? `/api/poster?url=${encodeURIComponent(data.crownJewel.poster)}`
      : data.crownJewel.poster
    : '';
  const [logoImg, posterImg, frameImg, dnaEmblemImg] = await Promise.all([
    loadImage('/icon-192.png?v=a4'),
    crownPosterUrl ? loadImage(crownPosterUrl) : Promise.resolve(null),
    loadImage('/wrapped-frame.jpg'),
    loadImage('/emblem-dna.png')
  ]);

  if (frameImg) {
    ctx.drawImage(frameImg, 0, 0, W, H);
  } else {
    drawArchitecturalFrame(ctx, W, H);
  }

  if (dnaEmblemImg) {
    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.drawImage(dnaEmblemImg, W / 2 - 28, 42, 56, 56);
    ctx.restore();
  }

  // Top Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#E6B84F';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('CINEMATE WRAPPED  •  TASTE DNA', W / 2, 124);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 56px "Playfair Display", Georgia, serif';
  ctx.fillText(data.personaTitle, W / 2, 188);

  ctx.fillStyle = '#D4D4D8';
  ctx.font = '400 25px "Plus Jakarta Sans", system-ui, sans-serif';
  const tagLines = wrapLines(ctx, data.personaTagline, W - 200, 2);
  let ty = 236;
  for (const l of tagLines) {
    ctx.fillText(l, W / 2, ty);
    ty += 34;
  }

  // Crown Jewel Poster
  if (posterImg && data.crownJewel) {
    const pw = 276;
    const ph = 414;
    const px = (W - pw) / 2;
    const py = 308;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 20;
    drawRoundedRect(ctx, px, py, pw, ph, 22);
    ctx.fillStyle = '#10131C';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, px, py, pw, ph, 22);
    ctx.clip();
    const s = Math.max(pw / posterImg.width, ph / posterImg.height);
    ctx.drawImage(
      posterImg,
      px + (pw - posterImg.width * s) / 2,
      py + (ph - posterImg.height * s) / 2,
      posterImg.width * s,
      posterImg.height * s
    );
    ctx.restore();

    drawRoundedRect(ctx, px, py, pw, ph, 22);
    ctx.strokeStyle = 'rgba(230, 184, 79, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#F4D584';
    ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`★ CROWN JEWEL: ${data.crownJewel.title.toUpperCase()}`, W / 2, 766);
  }

  // 4-Stat Luxury Glass Grid (with brand-colored Top OTT!)
  const topOttStyle = getOttCanvasStyle(data.topOtt);
  const stats = [
    { label: 'WATCHED', value: `${data.totalTitles}`, color: '#FFFFFF' },
    { label: 'EST. HOURS', value: `${data.estHours}h`, color: '#F4D584' },
    { label: 'AVG RATING', value: `★ ${data.avgRating}`, color: '#6EE7B7' },
    { label: 'TOP OTT', value: data.topOtt || 'Multi-OTT', color: topOttStyle.color }
  ];
  const boxW = 424;
  const boxH = 128;
  const gap = 24;
  const startX = (W - (boxW * 2 + gap)) / 2;
  const startY = 816;

  stats.forEach((st, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = startX + col * (boxW + gap);
    const by = startY + row * (boxH + gap);
    drawRoundedRect(ctx, bx, by, boxW, boxH, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = i === 3 ? topOttStyle.border : 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(st.label, bx + boxW / 2, by + 46);

    ctx.fillStyle = st.color;
    ctx.font = '700 40px "Playfair Display", Georgia, serif';
    ctx.fillText(st.value.slice(0, 16), bx + boxW / 2, by + 98);
  });

  // Signature Genres Pills
  if (data.topGenres.length) {
    ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
    const gPills = data.topGenres.slice(0, 3);
    const gWidths = gPills.map((g) => ctx.measureText(g).width + 44);
    const gGap = 14;
    const gTotal = gWidths.reduce((a, b) => a + b, 0) + gGap * (gPills.length - 1);
    let gx = (W - gTotal) / 2;
    const gy = 1138;
    gPills.forEach((g, idx) => {
      const w = gWidths[idx];
      drawRoundedRect(ctx, gx, gy, w, 44, 22);
      ctx.fillStyle = 'rgba(230, 184, 79, 0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(230, 184, 79, 0.34)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#F4D584';
      ctx.textAlign = 'center';
      ctx.fillText(g, gx + w / 2, gy + 29);
      gx += w + gGap;
    });
  }

  // Bespoke Footer Signature: CM Crest + CINEMATE
  drawBrandFooter(ctx, logoImg, W, H);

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
