'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Paperclip,
  Send,
  Trash2,
  Play,
  Sparkles,
  Check,
  Lock,
  X,
  BookmarkPlus,
  BookmarkCheck,
  Plus,
  Clock,
  Eye,
  Heart,
  Star,
  Mic,
  Square,
  Volume2,
  Headphones,
  Search,
  Flame
} from 'lucide-react';
import type { ChatMessage, ProfileMemory, RecommendedItem, WatchlistItem } from '@/lib/types';
import { GoatCrestIcon } from '@/components/GoatCrestIcon';
import { GUEST_CHAT_SHOWCASE } from '@/lib/guestShowcase';
import { FALLBACK_POSTER } from '@/lib/seed';
import { SmartPosterImg } from './LuxuryPosterFallback';
import {formatChatReplyHtml, ottBadgeClass, normalizeGenresForDisplay, normalizeMoodsForDisplay} from '@/lib/formatChat';

interface PendingMedia {
  name: string;
  mimeType: string;
  dataBase64: string;
  sourceVideo?: string;
}

const MAX_DIRECT_VIDEO_BYTES = 3 * 1024 * 1024; // 3 MB raw (~4 MB base64, safely under Vercel 4.5 MB limit)
const MAX_MEDIA_ITEMS = 12;
const MAX_TOTAL_BASE64_CHARS = 3_400_000; // ~2.55 MB binary / ~3.4 MB JSON safety ceiling

function summarizeAttachments(files: PendingMedia[]): string {
  const videoCounts = new Map<string, number>();
  const singles: string[] = [];
  for (const m of files) {
    if (m.sourceVideo) {
      videoCounts.set(m.sourceVideo, (videoCounts.get(m.sourceVideo) || 0) + 1);
    } else {
      singles.push(m.name);
    }
  }
  const parts: string[] = [];
  videoCounts.forEach((cnt, vName) => {
    parts.push(`${vName} (${cnt} keyframes)`);
  });
  parts.push(...singles);
  return parts.join(', ');
}

async function extractVideoKeyframes(file: File, maxFrames = 10): Promise<PendingMedia[]> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let settled = false;

    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {}
      URL.revokeObjectURL(url);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const timer = window.setTimeout(() => {
      fail(new Error('Video decoding timed out'));
    }, 20000);

    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    video.onerror = () => {
      window.clearTimeout(timer);
      fail(new Error('Unsupported video format in this browser'));
    };

    video.onloadedmetadata = async () => {
      try {
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
        const idealCount = dur <= 12 ? 6 : dur <= 30 ? 8 : 10;
        const count = Math.max(1, Math.min(maxFrames, idealCount));
        const vw = video.videoWidth || 720;
        const vh = video.videoHeight || 1280;
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(vw, vh));
        const cw = Math.max(1, Math.round(vw * scale));
        const ch = Math.max(1, Math.round(vh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');

        const timestamps: number[] = [];
        if (count === 1) {
          timestamps.push(Math.min(dur * 0.5, Math.max(0, dur - 0.1)));
        } else {
          const startT = Math.min(0.4, dur * 0.05);
          const endT = Math.max(startT + 0.1, dur * 0.95);
          for (let i = 0; i < count; i++) {
            timestamps.push(startT + ((endT - startT) * i) / (count - 1));
          }
        }

        const frames: PendingMedia[] = [];
        for (let i = 0; i < timestamps.length; i++) {
          const targetT = Math.min(Math.max(0, timestamps[i]), Math.max(0, dur - 0.05));
          await new Promise<void>((resSeek) => {
            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              resSeek();
            };
            video.addEventListener('seeked', onSeeked);
            try {
              video.currentTime = targetT;
            } catch {
              video.removeEventListener('seeked', onSeeked);
              resSeek();
            }
            window.setTimeout(() => {
              video.removeEventListener('seeked', onSeeked);
              resSeek();
            }, 1800);
          });
          ctx.drawImage(video, 0, 0, cw, ch);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          if (b64) {
            frames.push({
              name: `${file.name} (frame ${i + 1}/${timestamps.length})`,
              mimeType: 'image/jpeg',
              dataBase64: b64,
              sourceVideo: file.name
            });
          }
        }

        window.clearTimeout(timer);
        if (!settled) {
          settled = true;
          cleanup();
          if (!frames.length) reject(new Error('Could not extract frames from video'));
          else resolve(frames);
        }
      } catch (err: any) {
        window.clearTimeout(timer);
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    };

    video.src = url;
  });
}

async function compressMediaFile(file: File): Promise<PendingMedia> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || '');
        resolve({
          name: file.name,
          mimeType: file.type || 'video/mp4',
          dataBase64: s.includes(',') ? s.split(',')[1] : s
        });
      };
      r.onerror = reject;
      r.readAsDataURL(file);
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 1080;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d')?.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', 0.8);
      resolve({ name: file.name, mimeType: 'image/jpeg', dataBase64: dataUrl.split(',')[1] });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}

export default function CuratorChat({
  chatHistory,
  watchlist,
  profileMemory,
  pendingPrompt,
  onClearPendingPrompt,
  onChatSuccess,
  onClearChat,
  onAddRec,
  onRemoveFromWatchlist,
  onMarkWatched,
  onToggleFavourite,
  onOpenTrailer,
  showToast,
  sharedIncoming,
  onClearSharedIncoming,
  chatLocked,
  guestPreview = false,
  unlockedPin,
  onRequestUnlock
}: {
  chatHistory: ChatMessage[];
  watchlist: WatchlistItem[];
  profileMemory: ProfileMemory;
  pendingPrompt: string;
  onClearPendingPrompt: () => void;
  onChatSuccess: (data: any, userText: string) => void;
  onClearChat: () => void;
  onAddRec: (
    rec: RecommendedItem,
    section: 'active' | 'future',
    seasonOpts?: {
      selectedSeasons?: number[];
      totalSeasons?: number;
      parentItem?: RecommendedItem;
      partLabel?: string;
      partTitle?: string;
    }
  ) => void;
  onRemoveFromWatchlist: (item: WatchlistItem, partOpts?: { partLabel?: string; partTitle?: string }) => void;
  onMarkWatched: (
    rec: RecommendedItem,
    rating: number,
    seasonOpts?: { watchedSeasons?: number[]; totalSeasons?: number; partIndex?: number; partLabel?: string; isMasterpiece?: boolean }
  ) => void;
  onToggleFavourite: (rec: RecommendedItem) => void;
  onOpenTrailer: (t: { title: string; year?: string; type?: string; key?: string }) => void;
  showToast: (msg: string) => void;
  sharedIncoming?: { text?: string; files?: File[] } | null;
  onClearSharedIncoming?: () => void;
  chatLocked?: boolean;
  guestPreview?: boolean;
  unlockedPin?: string;
  onRequestUnlock?: () => void;
}) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [activeDemoId, setActiveDemoId] = useState<string | null>(null);
  const [ratingPickerKey, setRatingPickerKey] = useState<string | null>(null);
  const [addPickerKey, setAddPickerKey] = useState<string | null>(null);
  const [seasonCountMap, setSeasonCountMap] = useState<Record<string, number>>({});
  const [seasonLoadingKey, setSeasonLoadingKey] = useState<string | null>(null);
  const [selectedSeasons, setSelectedSeasons] = useState<number[]>([]);
  const [mediaList, setMediaList] = useState<PendingMedia[]>([]);
  const [streamingUserText, setStreamingUserText] = useState('');
  const [streamingReply, setStreamingReply] = useState('');

  const parseSeasonCountLocal = (r: RecommendedItem): number => {
    if (r.type !== 'series') return 1;
    const blob = `${r.runtime || ''} ${r.summary || ''} ${r.finalBossReason || ''}`;
    const m = blob.match(/(\d+)\s*seasons?/i);
    return m ? Math.min(20, Math.max(1, Number(m[1]))) : 0;
  };

  const resolveSeasonCount = async (cardKey: string, r: RecommendedItem): Promise<number> => {
    if (r.type !== 'series') return 1;
    if (seasonCountMap[cardKey] !== undefined) return seasonCountMap[cardKey];
    const local = parseSeasonCountLocal(r);
    if (local >= 2) {
      setSeasonCountMap((prev) => ({ ...prev, [cardKey]: local }));
      return local;
    }
    setSeasonLoadingKey(cardKey);
    try {
      const qs = new URLSearchParams({ action: 'details', title: r.title, year: r.year || '', type: 'series' });
      const res = await fetch(`/api/state?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      const sStr = String(data?.details?.seasons || '');
      const m = sStr.match(/(\d+)\s*season/i);
      const count = m ? Math.min(20, Math.max(1, Number(m[1]))) : 1;
      setSeasonCountMap((prev) => ({ ...prev, [cardKey]: count }));
      return count;
    } catch {
      setSeasonCountMap((prev) => ({ ...prev, [cardKey]: 1 }));
      return 1;
    } finally {
      setSeasonLoadingKey((cur) => (cur === cardKey ? null : cur));
    }
  };

  const handleOpenWatchedPicker = async (cardKey: string, r: RecommendedItem) => {
    if (ratingPickerKey === cardKey) {
      setRatingPickerKey(null);
      return;
    }
    setAddPickerKey(null);
    setRatingPickerKey(cardKey);
    const count = await resolveSeasonCount(cardKey, r);
    if (count >= 2) {
      setSelectedSeasons(Array.from({ length: count }, (_, i) => i + 1));
    } else {
      setSelectedSeasons([]);
    }
  };

  const handleOpenAddPicker = async (
    cardKey: string,
    r: RecommendedItem,
    existingSaved?: WatchlistItem | null,
    partOpts?: { partLabel?: string; partTitle?: string }
  ) => {
    if (existingSaved) {
      setAddPickerKey(null);
      onRemoveFromWatchlist(existingSaved, partOpts);
      return;
    }
    if (addPickerKey === cardKey) {
      setAddPickerKey(null);
      return;
    }
    setRatingPickerKey(null);
    if (r.type === 'series') {
      const count = await resolveSeasonCount(cardKey, r);
      setSelectedSeasons(count >= 2 ? Array.from({ length: count }, (_, i) => i + 1) : []);
    } else {
      setSelectedSeasons([]);
    }
    setAddPickerKey(cardKey);
  };

  const toggleSeasonNum = (n: number) => {
    setSelectedSeasons((prev) =>
      prev.includes(n) ? (prev.length > 1 ? prev.filter((x) => x !== n) : prev) : [...prev, n].sort((a, b) => a - b)
    );
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [couchMode, setCouchMode] = useState(false);
  const [recording, setRecording] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const chatAudioRef = useRef<HTMLAudioElement | null>(null);
  const [cardSlideMap, setCardSlideMap] = useState<Record<string, number>>({});
  const cardTouchRef = useRef<Record<string, { x: number; y: number }>>({});

  const speakText = async (text: string, msgIdx: number | null = null) => {
    const clean = String(text || '').replace(/[*#_`]/g, '').trim();
    if (!clean) return;
    if (msgIdx !== null && speakingIdx === msgIdx && chatAudioRef.current) {
      chatAudioRef.current.pause();
      setSpeakingIdx(null);
      return;
    }
    setSpeakingIdx(msgIdx);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ttsSpeak',
          text: clean.slice(0, 1800),
          style: 'warm, conversational cinema concierge'
        })
      });
      const d = await res.json();
      if (d?.ok && d.audioBase64) {
        const src = `data:${d.mimeType || 'audio/wav'};base64,${d.audioBase64}`;
        if (!chatAudioRef.current) chatAudioRef.current = new Audio(src);
        else chatAudioRef.current.src = src;
        chatAudioRef.current.onended = () => setSpeakingIdx(null);
        await chatAudioRef.current.play();
      } else {
        setSpeakingIdx(null);
        showToast(d?.error || 'Could not speak reply right now.');
      }
    } catch {
      setSpeakingIdx(null);
    }
  };

  const toggleVoiceRecord = async () => {
    if (recording && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      audioChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mime });
        const reader = new FileReader();
        reader.onload = () => {
          const resStr = String(reader.result || '');
          const b64 = resStr.includes(',') ? resStr.split(',')[1] : resStr;
          if (b64) {
            void sendChat(input.trim(), [
              {
                name: mime.includes('mp4') ? 'voice-note.m4a' : 'voice-note.webm',
                mimeType: mime,
                dataBase64: b64
              }
            ]);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      showToast('Microphone access is needed for Voice Notes.');
    }
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatHistory, sending, streamingReply]);

  useEffect(() => {
    if (pendingPrompt) {
      setInput(pendingPrompt);
      onClearPendingPrompt();
      void sendChat(pendingPrompt, []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  useEffect(() => {
    if (!sharedIncoming) return;
    let cancelled = false;
    (async () => {
      if (sharedIncoming.text) {
        setInput((prev) => (prev ? `${prev}\n${sharedIncoming.text}` : sharedIncoming.text || ''));
      }
      if (sharedIncoming.files && sharedIncoming.files.length > 0) {
        const next = await prepareMediaFiles(sharedIncoming.files);
        if (!cancelled && next.length) {
          setMediaList((prev) => [...prev, ...next].slice(0, MAX_MEDIA_ITEMS));
        }
      }
      if (!cancelled) {
        showToast('Shared content loaded in Chat ✨ — tap Send!');
        onClearSharedIncoming?.();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedIncoming]);

  const prepareMediaFiles = async (rawFiles: File[]): Promise<PendingMedia[]> => {
    const files = rawFiles.slice(0, 10);
    const next: PendingMedia[] = [];
    let totalB64 = 0;

    for (const f of files) {
      if (next.length >= MAX_MEDIA_ITEMS) break;
      const isImage = f.type.startsWith('image/');
      const isVideo = f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name);

      if (!isImage && isVideo && f.size > MAX_DIRECT_VIDEO_BYTES) {
        showToast(`Extracting keyframes from ${f.name}…`);
        try {
          const remainingSlots = Math.max(1, MAX_MEDIA_ITEMS - next.length);
          const frames = await extractVideoKeyframes(f, Math.min(10, remainingSlots));
          let added = 0;
          for (const fr of frames) {
            if (next.length >= MAX_MEDIA_ITEMS) break;
            if (totalB64 + fr.dataBase64.length > MAX_TOTAL_BASE64_CHARS) break;
            next.push(fr);
            totalB64 += fr.dataBase64.length;
            added++;
          }
          if (added > 0) {
            showToast(`Extracted ${added} keyframes from ${f.name} ✨`);
          } else {
            showToast(`Could not fit keyframes from ${f.name} — try fewer files.`);
          }
        } catch {
          showToast(`Could not decode ${f.name} in this browser — try screenshots instead.`);
        }
        continue;
      }

      if (!isImage && !isVideo && f.size > MAX_DIRECT_VIDEO_BYTES) {
        showToast(`Skipped ${f.name} (unsupported file over 3 MB).`);
        continue;
      }

      try {
        const item = await compressMediaFile(f);
        if (totalB64 + item.dataBase64.length > MAX_TOTAL_BASE64_CHARS) {
          showToast(`Payload cap reached — skipped ${f.name}.`);
          continue;
        }
        next.push(item);
        totalB64 += item.dataBase64.length;
      } catch {}
    }
    return next;
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const next = await prepareMediaFiles(files);
    if (next.length) setMediaList(next);
  };

  const sendChat = async (customText?: string, customMedia?: PendingMedia[]) => {
    if (chatLocked || !unlockedPin) {
      showToast('Unlock with your PIN to chat with CineMate.');
      onRequestUnlock?.();
      return;
    }
    const msg = (customText !== undefined ? customText : input).trim();
    const files = customMedia !== undefined ? customMedia : mediaList;
    if (!msg && !files.length) return;
    if (sending) return;

    const label = files.length
      ? `${msg}${msg ? '\n' : ''}[Attached: ${summarizeAttachments(files)}]`
      : msg;

    setInput('');
    setMediaList([]);
    if (fileRef.current) fileRef.current.value = '';
    setSending(true);
    setStreamingUserText(label);
    setStreamingReply('');

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cinemate-pin': unlockedPin
        },
        body: JSON.stringify({
          message: msg,
          history: chatHistory.slice(-10).map((m) => ({ role: m.role, text: m.text })),
          mediaList: files,
          stream: true
        })
      });

      const ctype = res.headers.get('content-type') || '';
      if (!res.ok || !ctype.includes('text/event-stream') || !res.body) {
        const rawText = await res.text();
        let data: any = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }
        if (!res.ok || !data?.ok) {
          const fallback =
            res.status === 504 || /timeout|an error occurred/i.test(rawText)
              ? 'Curator took too long on live search — please tap Send once more.'
              : `Chat error (${res.status}). Please try again.`;
          throw new Error(data?.error || fallback);
        }
        setStreamingUserText('');
        setStreamingReply('');
        onChatSuccess(data, label);
        if (couchMode && data?.reply) void speakText(data.reply, null);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let donePayload: any = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const events = buf.split('\n\n');
        buf = events.pop() || '';
        for (const ev of events) {
          const lines = ev.split('\n');
          let evName = 'message';
          let dataLine = '';
          for (const ln of lines) {
            if (ln.startsWith('event:')) evName = ln.slice(6).trim();
            else if (ln.startsWith('data:')) dataLine += ln.slice(5).trim();
          }
          if (!dataLine) continue;
          try {
            const payload = JSON.parse(dataLine);
            if (evName === 'token' && payload.text) {
              setStreamingReply((prev) => prev + payload.text);
            } else if (evName === 'done') {
              donePayload = payload;
            } else if (evName === 'error') {
              throw new Error(payload?.error || 'Chat streaming error');
            }
          } catch (innerErr: any) {
            if (evName === 'error') throw innerErr;
          }
        }
      }

      if (!donePayload?.ok) {
        throw new Error(donePayload?.error || 'Stream ended before response completed.');
      }
      setStreamingUserText('');
      setStreamingReply('');
      onChatSuccess(donePayload, label);
      if (couchMode && donePayload?.reply) void speakText(donePayload.reply, null);
    } catch (err: any) {
      setStreamingUserText('');
      setStreamingReply('');
      showToast(err?.message || 'Chat failed');
    } finally {
      setSending(false);
    }
  };

  if (chatLocked) {
    const activeDemo = GUEST_CHAT_SHOWCASE.find((d) => d.id === activeDemoId) || null;
    return (
      <section aria-label="CineMate Curator Chat" className="space-y-4">
        <div className="glass-card relative overflow-hidden rounded-3xl border border-gold/25 px-6 py-10 text-center sm:py-12">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(230,184,79,0.14),transparent_62%)]" />
          <div className="relative z-10 mx-auto flex max-w-md flex-col items-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/45 bg-gradient-to-br from-gold/20 via-gold/10 to-transparent text-gold shadow-[0_0_36px_rgba(230,184,79,0.22)]">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-display text-2xl font-bold tracking-wide text-white">
              Private Curator Vault
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Enter your 4-digit PIN to view past chats, upload Reels, or ask CineMate for picks.
            </p>
            <button
              type="button"
              onClick={() => onRequestUnlock?.()}
              className="btn-gold-luxury mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-7 py-2.5 text-sm font-bold tracking-wide"
            >
              <Lock className="h-4 w-4" /> Unlock Chat
            </button>
          </div>
        </div>

        {guestPreview && (
          <div className="glass-card rounded-3xl border border-gold/25 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-[#0d261e]/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.15em] text-[#a7e3cb]">
                  <Sparkles className="h-3 w-3" /> Preview
                </span>
                <h3 className="mt-2 font-display text-lg font-bold text-white">Try Interactive Curator Prompts</h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Pre-verified India OTT responses — zero API quota used, personal vault untouched.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {GUEST_CHAT_SHOWCASE.map((demo) => {
                const selected = activeDemoId === demo.id;
                return (
                  <button
                    key={demo.id}
                    type="button"
                    onClick={() => setActiveDemoId(demo.id)}
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? 'border-gold/60 bg-gold/10 shadow-[0_0_24px_rgba(212,175,55,0.14)]'
                        : 'border-white/10 bg-white/[0.03] hover:border-gold/40 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="inline-block rounded-full border border-gold/35 bg-gold/10 px-2 py-0.5 text-[10px] font-bold text-[#ebd594]">
                      {demo.tag}
                    </span>
                    <p className="mt-2 text-xs font-semibold leading-snug text-zinc-100">{demo.prompt}</p>
                  </button>
                );
              })}
            </div>

            {activeDemo && (
              <div className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-[#090B12]/90 p-4">
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-md border border-gold/35 bg-gold/15 px-3.5 py-2 text-xs font-medium text-[#f7e7b8]">
                    {activeDemo.prompt}
                  </div>
                </div>
                <div className="flex justify-start">
                  <div className="max-w-[94%] space-y-2 rounded-2xl rounded-bl-md border border-emerald-400/25 bg-[#0D1419] px-4 py-3 text-xs leading-relaxed text-zinc-200 whitespace-pre-line">
                    {activeDemo.reply.replace(/\*\*/g, '')}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  const starterPrompts = [
    ['Roast my watchlist', 'Run a Queue Detox — roast my Cinephile watchlist honestly against my 5★ GOATs and split it into Cut These Loose, Park in Cinelounge, and Sleeping On Gold.'],
    ['Mood antidote for tonight', 'My vibe right now: drained from a long day and want something warm, smart, and absorbing without frying my brain.'],
    ['Find a movie I barely remember', 'Find this movie I barely remember: a gripping thriller with a huge police station twist on Indian OTT.'],
    ['3 hidden gems for tonight', 'Suggest 3 hidden gem movies or series streaming in India right now that match my profile.']
  ];

  return (
    <section aria-label="CineMate Curator Chat">
      {/* Unified Private Cinema Club Concierge Lounge */}
      <div className="relative flex h-[calc(100dvh-11.5rem)] min-h-[480px] max-h-[820px] flex-col overflow-hidden rounded-[26px] border border-[#D4AF37]/25 bg-[#06080E]/95 shadow-[0_28px_80px_rgba(0,0,0,0.75)] ring-1 ring-inset ring-[#D4AF37]/10 sm:h-[calc(100dvh-10.5rem)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[radial-gradient(circle_at_50%_0%,rgba(212,175,55,0.12),transparent_72%)]"
        />
        {/* Luxury Concierge Header */}
        <div className="relative z-10 flex items-center justify-between gap-3 border-b border-[#D4AF37]/15 bg-[#090B12]/80 px-4 py-3 backdrop-blur-md sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/icon-192.png?v=a3"
              alt="CineMate"
              className="h-8 w-8 shrink-0 rounded-lg border border-[#D4AF37]/40 object-cover shadow-[0_4px_14px_rgba(212,175,55,0.18)]"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold tracking-tight text-[#FAF6EC] sm:text-lg">
                  Curator
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <span className="live-pulse h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Live Search
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCouchMode((v) => !v);
                showToast(!couchMode ? 'Couch Concierge ON — replies will be spoken aloud.' : 'Couch Concierge OFF');
              }}
              title="Hands-Free Couch Concierge (auto-speak replies)"
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                couchMode
                  ? 'border-[#D4AF37]/65 bg-[#D4AF37]/15 text-[#F7E8BC] shadow-[0_0_14px_rgba(212,175,55,0.2)]'
                  : 'border-white/12 bg-white/[0.03] text-zinc-300 hover:border-gold/40 hover:text-gold'
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Couch</span>
            </button>
            <button
              type="button"
              onClick={onClearChat}
              title="Start a new chat"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-gold/40 hover:text-gold"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>New Chat</span>
            </button>
          </div>
        </div>

        {/* Seamless Conversation Stream */}
        <div
          ref={scrollRef}
          className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6"
        >
          {!chatHistory.length && (
            <div className="mx-auto flex max-w-lg flex-col items-center py-8 text-center sm:py-12">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-gold/35 bg-gold/10 text-gold shadow-[0_0_28px_rgba(230,184,79,0.16)]">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-white">
                What are we watching tonight?
              </h3>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-400 sm:text-sm">
                Ask for tailored India OTT picks, drop 1–5 Reel screenshots, or save your favourites.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {starterPrompts.map(([label, prompt]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => sendChat(prompt, [])}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-gold/30 bg-gold/[0.08] px-3.5 py-1.5 text-xs font-medium text-gold transition hover:border-gold/55 hover:bg-gold/15"
                  >
                    <Sparkles className="h-3 w-3" /> {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {chatHistory.map((m, idx) =>
            m.role === 'user' ? (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="ml-auto max-w-[85%] rounded-2xl rounded-br-md border border-[#D4AF37]/38 bg-gradient-to-b from-[#1d180e]/95 to-[#120f09]/95 px-4 py-3 text-sm text-[#FAF6EC] shadow-[0_10px_28px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(247,232,188,0.16)] sm:max-w-lg"
              >
                <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
              </motion.div>
            ) : (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                className="relative rounded-2xl border border-white/[0.07] bg-gradient-to-b from-[#0c0f17]/90 to-[#080a10]/90 p-4 pl-5 text-sm text-zinc-200 shadow-[0_14px_38px_rgba(0,0,0,0.45)] sm:p-5 sm:pl-6"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-4 left-0 w-[2px] rounded-r-full bg-gradient-to-b from-[#F7E8BC]/75 via-[#D4AF37]/50 to-transparent"
                />
                <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-white/[0.06] pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gold">CineMate Curator</span>
                  {m.text && (
                    <button
                      type="button"
                      onClick={() => void speakText(m.text, idx)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-2 py-0.5 text-[10px] font-semibold text-[#F7E8BC] transition hover:border-[#D4AF37]/60"
                    >
                      <Volume2 className="h-2.5 w-2.5" />
                      <span>{speakingIdx === idx ? 'Pause' : 'Listen'}</span>
                    </button>
                  )}
                  {m.profileSaved && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      <Check className="h-3 w-3" /> Saved to Profile
                    </span>
                  )}
                  {m.vaultSaved && (
                    <span className="inline-block rounded-full border border-gold/35 bg-gold/12 px-2.5 py-0.5 text-[10px] font-bold text-gold">
                      ★ Saved to Watched Vault
                    </span>
                  )}
                  {(m.appliedActions || []).map((actLabel, aIdx) => (
                    <span
                      key={aIdx}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300"
                    >
                      <Check className="h-3 w-3" /> {actLabel}
                    </span>
                  ))}
                </div>

                {(() => {
                  const hasRecs = Array.isArray(m.recommendations) && m.recommendations.length > 0;
                  let displayText = m.text || '';
                  if (hasRecs && /\*\*(?:Storyline|Genres & Mood|Where to Watch|CineMate Verdict)/i.test(displayText)) {
                    const firstHeadingIdx = displayText.search(/^\s*(?:[-*•]\s*)?\*\*[^*]+\*\*\s*(?:—|–|-)/m);
                    displayText = firstHeadingIdx > 0 ? displayText.slice(0, firstHeadingIdx).trim() : '';
                  }
                  return displayText ? (
                    <div
                      className="space-y-2.5 text-[13.5px] leading-relaxed text-zinc-200/95"
                      dangerouslySetInnerHTML={{ __html: formatChatReplyHtml(displayText) }}
                    />
                  ) : null;
                })()}

                {(m.recommendations || []).length > 0 && (
                  <div className="mt-4 space-y-4">
                    {(m.recommendations || []).map((r, rIdx) => {
                      const cardKey = `${idx}_${r.id || r.title}_${rIdx}`;
                      const pickerOpen = ratingPickerKey === cardKey;
                      const formatLabel = r.type === 'series' ? 'Web Series' : 'Movie';
                      const genresList = normalizeGenresForDisplay(r.genres, profileMemory?.extraGenres || [], true).slice(0, 3);
                      const moodsList = normalizeMoodsForDisplay(r.mood, profileMemory?.extraMoods || [], true).slice(0, 2);

                      const rawParts = Array.isArray(r.parts) ? r.parts : [];
                      const isSwipeCard = rawParts.length >= 2;
                      const totalSlides = isSwipeCard ? rawParts.length + 1 : 1;
                      const curSlide = Math.min(cardSlideMap[cardKey] || 0, totalSlides - 1);
                      const activePartIdx = isSwipeCard && curSlide >= 1 ? curSlide - 1 : -1;
                      const activePart = activePartIdx >= 0 ? rawParts[activePartIdx] : null;
                      const slideTitle = activePart ? activePart.title || `${r.title} — ${activePart.label}` : r.title;
                      const slideYear = activePart ? activePart.year || r.year : r.year;
                      const slideOtt = activePart ? activePart.ott || r.ott : r.ott;
                      const slideRuntime = activePart ? activePart.runtime || r.runtime : r.runtime;
                      const slideSummary = activePart ? activePart.note || r.summary : r.summary;
                      const slideOttCls = ottBadgeClass(slideOtt || '');
                      const slideRec: RecommendedItem = activePart
                        ? {
                            ...r,
                            title: slideTitle,
                            year: slideYear || '',
                            ott: slideOtt || r.ott,
                            runtime: slideRuntime || r.runtime,
                            summary: slideSummary || r.summary,
                            parts: undefined
                          }
                        : r;

                      const normParentTitle = String(r.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
                      const normSlideTitle = String(slideTitle || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
                      const matchedParentWl = watchlist.find(
                        (w) => String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === normParentTitle
                      );
                      const matchedSlideWl = activePart
                        ? watchlist.find(
                            (w) => String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === normSlideTitle
                          )
                        : null;
                      const matchedPartObj =
                        activePart && Array.isArray(matchedParentWl?.parts)
                          ? matchedParentWl.parts.find(
                              (p) =>
                                (normSlideTitle && String(p.title || '').trim().toLowerCase() === normSlideTitle) ||
                                (activePart.label &&
                                  String(p.label || '').trim().toLowerCase() === String(activePart.label || '').trim().toLowerCase())
                            )
                          : null;
                      const isWatched = activePart
                        ? Boolean(matchedPartObj?.status === 'Watched' || matchedSlideWl?.status === 'Watched')
                        : Boolean(matchedParentWl && matchedParentWl.status === 'Watched');
                      const activeRating = activePart
                        ? Number(matchedPartObj?.rating ?? matchedSlideWl?.rating ?? 0)
                        : Number(matchedParentWl?.rating ?? 0);
                      const activeGoat = activePart
                        ? Boolean(matchedPartObj?.isMasterpiece || matchedSlideWl?.isMasterpiece)
                        : Boolean(matchedParentWl?.isMasterpiece);
                      const savedWlItem = activePart
                        ? (matchedPartObj ? matchedParentWl : matchedSlideWl) || null
                        : matchedParentWl || null;
                      const inCinephile = activePart
                        ? Boolean(
                            (matchedPartObj && matchedPartObj.status !== 'Watched') ||
                            (matchedSlideWl && matchedSlideWl.status !== 'Watched')
                          )
                        : Boolean(matchedParentWl && matchedParentWl.status !== 'Watched');
                      const inCinelounge = Boolean(inCinephile && savedWlItem?.section === 'future');
                      const isFavourite = (profileMemory?.watchedAndLoved || []).some(
                        (f) => String(f || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === normSlideTitle
                      );
                      const luxuryIconBase =
                        'flex h-10 w-full items-center justify-center rounded-xl border transition duration-200 active:scale-95 shadow-[inset_0_1px_0_rgba(247,232,188,0.14)]';
                      const luxuryIconIdle =
                        'border-[#D4AF37]/28 bg-gradient-to-b from-[#1a160e] to-[#0a0907] text-[#E8D59E] hover:border-[#D4AF37]/65 hover:text-[#FAF0D0] hover:shadow-[0_0_16px_rgba(212,175,55,0.2),inset_0_1px_0_rgba(247,232,188,0.22)]';
                      const luxuryIconActive =
                        'border-[#D4AF37]/75 bg-gradient-to-b from-[#2b2210] to-[#141008] text-[#FAF0D0] shadow-[0_0_18px_rgba(212,175,55,0.28),inset_0_1px_0_rgba(247,232,188,0.28)]';
                      const luxuryIconEmeraldActive =
                        'border-emerald-400/75 bg-gradient-to-b from-[#133A2C] to-[#0B241B] text-[#d2f5e6] shadow-[0_0_18px_rgba(16,185,129,0.28),inset_0_1px_0_rgba(167,243,208,0.26)]';
                      return (
                        <motion.article
                          key={cardKey}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.28, delay: Math.min(rIdx * 0.05, 0.2), ease: [0.22, 1, 0.36, 1] }}
                          onTouchStart={(e) => {
                            if (!isSwipeCard || e.touches.length !== 1) return;
                            cardTouchRef.current[cardKey] = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                          }}
                          onTouchEnd={(e) => {
                            const start = cardTouchRef.current[cardKey];
                            if (!isSwipeCard || !start || e.changedTouches.length !== 1) return;
                            const dx = e.changedTouches[0].clientX - start.x;
                            const dy = e.changedTouches[0].clientY - start.y;
                            delete cardTouchRef.current[cardKey];
                            if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.15) {
                              const nextIdx = dx < 0 ? Math.min(totalSlides - 1, curSlide + 1) : Math.max(0, curSlide - 1);
                              if (nextIdx !== curSlide) {
                                setCardSlideMap((prev) => ({ ...prev, [cardKey]: nextIdx }));
                                if (ratingPickerKey === cardKey) setRatingPickerKey(null);
                                if (addPickerKey === cardKey) setAddPickerKey(null);
                              }
                            }
                          }}
                          className="group relative overflow-hidden rounded-3xl border border-[#D4AF37]/30 bg-gradient-to-br from-[#0e1513] via-[#0b0d13] to-[#12100b] shadow-[0_18px_46px_rgba(0,0,0,0.6)] ring-1 ring-inset ring-[#D4AF37]/10 transition duration-300 hover:border-[#D4AF37]/50"
                        >
                          {(r.backdrop || r.poster) && (
                            <img
                              referrerPolicy="no-referrer"
                              src={r.backdrop || r.poster}
                              alt=""
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[0.09] blur-2xl saturate-125"
                            />
                          )}
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />

                          <div className="relative z-10 p-4 sm:flex sm:items-start sm:gap-5 sm:p-5">
                            {/* Desktop Left Column: Poster + Matching 2x2 Smoked-Glass Icon Pad */}
                            <div className="hidden w-32 shrink-0 sm:flex sm:flex-col sm:gap-3.5">
                              <div className="poster-sheen aspect-[2/3] w-32 overflow-hidden rounded-2xl border border-gold/30 bg-obsidian shadow-[0_12px_28px_rgba(0,0,0,0.65)]">
                                <SmartPosterImg
                                  src={(activePart as any)?.poster || r.poster}
                                  title={slideTitle}
                                  year={slideYear}
                                  subtitle={isSwipeCard && !activePart ? 'Franchise' : undefined}
                                  className="h-full w-full object-cover object-top"
                                />
                              </div>

                              {/* 2x2 Matched Luxury Obsidian & Champagne Gold Control Cluster */}
                              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#D4AF37]/20 bg-black/55 p-2 backdrop-blur-md">
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddPicker(cardKey, slideRec, inCinephile ? savedWlItem : null, activePart ? { partLabel: activePart.label, partTitle: slideTitle } : undefined)}
                                  title={
                                    inCinelounge
                                      ? 'Remove from Cinelounge'
                                      : inCinephile
                                      ? 'Remove from Cinephile'
                                      : `Add ${activePart ? activePart.label : 'to Watchlist'}`
                                  }
                                  aria-label={
                                    inCinelounge
                                      ? 'Remove from Cinelounge'
                                      : inCinephile
                                      ? 'Remove from Cinephile'
                                      : 'Add to Watchlist'
                                  }
                                  className={`${luxuryIconBase} ${
                                    inCinelounge ? luxuryIconEmeraldActive : inCinephile ? luxuryIconActive : luxuryIconIdle
                                  }`}
                                >
                                  {inCinephile ? <BookmarkCheck className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4" />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenTrailer({
                                      title: slideTitle,
                                      year: slideYear,
                                      type: r.type,
                                      key: activePart ? '' : r.trailerKey
                                    })
                                  }
                                  title={`Watch ${activePart ? `${activePart.label} ` : ''}Trailer`}
                                  aria-label="Watch Trailer"
                                  className={`${luxuryIconBase} ${luxuryIconIdle}`}
                                >
                                  <Play className="h-4 w-4 fill-current" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleOpenWatchedPicker(cardKey, slideRec)}
                                  title={isWatched ? `Watched (★ ${activeRating.toFixed(1)}) — tap to update rating` : `Mark ${activePart ? activePart.label : 'as'} Watched`}
                                  aria-label="Mark as Watched"
                                  className={`${luxuryIconBase} ${isWatched || pickerOpen ? luxuryIconActive : luxuryIconIdle}`}
                                >
                                  <Eye className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onToggleFavourite(slideRec)}
                                  title={isFavourite ? 'Remove from Favourites' : 'Add to Favourites'}
                                  aria-label={isFavourite ? 'Remove from Favourites' : 'Add to Favourites'}
                                  className={`${luxuryIconBase} ${isFavourite ? luxuryIconActive : luxuryIconIdle}`}
                                >
                                  <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
                                </button>
                              </div>
                            </div>

                            {/* Right Pure Editorial Column */}
                            <div className="flex min-w-0 flex-1 flex-col gap-3">
                              <div className="flex items-start gap-3.5 sm:block">
                                <div className="aspect-[2/3] w-18 shrink-0 overflow-hidden rounded-xl border border-gold/30 bg-obsidian shadow-md sm:hidden">
                                  <SmartPosterImg
                                    src={(activePart as any)?.poster || r.poster}
                                    title={slideTitle}
                                    year={slideYear}
                                    compact
                                    className="h-full w-full object-cover object-top"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  {isSwipeCard && (
                                    <div className="mb-1 flex items-center gap-1.5">
                                      <span className="rounded-full border border-[#D4AF37]/40 bg-[#17140d] px-2.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#F5E6B8]">
                                        {activePart ? activePart.label : 'Overview'} • {curSlide + 1}/{totalSlides}
                                      </span>
                                    </div>
                                  )}
                                  <h4 className="font-display text-lg font-bold leading-snug tracking-tight text-white sm:text-xl">
                                    {slideTitle}{' '}
                                    {slideYear && (
                                      <span className="text-sm font-normal tabular-nums text-gold/90 sm:text-base">
                                        ({slideYear})
                                      </span>
                                    )}
                                  </h4>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${slideOttCls}`}>
                                      {slideOtt || 'Check OTT'}
                                      {r.ottTag ? ` • ${r.ottTag}` : ''}
                                    </span>
                                    <span className="text-xs font-medium text-zinc-300 tabular-nums">
                                      {formatLabel}
                                      {slideRuntime ? ` • ${slideRuntime}` : ''}
                                    </span>
                                    {r.language && (
                                      <span className="inline-flex items-center rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 text-[10.5px] font-medium text-zinc-200">
                                        {r.language}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Full Uncut Storyline (transitions cleanly per swipe slide) */}
                              {slideSummary && (
                                <motion.p
                                  key={`${cardKey}_sum_${curSlide}`}
                                  initial={{ opacity: 0, x: 10 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                  className="text-[13.5px] leading-relaxed text-zinc-200/95"
                                >
                                  {slideSummary}
                                </motion.p>
                              )}

                              {/* Genres (Champagne Gold) & Moods/Tones (Deep British Racing Emerald & Sage) */}
                              {(genresList.length > 0 || moodsList.length > 0) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {genresList.map((g) => (
                                    <span
                                      key={g}
                                      className="rounded-full border border-gold/30 bg-gold/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-[#ebd594]"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                  {moodsList.map((mood) => (
                                    <span
                                      key={mood}
                                      className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-2.5 py-0.5 text-[11px] font-medium text-[#a7e3cb]"
                                    >
                                      {mood}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* Rich Unrestricted Editorial CineMate Verdict */}
                              {r.finalBossReason && (
                                <div className="rounded-xl border border-white/[0.06] bg-black/25 px-3.5 py-3">
                                  <p className="border-l-2 border-gold/60 pl-3 text-[12.5px] leading-relaxed text-zinc-200/95">
                                    <span className="font-semibold text-gold">CineMate Verdict — </span>
                                    {r.finalBossReason}
                                  </p>
                                </div>
                              )}

                              {/* Mobile Full-Width 4-Column Matched Luxury Obsidian-Gold Bar */}
                              <div className="grid grid-cols-4 gap-2 rounded-2xl border border-[#D4AF37]/20 bg-black/55 p-2 backdrop-blur-md sm:hidden">
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddPicker(cardKey, slideRec, inCinephile ? savedWlItem : null, activePart ? { partLabel: activePart.label, partTitle: slideTitle } : undefined)}
                                  title={
                                    inCinelounge
                                      ? 'Remove from Cinelounge'
                                      : inCinephile
                                      ? 'Remove from Cinephile'
                                      : `Add ${activePart ? activePart.label : 'to Watchlist'}`
                                  }
                                  aria-label={
                                    inCinelounge
                                      ? 'Remove from Cinelounge'
                                      : inCinephile
                                      ? 'Remove from Cinephile'
                                      : 'Add to Watchlist'
                                  }
                                  className={`${luxuryIconBase} ${
                                    inCinelounge ? luxuryIconEmeraldActive : inCinephile ? luxuryIconActive : luxuryIconIdle
                                  }`}
                                >
                                  {inCinephile ? <BookmarkCheck className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4" />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenTrailer({
                                      title: slideTitle,
                                      year: slideYear,
                                      type: r.type,
                                      key: activePart ? '' : r.trailerKey
                                    })
                                  }
                                  title={`Watch ${activePart ? `${activePart.label} ` : ''}Trailer`}
                                  aria-label="Watch Trailer"
                                  className={`${luxuryIconBase} ${luxuryIconIdle}`}
                                >
                                  <Play className="h-4 w-4 fill-current" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleOpenWatchedPicker(cardKey, slideRec)}
                                  title={isWatched ? `Watched (★ ${activeRating.toFixed(1)}) — tap to update rating` : `Mark ${activePart ? activePart.label : 'as'} Watched`}
                                  aria-label="Mark as Watched"
                                  className={`${luxuryIconBase} ${isWatched || pickerOpen ? luxuryIconActive : luxuryIconIdle}`}
                                >
                                  <Eye className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onToggleFavourite(slideRec)}
                                  title={isFavourite ? 'Remove from Favourites' : 'Add to Favourites'}
                                  aria-label={isFavourite ? 'Remove from Favourites' : 'Add to Favourites'}
                                  className={`${luxuryIconBase} ${isFavourite ? luxuryIconActive : luxuryIconIdle}`}
                                >
                                  <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
                                </button>
                              </div>

                              {/* On-Tap Star Rating + Multi-Season Picker Strip */}
                              <AnimatePresence>
                                {pickerOpen && (() => {
                                  const totalS = seasonCountMap[cardKey] || 1;
                                  const isMulti = !activePart && r.type === 'series' && totalS >= 2;
                                  const allSelected = isMulti && selectedSeasons.length === totalS;
                                  const remaining = isMulti
                                    ? Array.from({ length: totalS }, (_, i) => i + 1).filter((s) => !selectedSeasons.includes(s))
                                    : [];
                                  return (
                                    <motion.div
                                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                                      animate={{ opacity: 1, y: 0, scale: 1 }}
                                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                      className="space-y-2.5 rounded-2xl border border-gold/35 bg-black/70 px-3.5 py-2.5 backdrop-blur-md"
                                    >
                                      {seasonLoadingKey === cardKey && (
                                        <p className="text-[11px] text-zinc-400">Checking seasons…</p>
                                      )}
                                      {isMulti && (
                                        <div className="space-y-1.5 border-b border-white/[0.08] pb-2">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#a7e3cb]">
                                              Seasons Watched
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setSelectedSeasons(Array.from({ length: totalS }, (_, i) => i + 1))
                                              }
                                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                                                allSelected
                                                  ? 'border-gold/60 bg-gold/20 text-gold'
                                                  : 'border-white/15 bg-white/[0.04] text-zinc-300 hover:border-gold/40'
                                              }`}
                                            >
                                              All ({totalS})
                                            </button>
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            {Array.from({ length: totalS }, (_, i) => i + 1).map((s) => {
                                              const on = selectedSeasons.includes(s);
                                              return (
                                                <button
                                                  key={s}
                                                  type="button"
                                                  onClick={() => toggleSeasonNum(s)}
                                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold tabular-nums transition ${
                                                    on
                                                      ? 'border-emerald-400/55 bg-[#0d261e] text-[#a7e3cb]'
                                                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-gold/35 hover:text-zinc-200'
                                                  }`}
                                                >
                                                  S{s}
                                                </button>
                                              );
                                            })}
                                          </div>
                                          <p className="text-[10.5px] text-zinc-400">
                                            {allSelected
                                              ? 'Saves full series to Watched Vault.'
                                              : `Single Smart Card: Half-Watched (Up Next: S${remaining.join(', S')}) + feeds Taste DNA.`}
                                          </p>
                                        </div>
                                      )}
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-gold/85">
                                          <Star className="h-3.5 w-3.5 fill-gold text-gold" /> {activePart ? `Rate ${activePart.label}` : 'Rate for Taste DNA'}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1">
                                          {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((val) => (
                                            <button
                                              key={val}
                                              type="button"
                                              onClick={() => {
                                                const opts = activePart
                                                  ? { partIndex: activePartIdx, partLabel: activePart.label, isMasterpiece: val === 5 ? activeGoat : false }
                                                  : isMulti
                                                  ? { watchedSeasons: selectedSeasons, totalSeasons: totalS, isMasterpiece: val === 5 ? activeGoat : false }
                                                  : { isMasterpiece: val === 5 ? activeGoat : false };
                                                onMarkWatched(r, val, opts);
                                                if (val !== 5) {
                                                  setRatingPickerKey(null);
                                                }
                                              }}
                                              className={`rounded-lg px-2 py-1 text-[11px] font-bold tabular-nums transition active:scale-95 ${
                                                isWatched && activeRating === val
                                                  ? 'bg-gold text-obsidian'
                                                  : 'text-gold/90 hover:bg-gold/20 hover:text-gold'
                                              }`}
                                            >
                                              {val.toFixed(1)}
                                            </button>
                                          ))}
                                          {isWatched && activeRating === 5 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const opts = activePart
                                                  ? { partIndex: activePartIdx, partLabel: activePart.label, isMasterpiece: !activeGoat }
                                                  : isMulti
                                                  ? { watchedSeasons: selectedSeasons, totalSeasons: totalS, isMasterpiece: !activeGoat }
                                                  : { isMasterpiece: !activeGoat };
                                                onMarkWatched(r, 5, opts);
                                                setRatingPickerKey(null);
                                              }}
                                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.12em] transition active:scale-95 ${
                                                activeGoat
                                                  ? 'border-[#F5E6B8] bg-gradient-to-r from-[#2c2108] via-[#3d2d0a] to-[#1a1305] text-[#F7E8BC] shadow-[0_0_14px_rgba(212,175,55,0.35)]'
                                                  : 'border-gold/40 bg-gold/10 text-gold hover:border-gold/70 hover:bg-gold/20'
                                              }`}
                                            >
                                              <GoatCrestIcon className="h-3 w-3 shrink-0" />
                                              <span>{activeGoat ? 'GOAT ✓' : 'GOAT'}</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </motion.div>
                                  );
                                })()}
                              </AnimatePresence>

                              {/* On-Tap Watchlist Destination Picker (Exact Cinepicks Buttons: Add to Cinephile + Cinelounge) */}
                              <AnimatePresence>
                                {addPickerKey === cardKey && (() => {
                                  const totalS = !activePart && r.type === 'series' ? seasonCountMap[cardKey] || 1 : 1;
                                  const isMultiSeason = !activePart && r.type === 'series' && totalS >= 2;
                                  const allSelected = isMultiSeason && selectedSeasons.length === totalS;
                                  const seasonOpts = activePart
                                    ? { parentItem: r, partLabel: activePart.label, partTitle: slideTitle }
                                    : isMultiSeason
                                    ? { selectedSeasons, totalSeasons: totalS }
                                    : undefined;
                                  return (
                                    <motion.div
                                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                                      animate={{ opacity: 1, y: 0, scale: 1 }}
                                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                      className="space-y-2.5 rounded-2xl border border-gold/35 bg-black/75 px-3.5 py-3 backdrop-blur-md"
                                    >
                                      {isMultiSeason ? (
                                        <>
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold/90">
                                              Pick Seasons to Add
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setSelectedSeasons(Array.from({ length: totalS }, (_, i) => i + 1))
                                              }
                                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                                                allSelected
                                                  ? 'border-gold/60 bg-gold/20 text-gold'
                                                  : 'border-white/15 bg-white/[0.04] text-zinc-300 hover:border-gold/40'
                                              }`}
                                            >
                                              All ({totalS})
                                            </button>
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            {Array.from({ length: totalS }, (_, i) => i + 1).map((sNum) => {
                                              const on = selectedSeasons.includes(sNum);
                                              return (
                                                <button
                                                  key={sNum}
                                                  type="button"
                                                  onClick={() => toggleSeasonNum(sNum)}
                                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold tabular-nums transition ${
                                                    on
                                                      ? 'border-gold/60 bg-gold/20 text-gold'
                                                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-gold/35 hover:text-zinc-200'
                                                  }`}
                                                >
                                                  S{sNum}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </>
                                      ) : (
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold/90">
                                            Save to Watchlist
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => setAddPickerKey(null)}
                                            aria-label="Close"
                                            className="rounded-lg p-1 text-zinc-400 transition hover:text-white"
                                          >
                                            <X className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      )}
                                      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onAddRec(isMultiSeason ? r : slideRec, 'active', seasonOpts);
                                            setAddPickerKey(null);
                                          }}
                                          className="btn-gold-luxury inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold tracking-wide sm:flex-1"
                                        >
                                          <Plus className="h-4 w-4" /> Add to Cinephile
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onAddRec(isMultiSeason ? r : slideRec, 'future', seasonOpts);
                                            setAddPickerKey(null);
                                          }}
                                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-gradient-to-b from-[#133A2C] to-[#0B241B] px-4 py-2 text-xs font-semibold text-[#d2f5e6] shadow-[inset_0_1px_0_rgba(167,243,208,0.18)] transition hover:border-emerald-300/65 hover:from-[#184837] hover:to-[#0F2F23] active:scale-[0.98] sm:min-w-[132px]"
                                        >
                                          <Clock className="h-3.5 w-3.5" /> Cinelounge
                                        </button>
                                      </div>
                                    </motion.div>
                                  );
                                })()}
                              </AnimatePresence>
                            </div>
                          </div>

                          {isSwipeCard && (
                            <div className="relative z-10 flex flex-wrap items-center justify-center gap-1.5 border-t border-[#D4AF37]/15 bg-black/45 px-3 py-2">
                              {Array.from({ length: totalSlides }).map((_, sIdx) => {
                                const lbl = sIdx === 0 ? 'Overview' : rawParts[sIdx - 1]?.label || `Part ${sIdx}`;
                                const isAct = curSlide === sIdx;
                                return (
                                  <button
                                    key={sIdx}
                                    type="button"
                                    onClick={() => {
                                      setCardSlideMap((prev) => ({ ...prev, [cardKey]: sIdx }));
                                      if (ratingPickerKey === cardKey) setRatingPickerKey(null);
                                      if (addPickerKey === cardKey) setAddPickerKey(null);
                                    }}
                                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-wide transition ${
                                      isAct
                                        ? 'border border-[#D4AF37]/60 bg-[#D4AF37]/18 text-[#FAF0D0] shadow-[0_0_12px_rgba(212,175,55,0.2)]'
                                        : 'border border-transparent text-zinc-400 hover:text-[#F5E6B8]'
                                    }`}
                                  >
                                    {lbl}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </motion.article>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )
          )}

          {/* 1-Tap Dynamic Contextual Follow-Up Chips after latest reply */}
          {!sending && chatHistory.length > 0 && chatHistory[chatHistory.length - 1]?.role === 'assistant' && (() => {
            const lastAssistant = chatHistory[chatHistory.length - 1];
            const isErrorReply = /^(?:⚠️|Error|Could not|Chat error)/i.test(String(lastAssistant?.text || '').trim());
            if (isErrorReply) return null;
            const aiChips = Array.isArray(lastAssistant?.followUps)
              ? lastAssistant.followUps.filter((c) => c?.label && c?.prompt).slice(0, 3)
              : [];
            // Smart contextual fallback only for older persisted replies that predate dynamic followUps
            const recs = Array.isArray(lastAssistant?.recommendations) ? lastAssistant.recommendations : [];
            const firstRec = recs[0];
            const fallbackChips = firstRec
              ? [
                  ...(firstRec.type === 'series'
                    ? [{ label: 'Binge time & pacing', prompt: `How many total hours is ${firstRec.title} and how fast does it hook you?` }]
                    : [{ label: 'Similar under 2h', prompt: `Give me 2 crisp movies under 2 hours with a similar vibe to ${firstRec.title} on India OTT.` }]),
                  ...(!/hindi/i.test(String(firstRec.language || ''))
                    ? [{ label: 'Hindi dub status?', prompt: `Check if Hindi dubbed audio is officially available in India for ${firstRec.title}.` }]
                    : [{ label: 'More Hindi picks', prompt: `Recommend 2 more sharp Hindi picks with a similar tone to ${firstRec.title}.` }]),
                  { label: 'Watch order & lore', prompt: `Is ${firstRec.title} connected to any sequels, prequels, or shared universe? Give me the exact watch order.` }
                ].slice(0, 3)
              : [];
            const chips = aiChips.length > 0 ? aiChips : fallbackChips;
            if (!chips.length) return null;
            return (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {chips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => void sendChat(chip.prompt, [])}
                    className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/25 bg-[#12100a]/85 px-3 py-1 text-[11px] font-medium text-[#E8D59E] transition hover:border-[#D4AF37]/60 hover:bg-[#1b170d] hover:text-[#FAF0D0] active:scale-[0.98]"
                  >
                    <Sparkles className="h-2.5 w-2.5 shrink-0 text-[#D4AF37]" /> {chip.label}
                  </button>
                ))}
              </div>
            );
          })()}

          {/* Live Streaming Turn Preview */}
          {sending && streamingUserText && (
            <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md border border-[#D4AF37]/38 bg-gradient-to-b from-[#1d180e]/95 to-[#120f09]/95 px-4 py-3 text-sm text-[#FAF6EC] shadow-[inset_0_1px_0_rgba(247,232,188,0.16)] sm:max-w-lg">
              <p className="whitespace-pre-wrap leading-relaxed">{streamingUserText}</p>
            </div>
          )}
          {sending && streamingReply && (
            <div className="relative rounded-2xl border border-[#D4AF37]/20 bg-gradient-to-b from-[#0c0f17]/90 to-[#080a10]/90 p-4 pl-5 text-sm text-zinc-200 sm:p-5 sm:pl-6">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-4 left-0 w-[2px] rounded-r-full bg-gradient-to-b from-[#F7E8BC]/80 via-[#D4AF37]/55 to-transparent"
              />
              <div className="mb-3 flex items-center gap-2 border-b border-white/[0.06] pb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gold">CineMate Curator</span>
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#D4AF37]" />
              </div>
              <div
                className="inline space-y-2.5 text-[13.5px] leading-relaxed text-zinc-200/95"
                dangerouslySetInnerHTML={{ __html: formatChatReplyHtml(streamingReply) }}
              />
              <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-[#D4AF37] align-middle" />
            </div>
          )}

          {/* Luxury Shimmer Thinking Indicator */}
          {sending && !streamingReply && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-xs space-y-2 rounded-2xl border border-[#D4AF37]/25 bg-gradient-to-b from-[#14110a]/90 to-[#0a0b10]/90 px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
            >
              <div className="flex items-center gap-2 text-[11.5px] font-semibold text-[#F5E6B8]">
                <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#D4AF37]" />
                <span>Verifying India OTT &amp; TMDB…</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: '200%' }}
                  transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                  className="h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent"
                />
              </div>
            </motion.div>
          )}
        </div>

        {/* Sleek Single-Row Floating Composer */}
        <div className="border-t border-white/[0.08] bg-[#090B12]/90 p-3 sm:p-4">
          {/* 1-Tap Curator Superpowers Strip */}
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                setInput('Find this movie I barely remember: ');
                setTimeout(() => inputRef.current?.focus(), 20);
              }}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-gold/45 hover:bg-gold/10 hover:text-gold disabled:opacity-45"
            >
              <Search className="h-3 w-3 text-gold/85" />
              <span>Find That Film</span>
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                setInput('My vibe right now: ');
                setTimeout(() => inputRef.current?.focus(), 20);
              }}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-gold/45 hover:bg-gold/10 hover:text-gold disabled:opacity-45"
            >
              <Sparkles className="h-3 w-3 text-gold/85" />
              <span>Mood Antidote</span>
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() =>
                void sendChat(
                  'Run a Queue Detox — roast my Cinephile watchlist honestly against my 5★ GOATs and split it into Cut These Loose, Park in Cinelounge, and Sleeping On Gold.'
                )
              }
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-gold/25 bg-gold/[0.07] px-2.5 py-1 text-[11px] font-semibold text-gold/95 transition hover:border-gold/55 hover:bg-gold/15 hover:text-gold disabled:opacity-45"
            >
              <Flame className="h-3 w-3 text-gold" />
              <span>Roast My Watchlist</span>
            </button>
          </div>

          {mediaList.length > 0 && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-xs text-gold">
              <span className="truncate font-medium">
                Attached: {summarizeAttachments(mediaList)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMediaList([]);
                  if (fileRef.current) fileRef.current.value = '';
                }}
                aria-label="Remove attachments"
                className="shrink-0 rounded-lg p-1 text-rose-300 transition hover:bg-rose-500/15 hover:text-rose-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChat();
            }}
            className="flex items-center gap-2 rounded-2xl border border-[#D4AF37]/25 bg-[#090B12]/95 p-1.5 shadow-[inset_0_1px_0_rgba(247,232,188,0.08)] transition focus-within:border-[#D4AF37]/60 focus-within:shadow-[0_0_24px_rgba(212,175,55,0.14)]"
          >
            <label
              title="Upload 1–10 Reels or screenshots"
              className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-zinc-300 transition hover:bg-white/[0.06] hover:text-gold"
            >
              <Paperclip className="h-4.5 w-4.5" />
              {mediaList.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-obsidian">
                  {mediaList.length}
                </span>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="video/*,image/*"
                multiple
                onChange={handleFiles}
                className="hidden"
              />
            </label>

            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={recording ? 'Listening… tap stop to send' : 'Ask Curator, drop Reels, or tap mic…'}
              className="min-h-[40px] min-w-0 flex-1 bg-transparent px-1.5 text-sm text-white placeholder-zinc-500 focus:outline-none"
            />

            <button
              type="button"
              disabled={sending}
              onClick={() => void toggleVoiceRecord()}
              title={recording ? 'Stop & send voice note' : 'Record voice note'}
              aria-label={recording ? 'Stop recording' : 'Record voice note'}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-45 ${
                recording
                  ? 'animate-pulse border-rose-400/70 bg-rose-500/20 text-rose-300'
                  : 'border-transparent text-zinc-300 hover:bg-white/[0.06] hover:text-gold'
              }`}
            >
              {recording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4.5 w-4.5" />}
            </button>

            <button
              type="submit"
              disabled={sending || (!input.trim() && !mediaList.length)}
              aria-label="Send message"
              className="btn-gold-luxury inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold disabled:opacity-45 sm:px-4"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{sending ? 'Sending…' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
