'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Paperclip, Send, Trash2, Play, ExternalLink, Plus, Clock, Sparkles, Check, Lock ,
  X
} from 'lucide-react';
import type { ChatMessage, RecommendedItem, WatchlistItem } from '@/lib/types';
import { FALLBACK_POSTER } from '@/lib/seed';
import { formatChatReplyHtml } from '@/lib/formatChat';

interface PendingMedia {
  name: string;
  mimeType: string;
  dataBase64: string;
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
  pendingPrompt,
  onClearPendingPrompt,
  onChatSuccess,
  onClearChat,
  onAddRec,
  onRateTitle,
  onOpenTrailer,
  showToast,
  sharedIncoming,
  onClearSharedIncoming,
  chatLocked,
  unlockedPin,
  onRequestUnlock
}: {
  chatHistory: ChatMessage[];
  watchlist: WatchlistItem[];
  pendingPrompt: string;
  onClearPendingPrompt: () => void;
  onChatSuccess: (data: any, userText: string) => void;
  onClearChat: () => void;
  onAddRec: (rec: RecommendedItem, section: 'active' | 'future') => void;
  onRateTitle: (title: string, rating: number) => void;
  onOpenTrailer: (t: { title: string; year?: string; type?: string; key?: string }) => void;
  showToast: (msg: string) => void;
  sharedIncoming?: { text?: string; files?: File[] } | null;
  onClearSharedIncoming?: () => void;
  chatLocked?: boolean;
  unlockedPin?: string;
  onRequestUnlock?: () => void;
}) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [mediaList, setMediaList] = useState<PendingMedia[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatHistory, sending]);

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
        const next: PendingMedia[] = [];
        for (const f of sharedIncoming.files.slice(0, 5)) {
          if (!f.type.startsWith('image/') && f.size > 4 * 1024 * 1024) {
            showToast(`Skipped ${f.name} (video must be under 4 MB).`);
            continue;
          }
          try {
            next.push(await compressMediaFile(f));
          } catch {}
        }
        if (!cancelled && next.length) {
          setMediaList((prev) => [...prev, ...next].slice(0, 5));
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

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    if (!files.length) return;
    const next: PendingMedia[] = [];
    for (const f of files) {
      if (!f.type.startsWith('image/') && f.size > 4 * 1024 * 1024) {
        showToast(`Skipped ${f.name} (video must be under 4 MB).`);
        continue;
      }
      try {
        next.push(await compressMediaFile(f));
      } catch {}
    }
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
      ? `${msg}${msg ? '\n' : ''}[Attached (${files.length}): ${files.map((m) => m.name).join(', ')}]`
      : msg;

    setInput('');
    setMediaList([]);
    if (fileRef.current) fileRef.current.value = '';
    setSending(true);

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
          mediaList: files
        })
      });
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
      onChatSuccess(data, label);
    } catch (err: any) {
      showToast(err?.message || 'Chat failed');
    } finally {
      setSending(false);
    }
  };

  if (chatLocked) {
    return (
      <section aria-label="CineMate Curator Chat" className="space-y-4">
        <div className="glass-card relative overflow-hidden rounded-3xl border border-gold/25 px-6 py-12 text-center sm:py-16">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(230,184,79,0.14),transparent_62%)]" />
          <div className="relative z-10 mx-auto flex max-w-md flex-col items-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-gold/45 bg-gradient-to-br from-gold/20 via-gold/10 to-transparent text-gold shadow-[0_0_36px_rgba(230,184,79,0.22)]">
              <Lock className="h-7 w-7" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold tracking-wide text-white">
              Private Curator Vault
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Enter your 4-digit PIN to view past chats, upload Reels, or ask CineMate for picks.
            </p>
            <button
              type="button"
              onClick={() => onRequestUnlock?.()}
              className="btn-gold-luxury mt-6 inline-flex min-h-[46px] items-center gap-2 rounded-xl px-7 py-2.5 text-sm font-bold tracking-wide"
            >
              <Lock className="h-4 w-4" /> Unlock Chat
            </button>
          </div>
        </div>
      </section>
    );
  }

  const starterPrompts = [
    ['3 hidden gems for tonight', 'Suggest 3 hidden gem movies or series streaming in India right now that match my profile.'],
    ['Light feel-good comedy', 'Suggest a light feel-good Hindi or Marathi comedy movie on my active OTTs.'],
    ['Trending on Reels & New', 'What is trending on Instagram Reels or newly released in India this week for my profile?']
  ];

  return (
    <section aria-label="CineMate Curator Chat">
      {/* Unified Cinema Concierge Lounge */}
      <div className="glass-card flex h-[calc(100dvh-11.5rem)] min-h-[480px] max-h-[820px] flex-col overflow-hidden rounded-3xl border border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.5)] sm:h-[calc(100dvh-10.5rem)]">
        {/* Slim Concierge Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/icon-192.png?v=a3"
              alt="CineMate"
              className="h-8 w-8 shrink-0 rounded-lg border border-gold/30 object-cover shadow-sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                  Curator
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                  <span className="live-pulse h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Online
                </span>
              </div>
            </div>
          </div>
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
                Ask for tailored India OTT picks, drop 1–5 Reel screenshots, or log what you watched &amp; loved.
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
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="ml-auto max-w-[85%] rounded-2xl rounded-br-md border border-gold/30 bg-gradient-to-br from-gold/20 via-gold/12 to-gold/[0.06] px-4 py-3 text-sm text-white shadow-sm sm:max-w-lg"
              >
                <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
              </motion.div>
            ) : (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 text-sm text-zinc-200 sm:p-5"
              >
                <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-white/[0.06] pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gold">CineMate Curator</span>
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
                </div>

                <div
                  className="space-y-3"
                  dangerouslySetInnerHTML={{ __html: formatChatReplyHtml(m.text) }}
                />

                {(m.recommendations || []).map((r) => {
                  const matchedWl = watchlist.find(
                    (w) => String(w.title || '').toLowerCase() === String(r.title || '').toLowerCase()
                  );
                  const isSaved = Boolean(r.alreadyWatched || matchedWl);
                  const curRating = matchedWl?.rating ? Number(matchedWl.rating) : 5;
                  return (
                    <div
                      key={r.id || r.title}
                      className="mt-4 flex flex-col gap-3.5 rounded-2xl border border-white/10 bg-[#0D101A]/90 p-3.5 transition hover:border-gold/35 sm:flex-row sm:items-center sm:justify-between sm:p-4"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="poster-sheen aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-obsidian shadow-md sm:w-18">
                          <img
                            referrerPolicy="no-referrer"
                            src={r.poster || FALLBACK_POSTER}
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_POSTER;
                            }}
                            alt={r.title}
                            className="h-full w-full object-cover object-top"
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <p className="font-display text-[15px] font-bold leading-snug text-white">
                            {r.title}{' '}
                            {r.year && <span className="font-sans text-xs font-semibold text-gold/90">({r.year})</span>}
                          </p>
                          <p className="text-xs text-zinc-400">
                            {r.ott || 'Check OTT'} • {r.language || 'English'} {r.runtime ? `• ${r.runtime}` : ''}
                          </p>
                          {r.summary && <p className="line-clamp-2 text-xs leading-relaxed text-zinc-300/90">{r.summary}</p>}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {isSaved ? (
                          <>
                            <span className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                              <Check className="h-3.5 w-3.5" />
                              {matchedWl?.status === 'Watched' || r.alreadyWatched ? 'Watched & Loved' : 'In Cinephile'}
                            </span>
                            <select
                              value={curRating}
                              onChange={(e) => onRateTitle(r.title, Number(e.target.value))}
                              className="min-h-[36px] cursor-pointer rounded-xl border border-gold/35 bg-obsidian px-2.5 py-1.5 text-xs font-semibold text-gold"
                            >
                              {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((v) => (
                                <option key={v} value={v}>
                                  Rate: {v} ★
                                </option>
                              ))}
                            </select>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onAddRec(r, 'active')}
                              className="btn-gold-luxury inline-flex min-h-[36px] items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-bold"
                            >
                              <Plus className="h-3.5 w-3.5" /> Cinephile
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddRec(r, 'future')}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-gold/30 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-gold/15"
                            >
                              <Clock className="h-3.5 w-3.5" /> Cinelounge
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onOpenTrailer({
                              title: r.title,
                              year: r.year,
                              type: r.type,
                              key: r.trailerKey
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-gold/40"
                        >
                          <Play className="h-3 w-3 fill-current" /> Trailer
                        </button>
                        {r.url && (
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-gold/40"
                          >
                            OTT <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )
          )}

          {/* Animated Concierge Thinking Indicator */}
          {sending && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="inline-flex items-center gap-3 rounded-2xl border border-gold/25 bg-gold/[0.06] px-4 py-3 text-xs font-medium text-gold"
            >
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gold [animation-delay:-0.25s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gold [animation-delay:-0.12s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gold" />
              </span>
              <span>Curator is checking TMDB India &amp; crafting your pick…</span>
            </motion.div>
          )}
        </div>

        {/* Sleek Single-Row Floating Composer */}
        <div className="border-t border-white/[0.08] bg-[#090B12]/90 p-3 sm:p-4">
          {mediaList.length > 0 && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-xs text-gold">
              <span className="truncate font-medium">
                Attached ({mediaList.length}): {mediaList.map((m) => m.name).join(', ')}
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
            className="flex items-center gap-2 rounded-2xl border border-white/12 bg-obsidian/90 p-1.5 transition focus-within:border-gold/50"
          >
            <label
              title="Upload 1–5 Reels or screenshots"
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
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Curator or drop Reels…"
              className="min-h-[40px] min-w-0 flex-1 bg-transparent px-1.5 text-sm text-white placeholder-zinc-500 focus:outline-none"
            />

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
