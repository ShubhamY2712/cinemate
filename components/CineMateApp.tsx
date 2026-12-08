'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import {
  Film,
  Crown,
  Sparkles,
  Volume2,
  Bell,
  MessageSquare,
  Lock,
  Unlock,
  Settings,
  Play,
  Shuffle,
  Zap,
  Search,
  Check,
  Clock,
  RefreshCw,
  ExternalLink,
  Calendar,
  Star,
  Tv,
  ArrowUpRight,
  Share2,
  Eye,
  Clapperboard,
  Plus,
  BellRing,
  BellOff,
  Send,
  Heart,
  LayoutGrid,
  List,
  Pause,
  ChevronDown,
  Layers,
  Bookmark,
  XCircle,
  X
} from 'lucide-react';
import type { ChatMessage, ProfileMemory, RadarItem, RecommendedItem, WatchlistItem } from '@/lib/types';
import { AVATAR_DATA_URI, FALLBACK_POSTER, PROFILE_MOODS, SEED_WATCHLIST } from '@/lib/seed';
import { formatStars, getReleaseAlertInfo, isStaleForBell, normalizeGenresForDisplay, normalizeMoodsForDisplay, ottBadgeClass, formatLanguagePill, splitOttList } from '@/lib/formatChat';
import { generateAndShareCard } from '@/lib/shareCard';
import { computeVaultTasteDna, isGoatItem } from '@/lib/tasteDna';
import { GoatCrestIcon } from '@/components/GoatCrestIcon';
import CuratorChat from './CuratorChat';
import { LuxuryBackdropPlate, SmartPosterImg } from './LuxuryPosterFallback';
import { getCanonicalOttUrl, handleSmartWatchClick } from '@/lib/watchLink';
import { GUEST_DEMO_CINEPICKS } from '@/lib/guestShowcase';
import {
  CORE_GENRES,
  CORE_MOODS,
  DetailDrawer,
  HalfWatchedModal,
  PickForMeModal,
  DismissRecModal,
  PinModal,
  SettingsModal,
  TrailerModal,
  WatchedRatingModal,
  PostWatchModal,
  WrappedModal
} from './Modals';

type PageTab = 'watchlist' | 'recommended' | 'cinebell' | 'chat';

function formatEditorialDate(iso?: string): { month: string; day: string; short: string; full: string } | null {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return null;
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const day = String(d.getDate());
  return {
    month: month.toUpperCase(),
    day,
    short: `${month} ${day}`,
    full: `${month} ${day}, ${d.getFullYear()}`
  };
}

function formatCountdownDHM(releaseDate: string, nowMs: number): string {
  if (!releaseDate) return 'Coming Soon';
  const target = new Date(`${releaseDate.slice(0, 10)}T00:00:00+05:30`).getTime();
  if (isNaN(target)) return 'Coming Soon';
  const diffMs = target - nowMs;
  if (diffMs <= 0) return 'Today';
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

function getCountdownParts(releaseDate: string, nowMs: number): { days: string; hours: string; mins: string; isToday: boolean } | null {
  if (!releaseDate) return null;
  const target = new Date(`${releaseDate.slice(0, 10)}T00:00:00+05:30`).getTime();
  if (isNaN(target)) return null;
  const diffMs = target - nowMs;
  if (diffMs <= 0) return { days: '00', hours: '00', mins: '00', isToday: true };
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    mins: String(mins).padStart(2, '0'),
    isToday: false
  };
}

const STORAGE_KEY = 'cinemate_v3_cache';
const PIN_SESSION_KEY = 'cinemate_pin_v3';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function CineMateApp() {
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [widePosterIds, setWidePosterIds] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);
  const [activePage, setActivePage] = useState<PageTab>('watchlist');
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(SEED_WATCHLIST as WatchlistItem[]);
  const [recommended, setRecommended] = useState<RecommendedItem[]>([]);
  const [cineradar, setCineradar] = useState<RadarItem[]>([]);
  const [radarBusyId, setRadarBusyId] = useState<string>('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [profileMemory, setProfileMemory] = useState<ProfileMemory>({
    watchedAndLoved: [],
    watchedRatings: {},
    extraGenres: [],
    extraMoods: [],
    tasteNotes: ''
  });

  const [spotlightId, setSpotlightId] = useState<string>('');
  const [spotlightMeta, setSpotlightMeta] = useState<{ backdrop?: string; voteAverage?: string; trailerKey?: string } | null>(null);
  const [spotlightPaused, setSpotlightPaused] = useState(false);
  const [search, setSearch] = useState('');
  const [vibeMode, setVibeMode] = useState(false);
  const [vibeBusy, setVibeBusy] = useState(false);
  const [vibeMap, setVibeMap] = useState<Record<string, { vibePct: number; dnaPct?: number; score: number }>>({});
  const [dnaMatchMap, setDnaMatchMap] = useState<Record<string, number>>({});

  useEffect(() => {
    fetch('/api/insights?action=dnaMatches')
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && d.matches) setDnaMatchMap(d.matches);
      })
      .catch(() => {});
  }, []);

  const runVibeSearch = async (qStr?: string) => {
    const q = String(qStr !== undefined ? qStr : search).trim();
    if (!q) {
      setVibeMap({});
      return;
    }
    setVibeBusy(true);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vibeSearch', query: q, scope: isVaultTab ? 'watched' : 'all' })
      });
      const d = await res.json();
      if (d?.ok && Array.isArray(d.matches)) {
        const next: Record<string, { vibePct: number; dnaPct?: number; score: number }> = {};
        const nextDna: Record<string, number> = { ...dnaMatchMap };
        for (const m of d.matches) {
          next[m.id] = { vibePct: m.vibePct, dnaPct: m.dnaPct, score: m.score };
          if (m.dnaPct) nextDna[m.id] = m.dnaPct;
        }
        setVibeMap(next);
        setDnaMatchMap(nextDna);
      }
    } finally {
      setVibeBusy(false);
    }
  };
  const [ottFilter, setOttFilter] = useState('All');
  const [genreFilter, setGenreFilter] = useState('All');
  const [moodFilter, setMoodFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const isVaultTab = statusFilter === 'Watched' || statusFilter === 'GOAT';
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);
  const [showFuture, setShowFuture] = useState(false);
  const [showRadar, setShowRadar] = useState(false);
  const [detailRadarItem, setDetailRadarItem] = useState<RadarItem | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  useEffect(() => {
    try {
      const savedView = localStorage.getItem('cinemate_view_mode');
      if (savedView === 'grid' || savedView === 'list') setViewMode(savedView);
    } catch {}
  }, []);

  const changeViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    try {
      localStorage.setItem('cinemate_view_mode', mode);
    } catch {}
  };

  const [unlockedPin, setUnlockedPin] = useState<string>('');
  const [isOwnerDevice, setIsOwnerDevice] = useState<boolean>(false);
  const [ownerHydrated, setOwnerHydrated] = useState<boolean>(false);
  const [demoDismissedIds, setDemoDismissedIds] = useState<string[]>([]);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const guestPreview = ownerHydrated && !unlockedPin && !isOwnerDevice;
  const pendingActionRef = useRef<((pin: string) => void) | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pick2Open, setPick2Open] = useState(false);
  const [trailerState, setTrailerState] = useState<{ title: string; year?: string; type?: string; key?: string; skipAutoFetch?: boolean } | null>(null);
  const [detailItem, setDetailItem] = useState<WatchlistItem | null>(null);
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null);
  const [postWatchItem, setPostWatchItem] = useState<WatchlistItem | null>(null);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [watchedModalItem, setWatchedModalItem] = useState<WatchlistItem | null>(null);
  const [halfModalItem, setHalfModalItem] = useState<WatchlistItem | null>(null);
  const [dismissModalItem, setDismissModalItem] = useState<(RecommendedItem | WatchlistItem) | null>(null);
  const [dismissModalSource, setDismissModalSource] = useState<'recommended' | 'cinelounge' | 'cinephile'>('recommended');
  const [showAllStars, setShowAllStars] = useState(false);
  const [pendingChatPrompt, setPendingChatPrompt] = useState('');
  const [sharedIncoming, setSharedIncoming] = useState<{ text?: string; files?: File[] } | null>(null);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushConfigured, setPushConfigured] = useState(false);
  const [pushPublicKey, setPushPublicKey] = useState('');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushTestBusy, setPushTestBusy] = useState(false);
  const [pushMenuOpen, setPushMenuOpen] = useState(false);
  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [radioBusy, setRadioBusy] = useState(false);
  const [radioPlaying, setRadioPlaying] = useState(false);
  const [radioData, setRadioData] = useState<{ script: string; audioSrc: string } | null>(null);
  const [radioScriptOpen, setRadioScriptOpen] = useState(false);
  const radioAudioRef = React.useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!statusMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) {
        setStatusMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStatusMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [statusMenuOpen]);

  const handleToggleRadio = async (forceRefresh = false) => {
    if (!forceRefresh && radioData?.audioSrc) {
      if (radioPlaying && radioAudioRef.current) {
        radioAudioRef.current.pause();
        setRadioPlaying(false);
        return;
      }
      if (!radioAudioRef.current) radioAudioRef.current = new Audio(radioData.audioSrc);
      else radioAudioRef.current.src = radioData.audioSrc;
      radioAudioRef.current.onended = () => setRadioPlaying(false);
      await radioAudioRef.current.play();
      setRadioPlaying(true);
      return;
    }
    setRadioBusy(true);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'radioBriefing', force: forceRefresh })
      });
      const d = await res.json();
      if (d?.ok && d.audioBase64) {
        const src = `data:${d.mimeType || 'audio/wav'};base64,${d.audioBase64}`;
        setRadioData({ script: d.script || '', audioSrc: src });
        if (!radioAudioRef.current) radioAudioRef.current = new Audio(src);
        else radioAudioRef.current.src = src;
        radioAudioRef.current.onended = () => setRadioPlaying(false);
        await radioAudioRef.current.play();
        setRadioPlaying(true);
      } else {
        showToast(d?.error || 'Could not tune Radio CineMate right now.');
      }
    } catch {
      showToast('Network error loading Radio CineMate.');
    } finally {
      setRadioBusy(false);
    }
  };
  type ToastTone = 'success' | 'gold' | 'alert' | 'error';
  interface ToastItem {
    id: string;
    message: string;
    tone: ToastTone;
    duration: number;
  }
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const inferToastTone = (msg: string): ToastTone => {
    if (/(?:error|failed|could not|unable|locked|incorrect|invalid|network|wrong)/i.test(msg)) return 'error';
    if (/(?:cinebell|push|alert|shift|premiere|returning|notification)/i.test(msg)) return 'alert';
    if (/(?:verdict|dna|wrapped|radio|cinepick|curator|recap|universe|ai)/i.test(msg)) return 'gold';
    return 'success';
  };

  const showToast = (msg: string, explicitTone?: ToastTone) => {
    const clean = String(msg || '').trim();
    if (!clean) return;
    const tone = explicitTone || inferToastTone(clean);
    const duration = tone === 'error' ? 4200 : 3400;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => {
      const deduped = prev.filter((t) => t.message !== clean);
      return [...deduped.slice(-2), { id, message: clean, tone, duration }];
    });
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  };

  const fetchLiveState = (pinHeader?: string) => {
    const headers: Record<string, string> = {};
    if (pinHeader) headers['x-cinemate-pin'] = pinHeader;
    fetch('/api/state', { cache: 'no-store', headers })
      .then((r) => r.json())
      .then((d) => {
        if (!d?.ok) return;
        if (Array.isArray(d.cineradar)) setCineradar(d.cineradar);
        if (Array.isArray(d.watchlist) && d.watchlist.length) {
          setWatchlist(d.watchlist);
          try {
            localStorage.setItem(
              STORAGE_KEY,
              JSON.stringify({ watchlist: d.watchlist, recommended: d.recommended || [] })
            );
          } catch {}
        }
        if (Array.isArray(d.recommended)) setRecommended(d.recommended);
        if (Array.isArray(d.chatHistory)) setChatHistory(d.chatHistory);
        if (d.profileMemory) setProfileMemory(d.profileMemory);
      })
      .catch(() => {});
  };

  // Load cache + live Upstash state
  useEffect(() => {
    let savedPin = '';
    try {
      savedPin = sessionStorage.getItem(PIN_SESSION_KEY) || '';
      if (savedPin) {
        setUnlockedPin(savedPin);
        setIsOwnerDevice(true);
        localStorage.setItem('cinemate_owner_device', '1');
      } else if (localStorage.getItem('cinemate_owner_device') === '1') {
        setIsOwnerDevice(true);
      }
      setOwnerHydrated(true);
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed.watchlist) && parsed.watchlist.length) setWatchlist(parsed.watchlist);
        if (Array.isArray(parsed.recommended)) setRecommended(parsed.recommended);
      }
    } catch {}

    fetchLiveState(savedPin);
  }, []);

  // Register Service Worker, check Web Push subscription, and handle ?tab= / Native Share Target
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setPushSupported(canPush);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    fetch('/api/push', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && d.configured && d.publicKey) {
          setPushConfigured(true);
          setPushPublicKey(d.publicKey);
        }
      })
      .catch(() => {});

    if (canPush) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushEnabled(Boolean(sub)))
        .catch(() => {});
    }

    // Handle deep-link ?tab= and Android/Desktop Native Share Target (?shared=1 / ?sharedText=)
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'watchlist' || tabParam === 'recommended' || tabParam === 'cinebell' || tabParam === 'chat') {
      setActivePage(tabParam);
    }

    const isShared = params.get('shared') === '1';
    const fallbackSharedText = params.get('sharedText') || '';

    if (isShared && 'caches' in window) {
      setActivePage('chat');
      (async () => {
        try {
          const cache = await caches.open('cinemate-share-v1');
          const metaRes = await cache.match('/__shared_meta');
          if (metaRes) {
            const meta = await metaRes.json();
            const parts = [meta.title, meta.text, meta.url].filter(Boolean);
            const combinedText = parts.join('\n').trim() || fallbackSharedText;
            const loadedFiles: File[] = [];
            if (Array.isArray(meta.files)) {
              for (const fm of meta.files) {
                try {
                  const fileRes = await cache.match(fm.key);
                  if (fileRes) {
                    const blob = await fileRes.blob();
                    loadedFiles.push(new File([blob], fm.name || 'shared.jpg', { type: fm.type || blob.type || 'image/jpeg' }));
                  }
                } catch {}
              }
            }
            const keys = await cache.keys();
            await Promise.all(keys.map((k) => cache.delete(k)));
            if (combinedText || loadedFiles.length) {
              setSharedIncoming({
                text:
                  combinedText ||
                  'Identify these titles, check India OTT availability & tell me if they fit my profile.',
                files: loadedFiles
              });
            }
          } else if (fallbackSharedText) {
            setSharedIncoming({ text: fallbackSharedText });
          }
        } catch {
          if (fallbackSharedText) setSharedIncoming({ text: fallbackSharedText });
        }
      })();
      window.history.replaceState({}, '', window.location.pathname);
    } else if (fallbackSharedText) {
      setActivePage('chat');
      setSharedIncoming({ text: fallbackSharedText });
      window.history.replaceState({}, '', window.location.pathname);
    } else if (tabParam) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleTogglePush = async () => {
    if (!pushSupported) {
      showToast('Push notifications are not supported in this browser.');
      return;
    }
    if (!pushConfigured || !pushPublicKey) {
      showToast('Push alerts are not configured on the server yet.');
      return;
    }
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (pushEnabled && existing) {
        const endpoint = existing.endpoint;
        await existing.unsubscribe();
        await fetch('/api/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'unsubscribe', endpoint })
        });
        setPushEnabled(false);
        showToast('Cinebell Push Alerts disabled on this device.');
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          showToast('Notification permission blocked — allow notifications in browser settings.');
          return;
        }
        const sub =
          existing ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(pushPublicKey) as any
          }));
        const res = await fetch('/api/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'subscribe',
            subscription: sub.toJSON(),
            deviceLabel: navigator.userAgent.slice(0, 80)
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to subscribe');
        setPushEnabled(true);
        showToast('Cinebell Push Alerts enabled on this device! 🔔');
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not update push alert settings.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushTestBusy(true);
    try {
      const res = await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test' })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Test push failed');
      if (data.sent > 0) {
        showToast(`Test alert sent to ${data.sent} subscribed device${data.sent > 1 ? 's' : ''}! 🔔`);
      } else {
        showToast('No active device subscriptions found — enable alerts first.');
      }
    } catch (err: any) {
      showToast(err?.message || 'Test alert failed.');
    } finally {
      setPushTestBusy(false);
    }
  };

  const persistCache = (wl: WatchlistItem[], recs: RecommendedItem[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ watchlist: wl, recommended: recs }));
    } catch {}
  };

  const apiPost = async (payload: Record<string, any>, pinOverride?: string) => {
    const res = await fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, pin: pinOverride || unlockedPin })
    });
    return res.json();
  };

  const requireUnlock = (fn: (pin: string) => void) => {
    if (unlockedPin) {
      fn(unlockedPin);
    } else {
      pendingActionRef.current = fn;
      setPinModalOpen(true);
    }
  };

  const handleVerifyPin = async (pin: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await apiPost({ action: 'verifyPin' }, pin);
    if (res?.ok) {
      setUnlockedPin(pin);
      setIsOwnerDevice(true);
      try {
        sessionStorage.setItem(PIN_SESSION_KEY, pin);
        localStorage.setItem('cinemate_owner_device', '1');
      } catch {}
      fetchLiveState(pin);
      showToast('Edit Mode unlocked!');
      if (pendingActionRef.current) {
        const cb = pendingActionRef.current;
        pendingActionRef.current = null;
        cb(pin);
      }
      return { ok: true };
    }
    return { ok: false, error: res?.error || 'Incorrect 4-digit PIN.' };
  };

  // Accurate pools (Audit Fix #1: Watchlist badge & active pool exclude Watched Vault!)
  const activePool = useMemo(
    () => watchlist.filter((x) => x.section !== 'future' && !isStaleForBell(x) && x.status !== 'Watched'),
    [watchlist]
  );
  const hasWatchedSeasons = (x: WatchlistItem): boolean =>
    Boolean(
      (Array.isArray(x.parts) && x.parts.some((p) => p.status === 'Watched')) ||
        /^watched\s+s\d/i.test(String(x.progressNote || '').trim())
    );

  const getSeasonBadgeInfo = (x: WatchlistItem): { upNextLabel: string | null; watchedLabel: string | null } => {
    const note = String(x.progressNote || '').trim();
    const upMatch = note.match(/Up Next:\s*([^•]+)/i);
    const wMatch = note.match(/Watched\s+(S[^•]+)/i);
    let upNextLabel = upMatch ? `Up Next: ${upMatch[1].trim()}` : null;
    let watchedLabel = wMatch ? wMatch[1].trim() : null;
    if ((!upNextLabel || !watchedLabel) && Array.isArray(x.parts) && x.parts.length >= 2) {
      const wParts = x.parts.filter((pt) => pt.status === 'Watched').map((pt) => pt.label);
      const rParts = x.parts.filter((pt) => pt.status !== 'Watched').map((pt) => pt.label);
      if (!watchedLabel && wParts.length) {
        watchedLabel = wParts.length > 1 ? `${wParts[0]}–${wParts[wParts.length - 1]}` : wParts[0];
      }
      if (!upNextLabel && rParts.length) {
        upNextLabel =
          rParts.length > 1 ? `Up Next: ${rParts[0]}–${rParts[rParts.length - 1]}` : `Up Next: ${rParts[0]}`;
      }
    }
    return { upNextLabel, watchedLabel };
  };

  const watchedVaultPool = useMemo(
    () => watchlist.filter((x) => x.status === 'Watched' || (x.status === 'Half-Watched' && hasWatchedSeasons(x))),
    [watchlist]
  );
  const futurePool = useMemo(() => watchlist.filter((x) => x.section === 'future'), [watchlist]);
  const futureMovies = useMemo(() => futurePool.filter((x) => x.type !== 'series'), [futurePool]);
  const futureSeries = useMemo(() => futurePool.filter((x) => x.type === 'series'), [futurePool]);
  const staleBellItems = useMemo(() => watchlist.filter(isStaleForBell), [watchlist]);
  const releaseAlerts = useMemo(() => {
    const wl = watchlist
      .filter((x) => x.status !== 'Watched')
      .map((item) => ({ item, source: 'watchlist' as const, info: getReleaseAlertInfo(item, 'watchlist') }));
    return wl.filter((x) => x.info !== null);
  }, [watchlist]);

  const seasonAlerts = useMemo(() => {
    const favSet = new Set(
      (profileMemory?.watchedAndLoved || []).map((t) =>
        String(t || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase()
      )
    );
    const chapterPool = watchlist.filter((x) => x.status === 'Watched' || x.status === 'Half-Watched');
    const sorted = chapterPool
      .filter((x) => {
        if (x.nextChapter) {
          // Only show dated or live chapters in New Chapters; undated TBA items live in Cineradar
          return Boolean(x.nextChapter.isLive || x.nextChapter.releaseDate || x.nextChapter.theatricalDate);
        }
        return Boolean(x.nextSeasonAlert && !/date tba|confirmed \(/i.test(x.nextSeasonAlert));
      })
      .sort((a, b) => {
        const aLive = a.nextChapter?.isLive ? 1 : 0;
        const bLive = b.nextChapter?.isLive ? 1 : 0;
        if (bLive !== aLive) return bLive - aLive;
        const aFav = favSet.has(String(a.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase()) ? 1 : 0;
        const bFav = favSet.has(String(b.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase()) ? 1 : 0;
        return bFav - aFav;
      });
    const seenChapters = new Set<string>();
    return sorted.filter((x) => {
      const key = String(x.nextChapter?.title || x.title || '').trim().toLowerCase();
      if (!key || seenChapters.has(key)) return false;
      seenChapters.add(key);
      return true;
    });
  }, [watchlist, profileMemory]);

  const theatreCountdownItems = useMemo(() => {
    const isTheatreItem = (x: any) => {
      const badge = String(x.badge || '').toLowerCase();
      const ott = String(x.ott || '').toLowerCase();
      const hook = String(x.hook || x.summary || '').toLowerCase();
      const isTrueTheatrical =
        badge.includes('theatre') ||
        badge.includes('theater') ||
        ott.includes('theatre') ||
        ott.includes('theater') ||
        (hook.includes('theatrical') && Boolean(x.releaseDate));
      if (!isTrueTheatrical) return false;
      if (x.releaseDate && !isNaN(new Date(x.releaseDate).getTime())) {
        const diffDays = Math.ceil((new Date(x.releaseDate).getTime() - Date.now()) / 86400000);
        // Consistent 7-day Streaming Now window and 30-day Premiere Calendar window
        return diffDays >= -7 && diffDays <= 30;
      }
      return true;
    };
    const fromWl = watchlist
      .filter((x) => x.status !== 'Watched' && isTheatreItem(x))
      .map((item) => ({ item, source: 'Watchlist / Chat' as const }));
    const seen = new Set<string>();
    return fromWl.filter(({ item }) => {
      const k = String(item.title || '').toLowerCase().trim();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [watchlist]);

  const cinebellBuckets = useMemo(() => {
    type BellEntry = {
      id: string;
      item: WatchlistItem | RecommendedItem;
      isWatchlist: boolean;
      isTheatre: boolean;
      source: 'Watchlist' | 'Cinepicks';
      releaseDate: string;
      diffDays: number | null;
      countdownLabel: string;
      isLive: boolean;
      summary: string;
    };

    const live: BellEntry[] = [];
    const upcoming: BellEntry[] = [];
    const seen = new Set<string>();

    const pushEntry = (entry: BellEntry) => {
      const k = String(entry.item.title || '').toLowerCase().trim();
      if (!k || seen.has(k)) return;
      seen.add(k);
      if (entry.isLive) live.push(entry);
      else upcoming.push(entry);
    };

    // 1. Theatre -> India OTT items (only move to Streaming Now when an actual OTT date arrives, never theatre-only)
    for (const { item: t, source } of theatreCountdownItems) {
      const isTheatreOnlyOtt = /theatre|theater/i.test(String(t.ott || ''));
      const diffDays = t.releaseDate
        ? Math.ceil((new Date(t.releaseDate).getTime() - Date.now()) / 86400000)
        : null;
      const isLive = !isTheatreOnlyOtt && diffDays !== null && diffDays <= 0;
      const countdownLabel = isLive
        ? 'Streaming Now'
        : diffDays === null
        ? 'Theatre → OTT'
        : diffDays === 1
        ? 'Tomorrow'
        : diffDays <= 14
        ? `In ${diffDays}d`
        : `~${Math.ceil(diffDays / 7)} Weeks`;
      pushEntry({
        id: t.id,
        item: t,
        isWatchlist: true,
        isTheatre: true,
        source: 'Watchlist',
        releaseDate: t.releaseDate || '',
        diffDays,
        countdownLabel,
        isLive,
        summary: String((t as any).summary || (t as any).hook || '')
      });
    }

    // 2. Upcoming & New Releases from Watchlist
    for (const { item, info } of releaseAlerts) {
      const diffDays = item.releaseDate
        ? Math.ceil((new Date(item.releaseDate).getTime() - Date.now()) / 86400000)
        : null;
      const isLive = info?.badge === 'Streaming Now' || (diffDays !== null && diffDays <= 0);
      const countdownLabel = isLive
        ? 'Streaming Now'
        : diffDays === null
        ? info?.badge || 'Upcoming'
        : diffDays === 1
        ? 'Tomorrow'
        : `In ${diffDays}d`;
      pushEntry({
        id: item.id,
        item,
        isWatchlist: true,
        isTheatre: false,
        source: 'Watchlist',
        releaseDate: item.releaseDate || '',
        diffDays,
        countdownLabel,
        isLive,
        summary: String((item as any).hook || (item as any).summary || '')
      });
    }

    // Sort upcoming soonest first
    upcoming.sort((a, b) => (a.diffDays ?? 999) - (b.diffDays ?? 999));
    // Sort live most recent first
    live.sort((a, b) => (b.diffDays ?? -999) - (a.diffDays ?? -999));

    return { live, upcoming };
  }, [theatreCountdownItems, releaseAlerts]);

  const totalBellCount = staleBellItems.length + cinebellBuckets.live.length + cinebellBuckets.upcoming.length + seasonAlerts.length;

  // Dynamic filter dropdown options
  const ottOptions = useMemo(() => {
    const s = new Set<string>();
    watchlist.forEach((x) => {
      if (x.ott && x.ott !== 'Check OTT') {
        splitOttList(x.ott).forEach((plat) => {
          if (plat && plat !== 'Check OTT') s.add(plat);
        });
      }
    });
    return ['All', ...Array.from(s).sort()];
  }, [watchlist]);

  const genreOptions = useMemo(() => {
    const map = new Map<string, string>();
    const add = (val?: string) => {
      const v = String(val || '').trim();
      if (!v || v.toLowerCase() === 'watched & loved') return;
      const key = v.toLowerCase();
      if (!map.has(key)) map.set(key, v);
    };
    CORE_GENRES.forEach(add);
    (profileMemory?.extraGenres || []).forEach(add);
    return ['All', ...Array.from(map.values()).sort((x, y) => x.localeCompare(y))];
  }, [profileMemory]);

  const moodOptions = useMemo(() => {
    const map = new Map<string, string>();
    const add = (val?: string) => {
      const v = String(val || '').trim();
      if (!v) return;
      const key = v.toLowerCase();
      if (!map.has(key)) map.set(key, v);
    };
    CORE_MOODS.forEach(add);
    (profileMemory?.extraMoods || []).forEach(add);
    return Array.from(map.values());
  }, [profileMemory]);

  const matchesFilters = (item: WatchlistItem) => {
    const normGenres = normalizeGenresForDisplay(item.genres, profileMemory?.extraGenres || [], false);
    const normMoods = normalizeMoodsForDisplay(item.mood, profileMemory?.extraMoods || [], false);
    if (search.trim()) {
      if (vibeMode && Object.keys(vibeMap).length > 0) {
        if (!vibeMap[item.id]) return false;
      } else {
        const q = search.toLowerCase();
        const hay = `${item.title} ${item.hook || ''} ${normGenres.join(' ')} ${normMoods.join(' ')} ${item.ott || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
    }
    if (ottFilter !== 'All' && !(item.ott || '').toLowerCase().includes(ottFilter.toLowerCase())) return false;
    if (genreFilter !== 'All' && !normGenres.some((g) => g.toLowerCase() === genreFilter.toLowerCase())) return false;
    if (moodFilter !== 'All' && !normMoods.some((m) => m.toLowerCase() === moodFilter.toLowerCase())) return false;
    const st = item.status || 'To Watch';
    if (statusFilter === 'All') {
      if (st === 'Watched') return false;
    } else if (isVaultTab) {
      if (st !== 'Watched' && !(st === 'Half-Watched' && hasWatchedSeasons(item))) return false;
      if (statusFilter === 'GOAT' && !isGoatItem(item)) return false;
    } else if (st !== statusFilter) {
      return false;
    }
    return true;
  };

  const getDisplayYear = (it: WatchlistItem) => {
    if (Array.isArray(it.parts) && it.parts.length >= 2) {
      const yrs = it.parts
        .map((p) => String(p.year || '').match(/\d{4}/)?.[0])
        .filter((y): y is string => Boolean(y))
        .sort();
      if (yrs.length >= 2) {
        return yrs[0] === yrs[yrs.length - 1] ? yrs[0] : `${yrs[0]}–${yrs[yrs.length - 1]}`;
      }
    }
    return it.year || '';
  };

  const displayPool = isVaultTab ? watchedVaultPool : activePool;
  const sortByVibe = (arr: WatchlistItem[]) => {
    if (!vibeMode || !Object.keys(vibeMap).length) return arr;
    return [...arr].sort((a, b) => (vibeMap[b.id]?.score || 0) - (vibeMap[a.id]?.score || 0));
  };
  const filteredMovies = useMemo(
    () => sortByVibe(displayPool.filter((x) => x.type !== 'series' && matchesFilters(x))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayPool, search, ottFilter, genreFilter, moodFilter, statusFilter, vibeMode, vibeMap]
  );
  const filteredSeries = useMemo(
    () => sortByVibe(displayPool.filter((x) => x.type === 'series' && matchesFilters(x))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayPool, search, ottFilter, genreFilter, moodFilter, statusFilter, vibeMode, vibeMap]
  );

  // Spotlight — Streaming-only guard + Semantic DNA Match + Daily IST rotation
  const spotlightPool = useMemo(() => {
    const todayIst = new Date(nowTick + 5.5 * 3600000).toISOString().slice(0, 10);
    const toWatch = activePool.filter((x) => (x.status || 'To Watch') === 'To Watch');
    const streamingReady = toWatch.filter((x) => {
      if (!x.releaseDate) return true;
      const m = String(x.releaseDate).match(/^(\d{4}-\d{2}-\d{2})/);
      if (!m) return true;
      return m[1] <= todayIst;
    });
    return streamingReady.length > 0 ? streamingReady : toWatch;
  }, [activePool, nowTick]);

  const spotlightSlides = useMemo(() => {
    if (spotlightPool.length <= 5) return spotlightPool;
    const extraG = profileMemory?.extraGenres || [];
    const extraM = profileMemory?.extraMoods || [];
    const favSet = new Set(
      (profileMemory?.watchedAndLoved || []).map((t) =>
        String(t || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase()
      )
    );
    const genreWeights: Record<string, number> = {};
    const moodWeights: Record<string, number> = {};
    watchedVaultPool.forEach((w) => {
      const baseTitle = String(w.title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
      const weight = Math.max(1, Number(w.rating || 4)) + (favSet.has(baseTitle) ? 2.5 : 0);
      normalizeGenresForDisplay(w.genres, extraG, false).forEach((g) => {
        genreWeights[g] = (genreWeights[g] || 0) + weight;
      });
      normalizeMoodsForDisplay(w.mood, extraM, false).forEach((m) => {
        moodWeights[m] = (moodWeights[m] || 0) + weight;
      });
    });

    const rawDnaScores = spotlightPool.map((item) => {
      let dna = 0;
      normalizeGenresForDisplay(item.genres, extraG, false).forEach((g) => {
        dna += genreWeights[g] || 0;
      });
      normalizeMoodsForDisplay(item.mood, extraM, false).forEach((m) => {
        dna += (moodWeights[m] || 0) * 1.15;
      });
      return dna;
    });
    const maxDna = Math.max(1, ...rawDnaScores);
    const now = nowTick;
    const todayIst = new Date(nowTick + 5.5 * 3600000).toISOString().slice(0, 10);

    const dailySeed = (idStr: string) => {
      const s = `${todayIst}:${idStr}`;
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return ((h >>> 0) % 1000) / 100; // 0..9.99
    };

    return spotlightPool
      .map((item, idx) => {
        // 45% Semantic Taste DNA (live gemini-embedding-2 dnaMatchMap when available, fallback to weighted genre/mood)
        const semanticPct = dnaMatchMap[item.id];
        const fallbackPct = (rawDnaScores[idx] / maxDna) * 100;
        const blendedDnaPct = Number.isFinite(semanticPct) ? semanticPct * 0.75 + fallbackPct * 0.25 : fallbackPct;
        const dnaScore = (blendedDnaPct / 100) * 45;
        // 30% TMDB Quality Rating
        const tmdbNum = parseFloat(String(item.voteAverage || '0'));
        const tmdbScore = ((Number.isFinite(tmdbNum) && tmdbNum > 0 ? tmdbNum : 6.5) / 10) * 30;
        // 15% Widescreen Backdrop & Recent Drop Freshness
        let craftScore = item.backdrop ? 10 : 0;
        if (item.releaseDate) {
          const diffDays = Math.ceil((new Date(item.releaseDate).getTime() - now) / 86400000);
          if (Number.isFinite(diffDays) && diffDays <= 0 && diffDays >= -30) craftScore += 5;
        }
        // 10% Daily IST Rotation so Tonight's Feature stays fresh every evening
        const dailyScore = dailySeed(item.id || item.title);
        return {
          item,
          score: dnaScore + tmdbScore + craftScore + dailyScore,
          tmdbNum: Number.isFinite(tmdbNum) ? tmdbNum : 0,
          idx
        };
      })
      .sort((a, b) => b.score - a.score || b.tmdbNum - a.tmdbNum || a.idx - b.idx)
      .slice(0, 5)
      .map((x) => x.item);
  }, [spotlightPool, watchedVaultPool, profileMemory, dnaMatchMap, nowTick]);
  const spotlight = useMemo(
    () => spotlightPool.find((x) => x.id === spotlightId) || spotlightSlides[0] || spotlightPool[0] || null,
    [spotlightPool, spotlightSlides, spotlightId]
  );

  useEffect(() => {
    if (activePage !== 'watchlist' || spotlightPaused || spotlightSlides.length <= 1) return;
    const timer = setInterval(() => {
      setSpotlightId((cur) => {
        const idx = spotlightSlides.findIndex((x) => x.id === cur);
        const nextIdx = idx >= 0 ? (idx + 1) % spotlightSlides.length : 1 % spotlightSlides.length;
        return spotlightSlides[nextIdx].id;
      });
    }, 9000);
    return () => clearInterval(timer);
  }, [activePage, spotlightPaused, spotlightSlides]);

  useEffect(() => {
    if (!spotlight?.title) return;
    if (spotlight.backdrop && spotlight.voteAverage) {
      setSpotlightMeta({ backdrop: spotlight.backdrop, voteAverage: spotlight.voteAverage, trailerKey: spotlight.trailerKey });
      return;
    }
    let alive = true;
    setSpotlightMeta(null);
    const qs = new URLSearchParams({
      action: 'details',
      title: spotlight.title,
      year: String(spotlight.year || ''),
      type: spotlight.type || 'auto'
    });
    fetch(`/api/state?${qs.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (alive && d?.ok && d.details) {
          setSpotlightMeta({
            backdrop: d.details.backdrop || '',
            voteAverage: d.details.voteAverage || '',
            trailerKey: d.details.trailerKey || ''
          });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [spotlight?.id, spotlight?.title, spotlight?.year, spotlight?.type, spotlight?.backdrop, spotlight?.voteAverage, spotlight?.trailerKey]);

  const shuffleSpotlight = () => {
    if (spotlightPool.length <= 1) return;
    const others = spotlightPool.filter((x) => x.id !== spotlight?.id);
    setSpotlightId(others[Math.floor(Math.random() * others.length)].id);
  };

  const isFavouriteTitle = (title?: string) => {
    const base = String(title || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase();
    if (!base) return false;
    return (profileMemory?.watchedAndLoved || []).some(
      (t) => String(t || '').replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() === base
    );
  };

  // Taste DNA for Watched Vault (shared weighted Signature Genre & Crown Jewel engine)
  const vaultDna = useMemo(
    () => computeVaultTasteDna(watchedVaultPool, profileMemory),
    [watchedVaultPool, profileMemory]
  );

  const handleToggleFavouriteFromVault = (target: { title: string; year?: string }) => {
    requireUnlock(async (pin) => {
      const res = await apiPost({ action: 'toggleFavourite', title: target.title, year: target.year || '' }, pin);
      if (res?.ok && res.profileMemory) {
        setProfileMemory(res.profileMemory);
        showToast(
          res.isFavourite
            ? `Added ${target.title} to Favourites & Taste Profile!`
            : `Removed ${target.title} from Favourites.`
        );
      }
    });
  };

  // Actions
  const handleSaveWatched = (
    rating: number,
    review: string,
    meta?: {
      status?: 'Watched' | 'Half-Watched';
      isMasterpiece?: boolean;
      parts?: Array<{ label: string; title: string; year?: string; status: string; rating?: number; isMasterpiece?: boolean }>;
      progressNote?: string;
    }
  ) => {
    if (!watchedModalItem) return;
    const target = watchedModalItem;
    setWatchedModalItem(null);
    requireUnlock(async (pin) => {
      const nextStatus: 'Watched' | 'Half-Watched' = meta?.status || 'Watched';
      const watchedAt = nextStatus === 'Watched' ? new Date().toISOString().slice(0, 10) : target.watchedAt || '';
      const nextParts = meta?.parts !== undefined ? meta.parts : target.parts;
      const nextProgress = meta?.progressNote !== undefined ? meta.progressNote : nextStatus === 'Watched' ? '' : target.progressNote || '';
      const nextGoat = meta?.isMasterpiece !== undefined ? Boolean(meta.isMasterpiece) : Boolean(target.isMasterpiece && rating >= 5);
      const next = watchlist.map((x) =>
        x.id === target.id
          ? {
              ...x,
              status: nextStatus,
              rating,
              isMasterpiece: nextGoat,
              userReview: review,
              watchedAt,
              parts: nextParts,
              progressNote: nextProgress
            }
          : x
      );
      setWatchlist(next);
      persistCache(next, recommended);
      await apiPost(
        {
          action: 'updateStatus',
          id: target.id,
          status: nextStatus,
          rating,
          isMasterpiece: nextGoat,
          userReview: review,
          watchedAt,
          parts: nextParts,
          progressNote: nextProgress
        },
        pin
      );
      if (nextGoat) {
        showToast(`Crowned ${target.title} as GOAT (5.0★+) in Watched Vault!`, 'gold');
      } else if (nextStatus === 'Half-Watched' && nextProgress) {
        showToast(`Saved ${target.title} (★ ${rating.toFixed(1)} • ${nextProgress})`);
      } else {
        showToast(`Saved ${target.title} (★ ${rating.toFixed(1)}) to Watched Vault!`);
      }
    });
  };

  const handleRateSinglePart = (
    target: WatchlistItem,
    partIndex: number,
    partRating: number,
    resolvedParts: Array<{ label: string; title: string; year?: string; runtime?: string; note?: string; ott?: string; status: string; rating?: number; isMasterpiece?: boolean }>,
    partIsGoat = false
  ) => {
    requireUnlock(async (pin) => {
      const updatedParts = resolvedParts.map((p, idx) =>
        idx === partIndex ? { ...p, status: 'Watched', rating: partRating, isMasterpiece: partRating === 5 && Boolean(partIsGoat) } : p
      );
      const watchedParts = updatedParts.filter((p) => p.status === 'Watched');
      const unwatchedParts = updatedParts.filter((p) => p.status !== 'Watched');
      const ratedValues = watchedParts.map((p) => Number(p.rating || 0)).filter((r) => r > 0);
      const avgRating = ratedValues.length
        ? Math.round((ratedValues.reduce((a, b) => a + b, 0) / ratedValues.length) * 10) / 10
        : partRating;
      const nextStatus: 'Watched' | 'Half-Watched' = unwatchedParts.length === 0 ? 'Watched' : 'Half-Watched';
      const watchedAt = new Date().toISOString().slice(0, 10);

      let nextProgress = '';
      if (nextStatus === 'Half-Watched') {
        if (target.type === 'series') {
          const wLabels = watchedParts.map((p) => p.label);
          const uLabels = unwatchedParts.map((p) => p.label);
          const wRange = wLabels.length > 1 ? `${wLabels[0]}–${wLabels[wLabels.length - 1]}` : wLabels[0] || '';
          const uRange = uLabels.length > 1 ? `${uLabels[0]}–${uLabels[uLabels.length - 1]}` : uLabels[0] || '';
          nextProgress = `Watched ${wRange} • Up Next: ${uRange}`;
        } else {
          const nextTitle = unwatchedParts[0]?.title || unwatchedParts[0]?.label || 'Next Part';
          nextProgress = `Watched ${watchedParts.length}/${updatedParts.length} • Up Next: ${nextTitle}`;
        }
      }

      const anyGoatPart = updatedParts.some((p) => p.status === 'Watched' && Boolean(p.isMasterpiece));
      const updatedItem: WatchlistItem = {
        ...target,
        status: nextStatus,
        rating: avgRating,
        isMasterpiece: anyGoatPart,
        watchedAt: target.watchedAt || watchedAt,
        parts: updatedParts,
        progressNote: nextProgress
      };

      const next = watchlist.map((x) => (x.id === target.id ? updatedItem : x));
      setWatchlist(next);
      setDetailItem((curr) => (curr && curr.id === target.id ? updatedItem : curr));
      persistCache(next, recommended);

      await apiPost(
        {
          action: 'updateStatus',
          id: target.id,
          status: nextStatus,
          rating: avgRating,
          isMasterpiece: anyGoatPart,
          watchedAt: updatedItem.watchedAt,
          parts: updatedParts,
          progressNote: nextProgress
        },
        pin
      );

      const partLabel = updatedParts[partIndex]?.label || 'Part';
      if (nextStatus === 'Watched') {
        showToast(`Marked ${target.title} (${partLabel} ★ ${partRating}) — All Watched (Avg ★ ${avgRating.toFixed(1)})!`);
      } else {
        showToast(`Saved ${target.title} ${partLabel} (★ ${partRating}) • Avg ★ ${avgRating.toFixed(1)}`);
      }
    });
  };

  const handleSaveHalf = (note: string, status: 'Half-Watched' | 'Dropped' = 'Half-Watched') => {
    if (!halfModalItem) return;
    const target = halfModalItem;
    setHalfModalItem(null);
    requireUnlock(async (pin) => {
      const next = watchlist.map((x) =>
        x.id === target.id ? { ...x, status, progressNote: note } : x
      );
      setWatchlist(next);
      persistCache(next, recommended);
      await apiPost({ action: 'updateStatus', id: target.id, status, progressNote: note }, pin);
      showToast(
        status === 'Dropped'
          ? `Dropped ${target.title} — CineMate noted your feedback.`
          : `Marked ${target.title} as Paused.`
      );
    });
  };

  const handleApproveRec = (
    rec: RecommendedItem,
    section: 'active' | 'future',
    seasonOpts?: {
      selectedSeasons?: number[];
      totalSeasons?: number;
      parentItem?: RecommendedItem;
      partLabel?: string;
      partTitle?: string;
    }
  ) => {
    requireUnlock(async (pin) => {
      const res = await apiPost(
        {
          action: 'approve',
          id: rec.id,
          item: rec,
          section,
          selectedSeasons: seasonOpts?.selectedSeasons,
          totalSeasons: seasonOpts?.totalSeasons,
          parentItem: seasonOpts?.parentItem,
          partLabel: seasonOpts?.partLabel,
          partTitle: seasonOpts?.partTitle
        },
        pin
      );
      if (res?.ok) {
        if (Array.isArray(res.watchlist)) setWatchlist(res.watchlist);
        if (Array.isArray(res.recommended)) setRecommended(res.recommended);
        if (res.profileMemory) setProfileMemory(res.profileMemory);
        if (Array.isArray(res.watchlist)) persistCache(res.watchlist, res.recommended || recommended);
        const sel = seasonOpts?.selectedSeasons;
        const tot = seasonOpts?.totalSeasons || 0;
        const suffix =
          tot >= 2 && sel && sel.length > 0 && sel.length < tot
            ? ` (S${sel.join(', S')})`
            : '';
        showToast(
          section === 'future'
            ? `Added ${rec.title}${suffix} to Cinelounge!`
            : `Added ${rec.title}${suffix} to Cinephile!`
        );
      }
    });
  };

  const handleMoveToWatchlist = (item: WatchlistItem) => {
    requireUnlock(async (pin) => {
      const next = watchlist.map((x) =>
        x.id === item.id ? { ...x, section: 'active' as const, addedAt: new Date().toISOString() } : x
      );
      setWatchlist(next);
      persistCache(next, recommended);
      await apiPost({ action: 'updateStatus', id: item.id, section: 'active', addedAt: new Date().toISOString() }, pin);
      showToast(`Moved ${item.title} to Cinephile!`);
    });
  };

  const handleRemoveFromWatchlistFromChat = (
    item: WatchlistItem,
    partOpts?: { partLabel?: string; partTitle?: string }
  ) => {
    const destLabel = item.section === 'future' ? 'Cinelounge' : 'Cinephile';
    const displayName = partOpts?.partTitle || item.title;
    if (guestPreview) {
      setWatchlist((prev) => prev.filter((x) => x.id !== item.id));
      showToast(`Removed "${displayName}" from ${destLabel} (Preview).`);
      return;
    }
    requireUnlock(async (pin) => {
      const res = await apiPost(
        {
          action: 'removeFromWatchlist',
          id: item.id,
          partLabel: partOpts?.partLabel,
          partTitle: partOpts?.partTitle
        },
        pin
      );
      if (res?.ok && Array.isArray(res.watchlist)) {
        setWatchlist(res.watchlist);
        persistCache(res.watchlist, recommended);
        showToast(`Removed "${displayName}" from ${destLabel}.`);
      }
    });
  };

  const handleDropCinelounge = (item: WatchlistItem) => {
    requireUnlock(() => {
      setDismissModalSource('cinelounge');
      setDismissModalItem(item);
    });
  };

  const handleCheckRadarDate = (item: RadarItem) => {
    requireUnlock(async (pin) => {
      setRadarBusyId(item.id);
      try {
        const res = await apiPost({ action: 'checkRadarDate', id: item.id }, pin);
        if (res?.ok) {
          if (Array.isArray(res.watchlist)) setWatchlist(res.watchlist);
          if (Array.isArray(res.cineradar)) setCineradar(res.cineradar);
          if (res.route === 'autoCinephile') {
            showToast(`OTT date within 45d — "${item.title}" auto-queued to Cinephile!`, 'gold');
          } else if (res.route === 'nextChapters') {
            showToast(`Date confirmed — "${item.title}" promoted to New Chapters!`, 'alert');
          } else {
            showToast(`"${item.title}" is still Date TBA — verified via Live Search.`, 'gold');
          }
        } else {
          showToast(res?.error || 'Could not verify release date right now.', 'error');
        }
      } finally {
        setRadarBusyId('');
      }
    });
  };

  const openRadarInDrawer = (rad: RadarItem) => {
    const parent = watchlist.find(
      (w) =>
        w.id === rad.parentId ||
        w.title.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() ===
          String(rad.parentTitle || '').trim().toLowerCase()
    );
    const radYear = rad.expectedYear || (rad.releaseDate || rad.theatricalDate || '').slice(0, 4) || 'TBA';
    const synthetic: WatchlistItem = {
      id: rad.id,
      type: rad.type || (rad.kind === 'season' ? 'series' : 'movie'),
      section: 'active',
      title: rad.title,
      year: radYear,
      ott: rad.ott || '',
      ottTag: 'Announced',
      runtime: '',
      genres: parent?.genres || [],
      language: parent?.language || 'Hindi',
      mood: parent?.mood || [],
      hook: rad.note || `Confirmed ${rad.kind === 'season' ? 'next season' : 'sequel'} following ${rad.parentTitle}.`,
      poster: rad.poster || parent?.poster || '',
      backdrop: rad.backdrop || parent?.backdrop || '',
      url: '',
      status: 'To Watch'
    };
    setDetailRadarItem(rad);
    setDetailItem(synthetic);
  };

    const handleDismissRadar = (item: RadarItem) => {
    requireUnlock(async (pin) => {
      setCineradar((prev) => prev.filter((r) => r.id !== item.id));
      const res = await apiPost({ action: 'dismissRadar', id: item.id }, pin);
      if (res?.ok && Array.isArray(res.cineradar)) setCineradar(res.cineradar);
      showToast(`Removed "${item.title}" from Cineradar.`);
    });
  };

  const handleTrackNextChapter = (item: WatchlistItem) => {
    const ch = item.nextChapter;
    const chapterTitle = ch?.title || `${item.title} (Next Chapter)`;
    const isSequel = ch?.kind === 'sequel';
    const isLive = Boolean(ch?.isLive);
    const rawDate = ch?.releaseDate || '';
    const monthYear = rawDate && !isNaN(new Date(rawDate).getTime())
      ? new Date(rawDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';

    let releaseDate = '';
    let theatricalDate = '';
    let expectedLabel = '';
    let ottTag = 'Included';

    if (isLive) {
      releaseDate = rawDate || new Date().toISOString().slice(0, 10);
      ottTag = 'Included';
    } else if (isSequel) {
      // Movie sequel: theatrical date is tracked separately until India OTT date is announced
      theatricalDate = rawDate;
      expectedLabel = monthYear ? `In Theatres • ${monthYear}` : 'Announced';
      ottTag = expectedLabel;
    } else if (rawDate) {
      // TV series with confirmed premiere date goes to Premiere Calendar
      releaseDate = rawDate;
      ottTag = monthYear ? `Expected ${monthYear}` : 'Announced';
    } else {
      expectedLabel = 'Announced';
      ottTag = 'Announced';
    }

    requireUnlock(async (pin) => {
      const newItem: WatchlistItem = {
        id: 'nc_' + Math.random().toString(36).slice(2, 10),
        type: isSequel ? 'movie' : item.type,
        section: 'active',
        title: chapterTitle,
        year: rawDate ? String(rawDate).slice(0, 4) : '',
        ott: ch?.ott || item.ott || 'Netflix',
        ottTag,
        genres: item.genres || [],
        mood: item.mood || [],
        language: item.language || 'English',
        hook: ch?.label || item.nextSeasonAlert || `Next chapter following ${item.title}.`,
        poster: ch?.poster || item.poster || '',
        backdrop: ch?.backdrop || item.backdrop || '',
        releaseDate,
        theatricalDate,
        expectedLabel,
        status: 'To Watch',
        addedAt: new Date().toISOString()
      };
      const res = await apiPost({ action: 'add', item: newItem }, pin);
      if (res?.ok && Array.isArray(res.watchlist)) {
        setWatchlist(res.watchlist);
        persistCache(res.watchlist, recommended);
        showToast(`Added ${chapterTitle} to Cinephile!`);
      } else {
        showToast(res?.error || 'Could not add to Cinephile.');
      }
    });
  };

  const handleWatchedInTheatreFromCinephile = (item: WatchlistItem, rating: number, review: string) => {
    setHalfModalItem(null);
    requireUnlock(async (pin) => {
      const watchedAt = new Date().toISOString().slice(0, 10);
      const res = await apiPost(
        {
          action: 'updateStatus',
          id: item.id,
          status: 'Watched',
          section: 'active',
          watchedVia: 'theatre',
          rating,
          userReview: review,
          watchedAt
        },
        pin
      );
      if (res?.ok) {
        const nextWl = Array.isArray(res.watchlist)
          ? res.watchlist
          : watchlist.map((w) =>
              w.id === item.id
                ? { ...w, status: 'Watched' as const, section: 'active' as const, watchedVia: 'theatre' as const, rating, userReview: review, watchedAt }
                : w
            );
        setWatchlist(nextWl);
        persistCache(nextWl, recommended);
        showToast(`Logged ${item.title} as Theatre Watch (${rating}★) in Watched Vault!`, 'gold');
      }
    });
  };

  const handleDismissRec = (rec: RecommendedItem) => {
    requireUnlock(() => {
      setDismissModalSource('recommended');
      setDismissModalItem(rec);
    });
  };

  const handleConfirmDismissRec = (
    target: RecommendedItem | WatchlistItem,
    reason: string,
    extra?: { rating?: number; review?: string; watchedVia?: 'ott' | 'theatre' }
  ) => {
    const src = dismissModalSource;
    setDismissModalItem(null);
    requireUnlock(async (pin) => {
      const action = src === 'cinelounge' || src === 'cinephile' ? 'dropFromWatchlist' : 'dismiss';
      const res = await apiPost(
        {
          action,
          id: target.id,
          item: target,
          reason: reason || (src === 'cinelounge' ? 'Dropped from Cinelounge' : src === 'cinephile' ? 'Dropped from Cinephile' : 'Not Approved'),
          ...(extra?.rating ? { rating: extra.rating } : {}),
          ...(extra?.review ? { review: extra.review } : {}),
          ...(extra?.watchedVia ? { watchedVia: extra.watchedVia } : {})
        },
        pin
      );
      if (res?.ok) {
        const nextWl = Array.isArray(res.watchlist) ? res.watchlist : watchlist;
        const nextRec = Array.isArray(res.recommended) ? res.recommended : recommended;
        if (Array.isArray(res.watchlist)) setWatchlist(res.watchlist);
        if (Array.isArray(res.recommended)) setRecommended(res.recommended);
        if (res.profileMemory) setProfileMemory(res.profileMemory);
        persistCache(nextWl, nextRec);

        if (res.savedToVault) {
          showToast(
            res.watchedVia === 'theatre' || extra?.watchedVia === 'theatre'
              ? `Logged ${target.title} as Theatre Watch (${extra?.rating || 4}★) in Watched Vault!`
              : `Saved ${target.title} (${extra?.rating || 4}★) to Watched Vault!`
          );
        } else if (/not available on india ott/i.test(reason)) {
          showToast(`Snoozed ${target.title} — Cinepicks will re-check India OTT in 45 days.`);
        } else if (/recommend later|\blater\b|not right now|sometime later/i.test(reason)) {
          showToast(`Snoozed ${target.title} — Cinepicks can revisit it in 45 days.`);
        } else {
          showToast(
            reason && reason !== 'Not Approved'
              ? `Dropped ${target.title} — saved to CineMate taste memory.`
              : `Dropped ${target.title}.`
          );
        }
      }
    });
  };

  const handleRunDiscovery = () => {
    requireUnlock(async (pin) => {
      setDiscoverBusy(true);
      try {
        const res = await apiPost({ action: 'triggerDiscovery' }, pin);
        if (res?.ok && Array.isArray(res.recommended)) {
          setRecommended(res.recommended);
          persistCache(watchlist, res.recommended);
          showToast(`Found ${res.added || 0} fresh India OTT picks!`);
        } else {
          showToast(res?.error || 'Discovery could not run right now.');
        }
      } finally {
        setDiscoverBusy(false);
      }
    });
  };

  const handleMarkWatchedFromChat = (
    rec: RecommendedItem,
    rating: number,
    seasonOpts?: { watchedSeasons?: number[]; totalSeasons?: number; partIndex?: number; partLabel?: string }
  ) => {
    requireUnlock(async (pin) => {
      const res = await apiPost(
        {
          action: 'markWatchedFromChat',
          item: rec,
          rating,
          watchedSeasons: seasonOpts?.watchedSeasons,
          totalSeasons: seasonOpts?.totalSeasons,
          partIndex: seasonOpts?.partIndex
        },
        pin
      );
      if (res?.ok && Array.isArray(res.watchlist)) {
        setWatchlist(res.watchlist);
        if (Array.isArray(res.cineradar)) setCineradar(res.cineradar);
        if (res.profileMemory) setProfileMemory(res.profileMemory);
        persistCache(res.watchlist, recommended);
        if (seasonOpts?.partLabel) {
          showToast(`Marked ${seasonOpts.partLabel} of "${rec.title}" (★ ${rating.toFixed(1)}) as Watched!`);
        } else if (res.partialSummary) {
          showToast(`Saved "${rec.title}" (${res.partialSummary})!`);
        } else {
          showToast(`Saved "${rec.title}" (★ ${rating.toFixed(1)}) to Watched Vault!`);
        }
      }
    });
  };

  const handleToggleFavouriteFromChat = (rec: RecommendedItem) => {
    requireUnlock(async (pin) => {
      const res = await apiPost({ action: 'toggleFavourite', title: rec.title, year: rec.year || '' }, pin);
      if (res?.ok && res.profileMemory) {
        setProfileMemory(res.profileMemory);
        showToast(
          res.isFavourite
            ? `Added "${rec.title}" to Favourites!`
            : `Removed "${rec.title}" from Favourites.`
        );
      }
    });
  };

  const handleSaveNotes = (tasteNotes: string) => {
    requireUnlock(async (pin) => {
      const pm = { ...profileMemory, tasteNotes };
      setProfileMemory(pm);
      const res = await apiPost({ action: 'updateProfile', profileMemory: pm }, pin);
      if (res?.ok && Array.isArray(res.watchlist)) {
        setWatchlist(res.watchlist);
        persistCache(res.watchlist, recommended);
      }
      showToast('Saved Taste Notes to Upstash!');
      setSettingsOpen(false);
    });
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify({ watchlist, recommended, profileMemory }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cinemate-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearChat = () => {
    requireUnlock(async (pin) => {
      const res = await apiPost({ action: 'clearChat' }, pin);
      if (res?.ok) {
        setChatHistory([]);
        showToast('Started a fresh chat.');
      }
    });
  };

  const renderPosterTile = (item: WatchlistItem, isParked = false, idx = 0) => {
    const isWatched = item.status === 'Watched';
    const lockedParked = isParked && !unlockedPin;
    const ottCls = ottBadgeClass(item.ott);
    const relInfo = getReleaseAlertInfo(item, 'watchlist');
    const vibePct = vibeMode ? vibeMap[item.id]?.vibePct : undefined;
    const dnaPct = !vibePct ? dnaMatchMap[item.id] : undefined;

    return (
      <motion.article
        key={item.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay: Math.min(idx * 0.02, 0.2), ease: [0.22, 1, 0.36, 1] }}
        className={`poster-sheen group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0E111B] shadow-[0_14px_34px_rgba(0,0,0,0.55)] transition duration-300 hover:-translate-y-1 hover:border-gold/55 hover:shadow-[0_22px_50px_rgba(0,0,0,0.75),0_0_26px_rgba(230,184,79,0.16)] ${
          lockedParked ? 'opacity-65 saturate-50' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => setDetailItem(item)}
          className="relative block aspect-[2/3] w-full cursor-pointer overflow-hidden bg-obsidian text-left"
        >
          <SmartPosterImg
            src={item.poster}
            title={item.title}
            year={item.year || ''}
            subtitle={Array.isArray(item.parts) && item.parts.length >= 2 ? (item.type === 'series' ? 'Series Collection' : 'Franchise') : undefined}
            loading="lazy"
            className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04]"
          />
          {/* Cinematic top & bottom scrim */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/75 via-black/30 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#070910] via-[#070910]/80 to-transparent" />

          {(vibePct || item.ottShiftAlert) && (
            <div className="pointer-events-none absolute left-2 top-9 z-10 flex flex-col items-start gap-1">
              {vibePct && (
                <span className="rounded-full border border-gold/55 bg-black/80 px-2 py-0.5 text-[10px] font-bold text-gold backdrop-blur-md">
                  ✨ {vibePct}% Vibe
                </span>
              )}
              {item.ottShiftAlert && (
                <span className="rounded-full border border-amber-400/50 bg-black/85 px-2 py-0.5 text-[9.5px] font-bold text-amber-300 backdrop-blur-md">
                  {item.ottShiftAlert}
                </span>
              )}
            </div>
          )}

          {/* Top Floating Badges */}
          <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-1.5">
            {item.expectedLabel || /^(announced|coming soon|in theatres)/i.test(String(item.ottTag || '')) ? (
              (() => {
                const statusTxt = item.expectedLabel || item.ottTag || '';
                const isAnnounced = /^announced$/i.test(statusTxt.trim());
                return (
                  <span
                    className={`max-w-[78%] truncate rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      isAnnounced
                        ? 'border-emerald-400/45 bg-[#0d261e]/92 text-[#a7e3cb]'
                        : 'border-gold/45 bg-[#090B12]/82 text-[#ebd594]'
                    }`}
                  >
                    {statusTxt}
                  </span>
                );
              })()
            ) : (
              <span className={`${(isVaultTab || isWatched) && isGoatItem(item) ? 'max-w-[52%]' : 'max-w-[72%]'} truncate rounded-full border px-2 py-0.5 text-[10px] font-bold ${ottCls}`}>
                {item.ott}
              </span>
            )}
            {(() => {
              const { upNextLabel, watchedLabel } = getSeasonBadgeInfo(item);
              const inVaultView = isVaultTab;
              if ((inVaultView || isWatched) && item.rating) {
                if (isGoatItem(item)) {
                  return (
                    <span className="goat-pill-sheen inline-flex shrink-0 items-center gap-1 rounded-full border border-[#F5E6B8]/70 bg-gradient-to-r from-[#2c2108]/95 via-[#3b2c0a]/95 to-[#1a1305]/95 px-2 py-0.5 text-[10px] font-extrabold tracking-[0.06em] text-[#F7E8BC] shadow-[0_0_14px_rgba(212,175,55,0.32)] backdrop-blur-md tabular-nums">
                      <GoatCrestIcon className="h-3 w-3 shrink-0" /> {Number(item.rating).toFixed(1)} GOAT
                    </span>
                  );
                }
                return (
                  <span className="shrink-0 rounded-full border border-gold/50 bg-black/70 px-2 py-0.5 text-[10px] font-bold text-gold tabular-nums">
                    ★ {Number(item.rating).toFixed(1).replace(/\.0$/, '')}
                  </span>
                );
              }
              if (item.status === 'Half-Watched') {
                return (
                  <span className="shrink-0 rounded-full border border-gold/55 bg-[#090B12]/85 px-2 py-0.5 text-[10px] font-bold text-gold">
                    {upNextLabel || 'Paused'}
                  </span>
                );
              }
              return null;
            })() || (relInfo ? (
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold ${relInfo.tone}`}>
                {relInfo.badge}
              </span>
            ) : null)}
          </div>

          {/* Bottom Title Overlay */}
          <div className="absolute inset-x-0 bottom-0 p-3">
            <h3 className="line-clamp-2 font-display text-sm font-bold leading-snug text-white drop-shadow sm:text-[15px]">
              {item.title}
            </h3>
            <div className="mt-1 flex items-center justify-between gap-1.5 text-[11px] text-zinc-300">
              <span className="truncate tabular-nums">
                <span className="font-semibold text-gold">{getDisplayYear(item)}</span>
                {item.runtime ? ` • ${item.runtime}` : ''}
              </span>
            </div>
          </div>
        </button>

        {/* Quick Action Footer for Cinelounge: Move to Cinephile + Drop (with Reason Modal) */}
        {isParked && (
          <div className="flex items-center gap-1.5 border-t border-white/10 bg-[#0B0D14]/95 p-2">
            <button
              type="button"
              onClick={() => handleMoveToWatchlist(item)}
              className="btn-gold-luxury flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
            >
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Move to Cinephile</span>
            </button>
            <button
              type="button"
              onClick={() => handleDropCinelounge(item)}
              className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition hover:border-rose-400/55 hover:bg-rose-500/20"
            >
              Drop
            </button>
          </div>
        )}
      </motion.article>
    );
  };

  const renderCard = (item: WatchlistItem, isParked = false, idx = 0) => {
    const isWatched = item.status === 'Watched';
    const lockedParked = isParked && !unlockedPin;
    const ottCls = ottBadgeClass(item.ott);
    const formatLabel = item.type === 'series' ? 'Web Series' : 'Movie';
    const genresList = normalizeGenresForDisplay(item.genres, profileMemory?.extraGenres || [], false).slice(0, 3);
    const moodsList = normalizeMoodsForDisplay(item.mood, profileMemory?.extraMoods || [], false).slice(0, 2);
    const relInfo = getReleaseAlertInfo(item, 'watchlist');
    const statusTone = isWatched
      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
      : item.status === 'Half-Watched'
      ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
      : item.status === 'Dropped'
      ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
      : 'border-white/12 bg-white/[0.04] text-zinc-300';

    return (
      <motion.article
        key={item.id}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: Math.min(idx * 0.03, 0.24), ease: [0.22, 1, 0.36, 1] }}
        className={`group relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0e1513] via-[#0c0e14] to-[#100f0d] shadow-[0_18px_46px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-white/[0.03] transition duration-300 hover:border-gold/40 hover:shadow-[0_24px_60px_rgba(0,0,0,0.75),0_0_24px_rgba(212,175,55,0.1)] ${
          lockedParked ? 'opacity-65 saturate-50' : ''
        }`}
      >
        {/* Subtle atmospheric poster/backdrop wash */}
        {(item.backdrop || item.poster) && (
          <img
            referrerPolicy="no-referrer"
            src={item.backdrop || item.poster}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[0.08] blur-2xl saturate-125"
          />
        )}
        {/* Top champagne-gold hairline */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/45 to-transparent opacity-55 transition-opacity duration-300 group-hover:opacity-100" />

        <div className="relative z-10 p-4 sm:flex sm:items-start sm:gap-5 sm:p-5">
          {/* Desktop Left Poster Column */}
          <div className="hidden w-36 shrink-0 sm:flex sm:flex-col sm:items-center">
            <button
              type="button"
              onClick={() => setDetailItem(item)}
              className="poster-sheen group/poster relative block aspect-[2/3] w-36 cursor-pointer overflow-hidden rounded-2xl border border-white/15 bg-obsidian text-left shadow-[0_14px_34px_rgba(0,0,0,0.65)] transition duration-300 group-hover:border-gold/40"
            >
              <img
                referrerPolicy="no-referrer"
                src={item.poster || FALLBACK_POSTER}
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_POSTER;
                }}
                alt={item.title}
                loading="lazy"
                className="h-full w-full object-cover object-top transition duration-500 group-hover/poster:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 transition duration-300 group-hover/poster:opacity-100" />
              <span className="pointer-events-none absolute inset-x-2 bottom-2.5 inline-flex items-center justify-center gap-1 rounded-full border border-gold/40 bg-black/75 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-gold backdrop-blur-md opacity-0 transition duration-300 group-hover/poster:opacity-100">
                <Play className="h-2.5 w-2.5 fill-current" /> Details
              </span>
            </button>
            {isVaultTab && item.rating ? (
              item.userReview ? (
                <button
                  type="button"
                  onClick={() => setExpandedReviewId((prev) => (prev === item.id ? null : item.id))}
                  title="Tap to view your written review"
                  className={`mt-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-bold tabular-nums transition duration-200 active:scale-95 ${
                    expandedReviewId === item.id
                      ? 'text-gold drop-shadow-[0_0_10px_rgba(212,175,55,0.55)]'
                      : 'text-gold/90 hover:text-gold hover:drop-shadow-[0_0_8px_rgba(212,175,55,0.55)]'
                  }`}
                >
                  <span className="tracking-tight">{formatStars(item.rating)}</span>
                  <span className="text-[#f3df9e]">{Number(item.rating).toFixed(1)}</span>
                </button>
              ) : (
                <div className="mt-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-bold tabular-nums text-gold/90 transition duration-200 hover:text-gold hover:drop-shadow-[0_0_8px_rgba(212,175,55,0.55)]">
                  <span className="tracking-tight">{formatStars(item.rating)}</span>
                  <span className="text-[#f3df9e]">{Number(item.rating).toFixed(1)}</span>
                </div>
              )
            ) : null}
          </div>

          {/* Right Editorial Column (Equal vertical rhythm across every section) */}
          <div className="flex min-w-0 flex-1 flex-col gap-3.5">
            {/* Header Row: compact mobile poster + title + badges */}
            <div className="flex items-start gap-3.5 sm:block">
              <div className="flex w-20 shrink-0 flex-col items-center sm:hidden">
                <button
                  type="button"
                  onClick={() => setDetailItem(item)}
                  className="relative block aspect-[2/3] w-20 cursor-pointer overflow-hidden rounded-xl border border-gold/30 bg-obsidian text-left shadow-lg"
                >
                  <img
                    referrerPolicy="no-referrer"
                    src={item.poster || FALLBACK_POSTER}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_POSTER;
                    }}
                    alt={item.title}
                    loading="lazy"
                    className="h-full w-full object-cover object-top"
                  />
                </button>
                {isVaultTab && item.rating ? (
                  item.userReview ? (
                    <button
                      type="button"
                      onClick={() => setExpandedReviewId((prev) => (prev === item.id ? null : item.id))}
                      title="Tap to view your written review"
                      className={`mt-1.5 inline-flex items-center justify-center gap-1 text-xs font-bold tabular-nums transition duration-200 active:scale-95 ${
                        expandedReviewId === item.id
                          ? 'text-gold drop-shadow-[0_0_10px_rgba(212,175,55,0.55)]'
                          : 'text-gold/90 hover:text-gold hover:drop-shadow-[0_0_8px_rgba(212,175,55,0.55)]'
                      }`}
                    >
                      <span>★</span>
                      <span className="text-[#f3df9e]">{Number(item.rating).toFixed(1)}</span>
                    </button>
                  ) : (
                    <div className="mt-1.5 inline-flex items-center justify-center gap-1 text-xs font-bold tabular-nums text-gold/90 transition duration-200 hover:text-gold hover:drop-shadow-[0_0_8px_rgba(212,175,55,0.55)]">
                      <span>★</span>
                      <span className="text-[#f3df9e]">{Number(item.rating).toFixed(1)}</span>
                    </div>
                  )
                ) : null}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className="text-left transition hover:text-gold"
                  >
                    <h3 className="font-display text-lg font-bold leading-snug tracking-tight text-white transition group-hover:text-white sm:text-xl">
                      {item.title}{' '}
                      {getDisplayYear(item) && (
                        <span className="text-sm font-normal tabular-nums text-gold/90 sm:text-base">({getDisplayYear(item)})</span>
                      )}
                    </h3>
                  </button>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] ${statusTone}`}>
                    {item.status || 'To Watch'}
                  </span>
                </div>

                {/* Calm Metadata Row: Authentic OTT pill(s) + Smoked Ivory Language pill + Up Next pill + runtime */}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {splitOttList(item.ott).map((plat, pIdx) => (
                    <span
                      key={plat}
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ottBadgeClass(plat)}`}
                    >
                      {plat}
                      {pIdx === 0 && item.ottTag && splitOttList(item.ott).length === 1 ? ` • ${item.ottTag}` : ''}
                    </span>
                  ))}
                  <span className="inline-flex items-center rounded-full border border-white/20 bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-zinc-100">
                    {formatLanguagePill(item.language)}
                  </span>
                  {!isVaultTab && item.status === 'Half-Watched' && item.progressNote && (
                    <span className="inline-flex items-center rounded-full border border-gold/50 bg-gold/[0.1] px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-gold">
                      {item.progressNote.match(/Up Next:\s*[^•]+/i)?.[0]?.trim() || 'Paused'}
                    </span>
                  )}
                  {relInfo && (
                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${relInfo.tone}`}>
                      {relInfo.badge}
                    </span>
                  )}
                  <span className="text-xs font-medium text-zinc-400 tabular-nums">
                    {formatLabel}
                    {item.runtime ? ` • ${item.runtime}` : ''}
                  </span>
                </div>
              </div>
            </div>

            {/* Synopsis (clean 3-line preview with natural ellipsis; tap to read full storyline in Detail Drawer) */}
            {(item.hook || item.summary) && (
              <p
                onClick={() => setDetailItem(item)}
                className="line-clamp-3 cursor-pointer text-sm leading-relaxed text-zinc-200/95 transition hover:text-white"
              >
                {item.hook || item.summary || ''}
              </p>
            )}

            {/* Refined Genre & Mood Pills */}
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
                {moodsList.map((m) => (
                  <span
                    key={m}
                    className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-2.5 py-0.5 text-[11px] font-medium text-[#a7e3cb]"
                  >
                    {m}
                  </span>
                ))}
              </div>
            )}



            {/* Written Review (revealed ONLY when tapping the rating pill below the poster) */}
            <AnimatePresence>
              {item.userReview && expandedReviewId === item.id && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="rounded-xl border border-gold/25 bg-gold/[0.05] px-3.5 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold/80">Your Review</p>
                    <p className="mt-1 border-l-2 border-gold/55 pl-2.5 text-xs italic leading-relaxed text-zinc-200">
                      &ldquo;{item.userReview}&rdquo;
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Tactile Action Bar */}
            <div className="flex flex-wrap items-center gap-2">
              {(item.url || item.ott) ? (
                <a
                  href={getCanonicalOttUrl(item.url, item.ott, item.title)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleSmartWatchClick(e, item.url, item.ott, item.title)}
                  className="btn-gold-luxury inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold tracking-wide shadow-[0_6px_20px_rgba(212,175,55,0.2)] transition active:scale-[0.98]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" /> Watch Now
                </a>
              ) : (
                <span className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-white/10 px-3 text-xs text-zinc-500">
                  Check {item.ott}
                </span>
              )}
              {!isWatched && (
                <>
                  <button
                    type="button"
                    onClick={() => setWatchedModalItem(item)}
                    title="Mark Watched"
                    aria-label={`Mark ${item.title} as Watched`}
                    className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-zinc-300 transition hover:border-gold/55 hover:bg-gold/15 hover:text-gold active:scale-[0.96]"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHalfModalItem(item)}
                    title="Paused / Not Liked"
                    aria-label={`Mark ${item.title} as Paused or Dropped`}
                    className={`inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border transition active:scale-[0.96] ${
                      item.status === 'Half-Watched'
                        ? 'border-gold/55 bg-gold/15 text-gold'
                        : 'border-white/[0.09] bg-white/[0.04] text-zinc-300 hover:border-gold/55 hover:bg-gold/15 hover:text-gold'
                    }`}
                  >
                    <Pause className="h-4 w-4" />
                  </button>
                </>
              )}
              {isParked && (
                <>
                  <button
                    type="button"
                    onClick={() => handleMoveToWatchlist(item)}
                    className="btn-gold-luxury inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98]"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" /> Move to Cinephile
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDropCinelounge(item)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-500/20 active:scale-[0.98]"
                  >
                    Drop
                  </button>
                </>
              )}
              {isWatched && (
                <button
                  type="button"
                  onClick={() => generateAndShareCard(item, showToast)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/[0.11] bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:border-gold/55 hover:text-gold active:scale-[0.98]"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share Card
                </button>
              )}
              {isWatched && Number(item.rating) >= 4 && (
                <button
                  type="button"
                  onClick={() => {
                    setActivePage('chat');
                    setPendingChatPrompt(
                      `Suggest 3 movies or web series streaming in India similar to "${item.title}" (${item.year || ''}) which I rated ${item.rating}★.`
                    );
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-gold/40 bg-gradient-to-r from-[#0e231c] via-[#121c18] to-gold/15 px-3.5 py-2 text-xs font-bold text-gold transition hover:border-gold/70 hover:brightness-110 active:scale-[0.98]"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Find Similar
                </button>
              )}
              {isWatched && (
                <button
                  type="button"
                  onClick={() => handleToggleFavouriteFromVault(item)}
                  title={isFavouriteTitle(item.title) ? 'Remove from Favourites' : 'Add to Favourites'}
                  aria-label={
                    isFavouriteTitle(item.title)
                      ? `Remove ${item.title} from Favourites`
                      : `Add ${item.title} to Favourites`
                  }
                  className={`inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border transition active:scale-[0.96] ${
                    isFavouriteTitle(item.title)
                      ? 'border-gold/55 bg-gold/15 text-gold shadow-[0_0_16px_rgba(212,175,55,0.16)]'
                      : 'border-white/[0.09] bg-white/[0.04] text-zinc-300 hover:border-gold/55 hover:bg-gold/15 hover:text-gold'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isFavouriteTitle(item.title) ? 'fill-current' : ''}`} />
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.article>
    );
  };

  const navItems: Array<{ id: PageTab; label: string; shortLabel: string; icon: any; count?: number }> = [
    { id: 'watchlist', label: 'Cinephile', shortLabel: 'Cinephile', icon: Film, count: activePool.length },
    { id: 'recommended', label: 'Cinepicks', shortLabel: 'Cinepicks', icon: Sparkles, count: recommended.length },
    { id: 'cinebell', label: 'Cinebell', shortLabel: 'Cinebell', icon: Bell, count: totalBellCount },
    { id: 'chat', label: 'Chat', shortLabel: 'Chat', icon: MessageSquare }
  ];

  const ambientHeroUrl =
    activePage === 'recommended'
      ? recommended[0]?.backdrop || recommended[0]?.poster || spotlightMeta?.backdrop || spotlight?.backdrop || spotlight?.poster || ''
      : spotlightMeta?.backdrop || spotlight?.backdrop || spotlight?.poster || watchlist[0]?.poster || '';

  return (
    <>
      <div className="cinema-grain" aria-hidden="true" />
      {/* Option A: Apple TV+ Dynamic Cinema Backdrop Bleed + Fixed Multi-Orb Ambient Mesh */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <AnimatePresence>
          {ambientHeroUrl && (
            <motion.div
              key={ambientHeroUrl}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.28 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              className="absolute inset-x-0 top-0 h-[62vh] overflow-hidden"
            >
              <img
                referrerPolicy="no-referrer"
                src={ambientHeroUrl}
                alt=""
                className="h-full w-full scale-110 object-cover object-center blur-[68px] saturate-[1.35]"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#0B0D14]/30 via-[#0B0D14]/70 to-[#0B0D14]" />
            </motion.div>
          )}
        </AnimatePresence>
        <div className="cinema-mesh absolute inset-0" />
        <div className="cinema-vignette absolute inset-0" />
      </div>

      {/* Sticky Luxury Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0D14]/72 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon-192.png?v=a3"
              alt="CineMate"
              className="h-10 w-10 shrink-0 rounded-xl border border-gold/45 object-cover shadow-[0_0_20px_rgba(230,184,79,0.22)]"
            />
            <div>
              <h1 className="font-display text-lg font-bold tracking-wider text-white sm:text-xl">CINEMATE</h1>
              <p className="text-[11px] tracking-wide text-zinc-400">Personal OTT Curator</p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav aria-label="Primary pages" className="hidden items-center gap-1 rounded-xl border border-white/10 bg-surface p-1 sm:flex">
            {navItems.map((n) => {
              const Icon = n.icon;
              const on = activePage === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => { setActivePage(n.id); window.scrollTo({ top: 0 }); }}
                  className={`relative inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                    on ? 'text-obsidian' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {on && (
                    <motion.span
                      layoutId="deskNavPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="btn-gold-luxury absolute inset-0 rounded-lg"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4" />
                  <span className="relative z-10">{n.label}</span>
                  {n.count !== undefined && (
                    <span
                      className={`relative z-10 rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                        on ? 'bg-obsidian/20 text-obsidian' : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      {n.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Lock & Settings */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (unlockedPin) {
                  setUnlockedPin('');
                  setChatHistory([]);
                  sessionStorage.removeItem(PIN_SESSION_KEY);
                  showToast('Locked (View Only)');
                } else {
                  setPinModalOpen(true);
                }
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/10 bg-surface px-3 py-2 text-xs font-medium text-zinc-200 hover:border-gold/40"
            >
              {unlockedPin ? <Unlock className="h-4 w-4 text-emerald-400" /> : <Lock className="h-4 w-4 text-gold" />}
              <span className="hidden sm:inline">{unlockedPin ? 'Unlocked' : 'Locked'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open Taste Profile"
              title="Taste Profile"
              className="group relative inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gold/40 bg-surface p-0.5 shadow-sm transition hover:border-gold hover:shadow-[0_0_18px_rgba(230,184,79,0.28)]"
            >
              {AVATAR_DATA_URI ? (
                <img
                  src={AVATAR_DATA_URI}
                  alt="Taste Profile"
                  className="h-full w-full rounded-[9px] object-cover transition duration-300 group-hover:scale-105"
                />
              ) : (
                <Settings className="h-5 w-5 text-gold" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-3 pt-5 pb-28 sm:px-6 sm:py-7">
        {/* ==================== PAGE 1: CINEPHILE ==================== */}
        {activePage === 'watchlist' && (
          <motion.section
            key="page-watchlist"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Cinephile Watchlist"
            className="space-y-6"
          >
            {/* Full-Bleed Cinematic Hero Stage (Pure Cinema Billboard) */}
            {spotlight && (() => {
              const hasBackdrop = Boolean(spotlightMeta?.backdrop || spotlight.backdrop);
              return (
              <div
                onClick={() => setDetailItem(spotlight)}
                onMouseEnter={() => setSpotlightPaused(true)}
                onMouseLeave={() => setSpotlightPaused(false)}
                className="hero-stage group relative min-h-[260px] cursor-pointer overflow-hidden rounded-3xl sm:min-h-[380px]"
              >
                {/* Top Champagne-Gold Hairline */}
                <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent" />

                {/* Full-bleed widescreen backdrop with upper-third focal framing + smooth crossfade */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  <AnimatePresence mode="wait">
                    {!hasBackdrop && !spotlight.poster ? (
                      <motion.div
                        key={`${spotlight.id}-lux`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.45 }}
                        className="h-full w-full"
                      >
                        <LuxuryBackdropPlate title={spotlight.title} />
                      </motion.div>
                    ) : (
                      <motion.img
                        key={`${spotlight.id}-${hasBackdrop ? 'bd' : 'ps'}`}
                        initial={{ opacity: 0, scale: 1.03 }}
                        animate={{ opacity: hasBackdrop ? 0.92 : 0.4, scale: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        referrerPolicy="no-referrer"
                        src={spotlightMeta?.backdrop || spotlight.backdrop || spotlight.poster || FALLBACK_POSTER}
                        alt=""
                        className={
                          hasBackdrop
                            ? 'hero-drift h-full w-full object-cover object-[50%_20%]'
                            : 'h-full w-full scale-110 object-cover object-center blur-2xl saturate-125'
                        }
                      />
                    )}
                  </AnimatePresence>
                  {/* Clean theatrical bottom-edge readability vignette letting full artwork shine */}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#090B12] via-[#090B12]/35 to-transparent" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#090B12]/72 via-transparent to-transparent" />
                </div>

                <div className="relative z-10 flex min-h-[260px] flex-col justify-end p-5 sm:min-h-[380px] sm:flex-row sm:items-end sm:justify-between sm:gap-6 sm:p-7">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={spotlight.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="min-w-0 max-w-2xl flex-1"
                    >
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: 0.03 }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-[#090B12]/72 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold backdrop-blur-md">
                          <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                          Tonight&apos;s Feature
                        </span>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold backdrop-blur-md shadow-[0_2px_10px_rgba(0,0,0,0.45)] !bg-[#090B12]/78 ${ottBadgeClass(spotlight.ott)}`}>
                          {spotlight.ott} • {spotlight.ottTag || 'Included'}
                        </span>
                        {(spotlightMeta?.voteAverage || spotlight.voteAverage) && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-[#090B12]/75 px-2.5 py-0.5 text-xs font-bold text-amber-300 backdrop-blur-md tabular-nums">
                            ★ {spotlightMeta?.voteAverage || spotlight.voteAverage}
                          </span>
                        )}
                      </motion.div>

                      <motion.h2
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: 0.07 }}
                        className="mt-2.5 font-display text-2xl font-bold tracking-tight text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.75)] transition group-hover:text-gold sm:text-4xl"
                      >
                        {spotlight.title}{' '}
                        {spotlight.year && <span className="text-lg font-normal text-gold/90 sm:text-2xl">({spotlight.year})</span>}
                      </motion.h2>
                    </motion.div>
                  </AnimatePresence>

                  <div className="mt-3.5 flex items-center justify-between gap-3 sm:mt-0 sm:flex-col sm:items-end sm:justify-end">
                    {/* Clean uncropped vertical poster accent only when a title lacks a widescreen backdrop */}
                    {!hasBackdrop && spotlight.poster && (
                      <div className="hidden shrink-0 sm:block">
                        <img
                          referrerPolicy="no-referrer"
                          src={spotlight.poster}
                          alt={spotlight.title}
                          className="h-52 w-36 rounded-2xl border border-gold/35 object-cover object-top shadow-[0_18px_40px_rgba(0,0,0,0.65)]"
                        />
                      </div>
                    )}

                    {/* Subtle Champagne-Gold Slide Indicators */}
                    {spotlightSlides.length > 1 && (
                      <div
                        className="mx-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-black/45 px-2.5 py-1.5 backdrop-blur-md sm:mx-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {spotlightSlides.map((slide) => {
                          const active = slide.id === spotlight.id;
                          return (
                            <button
                              key={slide.id}
                              type="button"
                              aria-label={`Show ${slide.title}`}
                              onClick={() => setSpotlightId(slide.id)}
                              className={`h-1.5 rounded-full transition-all duration-300 ${
                                active ? 'w-5 bg-gold shadow-[0_0_10px_rgba(230,184,79,0.6)]' : 'w-1.5 bg-white/30 hover:bg-white/60'
                              }`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Razor-Thin Champagne-Gold Auto-Advance Progress Bar */}
                {spotlightSlides.length > 1 && !spotlightPaused && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[2px] bg-white/[0.06]">
                    <motion.div
                      key={`progress-${spotlight.id}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 9, ease: 'linear' }}
                      className="h-full origin-left bg-gradient-to-r from-gold/50 via-gold to-[#F4D584]"
                    />
                  </div>
                )}
              </div>
              );
            })()}
            {/* Unified Editorial Glass Ribbon (Interactive KPIs + Pick for Me AI) */}
            <div className="glass-card overflow-hidden rounded-2xl">
              <div className="grid grid-cols-2 divide-y divide-white/10 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('All');
                    setOttFilter('All');
                    setGenreFilter('All');
                    setMoodFilter('All');
                    setSearch('');
                  }}
                  className={`border-r border-white/10 p-3.5 text-left transition hover:bg-white/[0.04] sm:border-r-0 sm:px-5 sm:py-4 ${
                    statusFilter === 'All' && ottFilter === 'All' && genreFilter === 'All' && moodFilter === 'All'
                      ? 'bg-white/[0.03]'
                      : ''
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Active Queue</p>
                  <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">{activePool.length}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === 'To Watch' ? 'All' : 'To Watch')}
                  className={`p-3.5 text-left transition hover:bg-white/[0.04] sm:px-5 sm:py-4 ${
                    statusFilter === 'To Watch' ? 'bg-gold/[0.07] shadow-[inset_0_-2px_0_rgba(230,184,79,0.75)]' : ''
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">To Watch</p>
                  <p className="mt-1 font-display text-2xl font-bold text-gold tabular-nums">
                    {activePool.filter((x) => (x.status || 'To Watch') === 'To Watch').length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === 'Half-Watched' ? 'All' : 'Half-Watched')}
                  className={`border-r border-white/10 p-3.5 text-left transition hover:bg-white/[0.04] sm:border-r-0 sm:px-5 sm:py-4 ${
                    statusFilter === 'Half-Watched' ? 'bg-amber-400/[0.07] shadow-[inset_0_-2px_0_rgba(251,191,36,0.75)]' : ''
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Paused</p>
                  <p className="mt-1 font-display text-2xl font-bold text-amber-300 tabular-nums">
                    {activePool.filter((x) => x.status === 'Half-Watched').length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter(isVaultTab ? 'All' : 'Watched')}
                  className={`p-3.5 text-left transition hover:bg-white/[0.04] sm:px-5 sm:py-4 ${
                    isVaultTab ? 'bg-emerald-400/[0.07] shadow-[inset_0_-2px_0_rgba(52,211,153,0.75)]' : ''
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Watched Vault</p>
                  <p className="mt-1 font-display text-2xl font-bold text-emerald-300 tabular-nums">
                    {watchedVaultPool.length}
                  </p>
                </button>
                <div className="col-span-2 flex items-center justify-center p-3 sm:col-span-1 sm:p-3.5">
                  <button
                    type="button"
                    onClick={() => setPick2Open(true)}
                    className="btn-gold-luxury flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold tracking-wide sm:text-sm"
                  >
                    <Zap className="h-4 w-4 fill-current" /> Pick for Me
                  </button>
                </div>
              </div>
            </div>
            {/* Sleek Editorial Filter Strip (Search + OTT Quick Pills + Compact Chips) */}
            <div className="glass-card space-y-2.5 rounded-2xl p-3 sm:p-3.5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex flex-1 items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        if (!e.target.value.trim()) setVibeMap({});
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && vibeMode) {
                          e.preventDefault();
                          void runVibeSearch();
                        }
                      }}
                      placeholder={vibeMode ? 'Describe a vibe (e.g. "smart witty heist like Special Ops")…' : 'Search title, genre, mood, or plot...'}
                      className="min-h-[40px] w-full rounded-xl border border-white/10 bg-obsidian/90 pl-10 pr-3.5 py-1.5 text-sm text-white placeholder-zinc-500 focus:border-gold"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !vibeMode;
                      setVibeMode(next);
                      if (next && search.trim()) void runVibeSearch();
                      if (!next) setVibeMap({});
                    }}
                    title="Toggle Semantic AI Vibe Search"
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      vibeMode
                        ? 'border-gold/60 bg-gold/20 text-gold shadow-[0_0_16px_rgba(212,175,55,0.2)]'
                        : 'border-white/10 bg-obsidian/90 text-zinc-300 hover:border-gold/40 hover:text-gold'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{vibeBusy ? 'Matching…' : 'Vibe'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:w-auto sm:shrink-0">
                  <select
                    value={genreFilter}
                    onChange={(e) => setGenreFilter(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-obsidian/90 px-2.5 py-1.5 text-xs font-medium text-zinc-200 focus:border-gold sm:w-32"
                  >
                    {genreOptions.map((g) => (
                      <option key={g} value={g}>
                        {g === 'All' ? 'All Genres' : g}
                      </option>
                    ))}
                  </select>
                  <select
                    value={moodFilter}
                    onChange={(e) => setMoodFilter(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-obsidian/90 px-2.5 py-1.5 text-xs font-medium text-zinc-200 focus:border-gold sm:w-32"
                  >
                    <option value="All">All Moods</option>
                    {moodOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <div ref={statusMenuRef} className="relative w-full sm:w-40">
                    {(() => {
                      const statusOpts = [
                        { value: 'All', label: 'All Statuses', icon: <Layers className="h-3.5 w-3.5 shrink-0 text-zinc-400" />, tone: 'text-zinc-200' },
                        { value: 'To Watch', label: 'To Watch', icon: <Bookmark className="h-3.5 w-3.5 shrink-0 text-gold/85" />, tone: 'text-zinc-200' },
                        { value: 'Half-Watched', label: 'Paused', icon: <Pause className="h-3.5 w-3.5 shrink-0 text-amber-300/90" />, tone: 'text-zinc-200' },
                        { value: 'Watched', label: 'Watched', icon: <Star className="h-3.5 w-3.5 shrink-0 text-emerald-300/90" />, tone: 'text-zinc-200' },
                        { value: 'GOAT', label: `GOAT Only${vaultDna.goatCount > 0 ? ` (${vaultDna.goatCount})` : ''}`, icon: <GoatCrestIcon className="h-3.5 w-3.5 shrink-0" />, tone: 'text-[#F7E8BC] font-semibold' },
                        { value: 'Dropped', label: 'Dropped', icon: <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-300/85" />, tone: 'text-zinc-300' }
                      ];
                      const activeOpt = statusOpts.find((o) => o.value === statusFilter) || statusOpts[0];
                      return (
                        <>
                          <button
                            type="button"
                            aria-haspopup="listbox"
                            aria-expanded={statusMenuOpen}
                            onClick={() => setStatusMenuOpen((v) => !v)}
                            className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                              statusMenuOpen || statusFilter === 'GOAT'
                                ? 'border-gold/55 bg-obsidian/95 text-[#F7E8BC] shadow-[0_0_14px_rgba(212,175,55,0.16)]'
                                : 'border-white/10 bg-obsidian/90 text-zinc-200 hover:border-gold/35'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5 truncate">
                              {activeOpt.icon}
                              <span className="truncate">{activeOpt.label}</span>
                            </span>
                            <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-200 ${statusMenuOpen ? 'rotate-180 text-gold' : ''}`} />
                          </button>
                          <AnimatePresence>
                            {statusMenuOpen && (
                              <motion.div
                                role="listbox"
                                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                                transition={{ duration: 0.16, ease: 'easeOut' }}
                                className="absolute right-0 top-[calc(100%+6px)] z-50 w-full min-w-[184px] overflow-hidden rounded-2xl border border-gold/25 bg-[#0B0E17]/95 p-1.5 shadow-[0_18px_45px_rgba(0,0,0,0.72)] backdrop-blur-xl"
                              >
                                {statusOpts.map((opt) => {
                                  const selected = opt.value === statusFilter;
                                  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      role="option"
                                      aria-selected={selected}
                                      onClick={() => {
                                        setStatusFilter(opt.value);
                                        setStatusMenuOpen(false);
                                      }}
                                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                                        selected
                                          ? 'bg-gold/[0.14] text-[#F7E8BC]'
                                          : 'hover:bg-white/[0.06]'
                                      }`}
                                    >
                                      <span className={`flex items-center gap-2 ${selected ? 'font-semibold text-[#F7E8BC]' : opt.tone}`}>
                                        {opt.icon}
                                        <span>{opt.label}</span>
                                      </span>
                                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-gold" />}
                                    </button>
                                  );
                                })}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {ottOptions.map((o) => {
                  const active = ottFilter === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setOttFilter(o)}
                      className={`relative shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                        active
                          ? 'border-gold/60 text-obsidian'
                          : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-gold/35 hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="ottFilterPill"
                          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                          className="btn-gold-luxury absolute inset-0 rounded-full"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        {o !== 'All' && !active && (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              o.toLowerCase().includes('netflix')
                                ? 'bg-red-500'
                                : o.toLowerCase().includes('mx')
                                ? 'bg-cyan-400'
                                : o.toLowerCase().includes('prime')
                                ? 'bg-sky-400'
                                : o.toLowerCase().includes('hotstar') || o.toLowerCase().includes('jio')
                                ? 'bg-blue-400'
                                : o.toLowerCase().includes('sony')
                                ? 'bg-purple-400'
                                : o.toLowerCase().includes('zee')
                                ? 'bg-fuchsia-400'
                                : o.toLowerCase().includes('airtel') || o.toLowerCase().includes('xstream')
                                ? 'bg-rose-400'
                                : 'bg-zinc-300'
                            }`}
                          />
                        )}
                        {o === 'All' ? 'All OTTs' : o}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Watched Vault Taste DNA Strip */}
            {isVaultTab && (
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="relative overflow-hidden rounded-3xl border border-gold/30 bg-gradient-to-br from-[#0d1714] via-[#0c0d11] to-[#12100c] shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-inset ring-white/[0.04]"
              >
                {/* Atmospheric Crown Jewel blurred poster wash */}
                {vaultDna.crownJewel?.poster && (
                  <img
                    src={vaultDna.crownJewel.poster}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[0.12] blur-2xl"
                  />
                )}
                {/* Subtle luxury ambient glows */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(ellipse 65% 55% at 50% 0%, rgba(212,175,55,0.14), transparent 70%), radial-gradient(circle at 0% 100%, rgba(16,86,66,0.22), transparent 55%)'
                  }}
                />
                {/* Top architectural champagne-gold hairline */}
                <div className="h-px w-full bg-gradient-to-r from-transparent via-gold/60 to-transparent" />

                <div className="relative z-10 p-5 sm:p-6">
                  {/* Header Row */}
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3.5">
                      <img
                        src="/icon-192.png?v=a3"
                        alt="CineMate Crest"
                        className="h-11 w-11 shrink-0 rounded-xl border border-gold/40 object-cover shadow-[0_6px_20px_rgba(212,175,55,0.18)]"
                      />
                      <div className="min-w-0">
                        <h3 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                          Watched History &amp; Taste DNA
                        </h3>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setWrappedOpen(true)}
                      className="btn-gold-luxury inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold tracking-wide shadow-[0_10px_28px_rgba(212,175,55,0.22)] transition active:scale-[0.98] sm:w-auto"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>CineMate Wrapped</span>
                    </button>
                  </div>

                  {/* 3-Column Architectural Metrics Strip */}
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-white/[0.07] bg-black/35 px-4 py-3 backdrop-blur-md">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                        Completed
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold tabular-nums text-white">
                        {vaultDna.totalTitles}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {vaultDna.mov} Movies • {vaultDna.ser} Series
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.07] bg-black/35 px-4 py-3 backdrop-blur-md">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                        Avg Rating
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-bold tabular-nums text-gold">
                        <Star className="h-4 w-4 fill-gold text-gold" />
                        <span>{vaultDna.avg}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {vaultDna.fiveStarCount > 0 ? `${vaultDna.fiveStarCount} top-rated gems` : 'Personal archive score'}
                      </p>
                    </div>

                    <div className="col-span-2 rounded-2xl border border-white/[0.07] bg-black/35 px-4 py-3 backdrop-blur-md sm:col-span-1">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                        #1 OTT Home
                      </p>
                      <div className="mt-1.5 flex items-center">
                        {vaultDna.topOtt ? (
                          <span
                            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${ottBadgeClass(vaultDna.topOtt)}`}
                          >
                            {vaultDna.topOtt}
                          </span>
                        ) : (
                          <span className="font-display text-lg font-semibold text-zinc-400">—</span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-400">Most watched platform</p>
                    </div>
                  </div>

                  {/* Signature Genres & Crown Jewel Footer */}
                  {(vaultDna.topGenres.length > 0 || vaultDna.crownJewel) && (
                    <div className="mt-4 flex flex-col gap-3 border-t border-white/[0.08] pt-4 sm:flex-row sm:items-center sm:justify-between">
                      {vaultDna.topGenres.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                            Signature Genres
                          </span>
                          {vaultDna.topGenres.map((g) => (
                            <span
                              key={g}
                              className="rounded-full border border-gold/30 bg-gold/[0.08] px-3 py-1 text-[11px] font-medium text-[#ebd594]"
                            >
                              {g}
                            </span>
                          ))}
                        </div>
                      )}

                      {vaultDna.crownJewel && (
                        <button
                          type="button"
                          onClick={() => setDetailItem(vaultDna.crownJewel)}
                          className="group inline-flex max-w-full shrink-0 items-center gap-2 self-start rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-left transition hover:border-gold/40 hover:bg-gold/[0.07] sm:self-auto"
                        >
                          <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.16em] text-gold/85">
                            Crown Jewel
                          </span>
                          <span className="h-3 w-px shrink-0 bg-white/15" />
                          <span className="truncate text-xs font-semibold text-zinc-100 group-hover:text-white">
                            {vaultDna.crownJewel.title}
                          </span>
                          {Number(vaultDna.crownJewel.rating) > 0 && (
                            <span className="shrink-0 text-[11px] font-bold text-gold">
                              ★ {Number(vaultDna.crownJewel.rating).toFixed(1)}
                            </span>
                          )}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Most Watched Actors & Actresses (Top 3, expandable to Top 5) */}
                  {(vaultDna.topActors.length > 0 || vaultDna.topActresses.length > 0) && (
                    <div className="mt-4 border-t border-white/[0.08] pt-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                          Most Watched Stars
                        </span>
                        {(vaultDna.topActors.length > 3 || vaultDna.topActresses.length > 3) && (
                          <button
                            type="button"
                            onClick={() => setShowAllStars((v) => !v)}
                            className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-gold/25 bg-gold/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-gold/90 transition hover:border-gold/50 hover:bg-gold/15"
                          >
                            {showAllStars ? 'Show Top 3' : 'Show Top 5'}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {vaultDna.topActors.length > 0 && (
                          <div className="rounded-2xl border border-white/[0.07] bg-black/30 p-3 backdrop-blur-sm">
                            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-gold/85">
                              Top Actors
                            </p>
                            <div className="space-y-2">
                              {vaultDna.topActors.slice(0, showAllStars ? 5 : 3).map((star, sIdx) => (
                                <div key={star.name} className="flex items-center gap-2.5">
                                  {star.profileUrl ? (
                                    <img
                                      referrerPolicy="no-referrer"
                                      src={star.profileUrl}
                                      alt={star.name}
                                      className="h-8 w-8 shrink-0 rounded-full border border-gold/35 object-cover object-top"
                                    />
                                  ) : (
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/30 bg-gold/10 text-[11px] font-bold text-gold">
                                      {star.name.slice(0, 1)}
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-semibold text-zinc-100">
                                      <span className="mr-1 font-mono text-[10px] text-gold/75">{sIdx + 1}.</span>
                                      {star.name}
                                    </p>
                                    <p className="text-[11px] text-zinc-400 tabular-nums">
                                      {star.count} {star.count === 1 ? 'title' : 'titles'}
                                      {star.avgRating > 0 ? ` • ★ ${star.avgRating.toFixed(1)}` : ''}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {vaultDna.topActresses.length > 0 && (
                          <div className="rounded-2xl border border-white/[0.07] bg-black/30 p-3 backdrop-blur-sm">
                            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300/90">
                              Top Actresses
                            </p>
                            <div className="space-y-2">
                              {vaultDna.topActresses.slice(0, showAllStars ? 5 : 3).map((star, sIdx) => (
                                <div key={star.name} className="flex items-center gap-2.5">
                                  {star.profileUrl ? (
                                    <img
                                      referrerPolicy="no-referrer"
                                      src={star.profileUrl}
                                      alt={star.name}
                                      className="h-8 w-8 shrink-0 rounded-full border border-emerald-400/35 object-cover object-top"
                                    />
                                  ) : (
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/10 text-[11px] font-bold text-emerald-200">
                                      {star.name.slice(0, 1)}
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-semibold text-zinc-100">
                                      <span className="mr-1 font-mono text-[10px] text-emerald-300/80">{sIdx + 1}.</span>
                                      {star.name}
                                    </p>
                                    <p className="text-[11px] text-zinc-400 tabular-nums">
                                      {star.count} {star.count === 1 ? 'title' : 'titles'}
                                      {star.avgRating > 0 ? ` • ★ ${star.avgRating.toFixed(1)}` : ''}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </motion.section>
            )}

            {/* Movies */}
            <div>
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="font-display text-xl font-bold tracking-wide text-gold">Movies</h2>
                  <span className="text-xs font-medium text-zinc-400 tabular-nums">{filteredMovies.length} titles</span>
                </div>
                <div className="inline-flex items-center rounded-xl border border-white/10 bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => changeViewMode('grid')}
                    aria-label="Poster grid view"
                    className={`relative inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      viewMode === 'grid' ? 'text-obsidian' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {viewMode === 'grid' && (
                      <motion.span
                        layoutId="viewModePill"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-gold"
                      />
                    )}
                    <LayoutGrid className="relative z-10 h-3.5 w-3.5" />
                    <span className="relative z-10">Gallery</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => changeViewMode('list')}
                    aria-label="Detailed list view"
                    className={`relative inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      viewMode === 'list' ? 'text-obsidian' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {viewMode === 'list' && (
                      <motion.span
                        layoutId="viewModePill"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-gold"
                      />
                    )}
                    <List className="relative z-10 h-3.5 w-3.5" />
                    <span className="relative z-10">List</span>
                  </button>
                </div>
              </div>
              {filteredMovies.length ? (
                <div
                  className={
                    viewMode === 'grid'
                      ? 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4'
                      : 'grid grid-cols-1 gap-4'
                  }
                >
                  {filteredMovies.map((item, idx) => (viewMode === 'grid' ? renderPosterTile(item, false, idx) : renderCard(item, false, idx)))}
                </div>
              ) : (
                <p className="rounded-2xl border border-white/10 bg-surface/50 p-6 text-center text-sm text-zinc-400">
                  No matching movies in this filter.
                </p>
              )}
            </div>

            {/* Web Series */}
            <div>
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-2.5">
                <h2 className="font-display text-xl font-bold tracking-wide text-gold">Web Series</h2>
                <span className="text-xs font-medium text-zinc-400 tabular-nums">{filteredSeries.length} titles</span>
              </div>
              {filteredSeries.length ? (
                <div
                  className={
                    viewMode === 'grid'
                      ? 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4'
                      : 'grid grid-cols-1 gap-4'
                  }
                >
                  {filteredSeries.map((item, idx) => (viewMode === 'grid' ? renderPosterTile(item, false, idx) : renderCard(item, false, idx)))}
                </div>
              ) : (
                <p className="rounded-2xl border border-white/10 bg-surface/50 p-6 text-center text-sm text-zinc-400">
                  No matching web series in this filter.
                </p>
              )}
            </div>

            {/* ==================== CINELOUNGE (DEEP EMERALD LUXURY COLLAPSIBLE) ==================== */}
            {!isVaultTab && futurePool.length > 0 && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={() => setShowFuture((v) => !v)}
                  aria-expanded={showFuture}
                  className={`group relative flex w-full min-w-0 items-center justify-between gap-3 overflow-hidden rounded-2xl border px-4 py-3.5 text-left transition-all duration-300 active:scale-[0.995] ${
                    showFuture
                      ? 'border-emerald-400/45 bg-gradient-to-r from-[#091c16]/95 via-[#0a1512]/95 to-[#080b0e]/95 shadow-[0_16px_40px_rgba(0,0,0,0.6),0_0_24px_rgba(16,185,129,0.12)]'
                      : 'border-emerald-400/25 bg-gradient-to-r from-[#081512]/90 via-[#091110]/90 to-[#08090c]/90 shadow-[0_10px_28px_rgba(0,0,0,0.45)] hover:border-emerald-400/45'
                  }`}
                >
                  <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/50 to-transparent" />
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-gradient-to-b from-[#0b2e23] to-[#06140f] shadow-[inset_0_1px_0_rgba(167,243,208,0.22)]">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                        <defs>
                          <linearGradient id="cineloungeEmerald" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#D1FAE5" />
                            <stop offset="55%" stopColor="#6EE7B7" />
                            <stop offset="100%" stopColor="#10B981" />
                          </linearGradient>
                        </defs>
                        <circle cx="12" cy="12" r="9" fill="none" stroke="url(#cineloungeEmerald)" strokeWidth="1.2" strokeOpacity="0.55" />
                        <circle cx="12" cy="12" r="5.5" fill="none" stroke="url(#cineloungeEmerald)" strokeWidth="1.05" strokeDasharray="2.5 2.5" strokeOpacity="0.75" />
                        <line x1="12" y1="12" x2="12" y2="6.5" stroke="url(#cineloungeEmerald)" strokeWidth="1.4" strokeLinecap="round" className="cinelounge-hand" />
                        <line x1="12" y1="12" x2="15.8" y2="12" stroke="url(#cineloungeEmerald)" strokeWidth="1.3" strokeLinecap="round" strokeOpacity="0.9" />
                        <circle cx="12" cy="12" r="1.6" fill="url(#cineloungeEmerald)" />
                      </svg>
                      <span className="live-pulse absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#06140f]" />
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-lg font-bold leading-none tracking-wide text-emerald-100 sm:text-xl">
                        Cinelounge
                      </h3>
                      <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-1 text-xs font-bold uppercase leading-none tracking-[0.12em] text-emerald-300 tabular-nums">
                        {futurePool.length} {futurePool.length === 1 ? 'Title' : 'Titles'}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-bold text-emerald-200 transition group-hover:border-emerald-300/55 group-hover:bg-emerald-500/20">
                    {showFuture ? 'Hide' : 'Show'}
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 ${showFuture ? 'rotate-180' : ''}`} />
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {showFuture && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="mt-4 space-y-6 pt-0.5">
                        {!unlockedPin && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/25 bg-gold/5 px-4 py-2.5 text-xs text-zinc-300">
                            <span>Enter your Edit PIN to unlock &ldquo;Move to Cinephile&rdquo; in Cinelounge.</span>
                            <button
                              type="button"
                              onClick={() => setPinModalOpen(true)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-gold/40 bg-gold/15 px-3 py-1.5 font-semibold text-gold hover:bg-gold/25"
                            >
                              <Lock className="h-3.5 w-3.5" /> Unlock with PIN
                            </button>
                          </div>
                        )}

                        <div>
                          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                            <h3 className="font-display text-lg font-bold tracking-wide text-gold">Movies</h3>
                            <span className="text-xs font-medium text-zinc-400 tabular-nums">{futureMovies.length} titles</span>
                          </div>
                          <div
                            className={
                              viewMode === 'grid' && futureMovies.length
                                ? 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4'
                                : 'grid grid-cols-1 gap-4'
                            }
                          >
                            {futureMovies.length ? (
                              futureMovies.map((item, idx) => (viewMode === 'grid' ? renderPosterTile(item, true, idx) : renderCard(item, true, idx)))
                            ) : (
                              <p className="rounded-2xl border border-white/10 bg-surface/50 p-5 text-center text-xs text-zinc-400">
                                No movies in Cinelounge right now.
                              </p>
                            )}
                          </div>
                        </div>

                        <div>
                          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                            <h3 className="font-display text-lg font-bold tracking-wide text-gold">Web Series</h3>
                            <span className="text-xs font-medium text-zinc-400 tabular-nums">{futureSeries.length} titles</span>
                          </div>
                          <div
                            className={
                              viewMode === 'grid' && futureSeries.length
                                ? 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4'
                                : 'grid grid-cols-1 gap-4'
                            }
                          >
                            {futureSeries.length ? (
                              futureSeries.map((item, idx) => (viewMode === 'grid' ? renderPosterTile(item, true, idx) : renderCard(item, true, idx)))
                            ) : (
                              <p className="rounded-2xl border border-white/10 bg-surface/50 p-5 text-center text-xs text-zinc-400">
                                No web series in Cinelounge right now.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* ==================== CINERADAR (VELVET BURGUNDY LUXURY COLLAPSIBLE + GALLERY/LIST) ==================== */}
            {!isVaultTab && cineradar.length > 0 && (() => {
              const radarMovies = cineradar.filter((r) => r.type === 'movie' || r.kind === 'sequel');
              const radarSeries = cineradar.filter((r) => r.type !== 'movie' && r.kind !== 'sequel');

              const renderRadarPosterTile = (rad: RadarItem, idx: number) => {
                const ottTxt = rad.ott || 'OTT TBA';
                const ottCls = rad.ott
                  ? ottBadgeClass(rad.ott)
                  : 'border-rose-300/35 bg-[#240d15]/92 text-[#fde8ef]';
                const rightBadge = rad.expectedYear || (rad.releaseDate || rad.theatricalDate || '').slice(0, 4) || 'TBA';
                const subTag = rad.label || (rad.kind === 'season' ? 'Renewed • Date TBA' : 'Sequel • Date TBA');
                return (
                  <motion.article
                    key={rad.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, delay: Math.min(idx * 0.02, 0.2), ease: [0.22, 1, 0.36, 1] }}
                    className="poster-sheen group relative overflow-hidden rounded-2xl border border-rose-400/25 bg-[#12080d] shadow-[0_14px_34px_rgba(0,0,0,0.55)] transition duration-300 hover:-translate-y-1 hover:border-rose-300/55 hover:shadow-[0_22px_50px_rgba(0,0,0,0.75),0_0_26px_rgba(244,63,94,0.16)]"
                  >
                    <button
                      type="button"
                      onClick={() => openRadarInDrawer(rad)}
                      className="relative block aspect-[2/3] w-full cursor-pointer overflow-hidden bg-obsidian text-left"
                    >
                      <SmartPosterImg
                        src={rad.poster}
                        title={rad.title}
                        year={rightBadge}
                        subtitle={rad.kind === 'season' ? 'Returning Season' : 'Upcoming Sequel'}
                        loading="lazy"
                        className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04]"
                      />
                      <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/75 via-black/30 to-transparent" />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#090608] via-[#090608]/80 to-transparent" />

                      <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-1.5">
                        <span className={`max-w-[82%] truncate rounded-full border px-2 py-0.5 text-[10px] font-bold ${ottCls}`}>
                          {ottTxt}
                        </span>
                      </div>

                      <div className="absolute inset-x-0 bottom-0 p-3">
                        <h3 className="line-clamp-2 font-display text-sm font-bold leading-snug text-white drop-shadow sm:text-[15px]">
                          {rad.title}
                        </h3>
                        <div className="mt-1 flex items-center justify-between gap-1.5 text-[11px] text-zinc-300">
                          <span className="truncate font-semibold text-rose-200">
                            {subTag}
                          </span>
                        </div>
                      </div>
                    </button>
                  </motion.article>
                );
              };

              const renderRadarListCard = (rad: RadarItem, idx: number) => {
                const ottCls = rad.ott
                  ? ottBadgeClass(rad.ott)
                  : 'border-rose-300/35 bg-[#240d15] text-[#fde8ef]';
                const checking = radarBusyId === rad.id;
                const parent = watchlist.find(
                  (w) =>
                    w.id === rad.parentId ||
                    w.title.replace(/\s*\(\d{4}.*?\)\s*$/, '').trim().toLowerCase() ===
                      String(rad.parentTitle || '').trim().toLowerCase()
                );
                const parentGenres = normalizeGenresForDisplay(parent?.genres || [], profileMemory?.extraGenres || [], false).slice(0, 2);
                const parentMoods = normalizeMoodsForDisplay(parent?.mood || [], profileMemory?.extraMoods || [], false).slice(0, 1);
                return (
                  <motion.article
                    key={rad.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: Math.min(idx * 0.03, 0.25), ease: [0.22, 1, 0.36, 1] }}
                    className="group relative flex gap-3.5 overflow-hidden rounded-2xl border border-rose-400/25 bg-gradient-to-br from-[#200c13]/92 via-[#13080c]/95 to-[#09080c]/95 p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.5)] transition duration-300 hover:border-rose-300/50"
                  >
                    <button
                      type="button"
                      onClick={() => openRadarInDrawer(rad)}
                      className="aspect-[2/3] w-20 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-rose-400/30 bg-obsidian shadow-md sm:w-24"
                    >
                      <SmartPosterImg
                        src={rad.poster || parent?.poster}
                        title={rad.title}
                        subtitle={rad.expectedYear || 'Date TBA'}
                        compact
                        className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04]"
                      />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <button type="button" onClick={() => openRadarInDrawer(rad)} className="text-left">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-rose-400/40 bg-rose-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#fde8ef]">
                            {rad.label || (rad.kind === 'season' ? 'Renewed • Date TBA' : 'Confirmed • Date TBA')}
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ottCls}`}>
                            {rad.ott || 'OTT TBA'}
                          </span>
                        </div>
                        <h4 className="mt-1.5 font-display text-base font-bold leading-snug text-white group-hover:text-[#fde8ef]">
                          {rad.title}
                        </h4>
                        <p className="mt-0.5 text-xs text-rose-200/80">
                          {rad.kind === 'season' ? 'Returning Season' : 'Upcoming Sequel'}: <strong className="font-semibold text-[#fde8ef]">{rad.parentTitle}</strong>
                        </p>
                        {rad.note && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                            {rad.note}
                          </p>
                        )}
                      </button>
                      {(parentGenres.length > 0 || parentMoods.length > 0) && (
                        <div className="flex flex-wrap gap-1.5">
                          {parentGenres.map((g) => (
                            <span key={g} className="rounded-full border border-gold/25 bg-gold/5 px-2 py-0.5 text-[10px] font-medium text-[#E8C56E]">
                              {g}
                            </span>
                          ))}
                          {parentMoods.map((m) => (
                            <span key={m} className="rounded-full border border-emerald-400/20 bg-emerald-500/8 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="mt-auto flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={checking}
                          onClick={() => handleCheckRadarDate(rad)}
                          className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-gradient-to-b from-[#2f101a] to-[#1a090f] px-3 py-1.5 text-[11px] font-semibold text-[#fde8ef] shadow-[inset_0_1px_0_rgba(251,191,208,0.16)] transition hover:border-rose-300/65 hover:text-white disabled:opacity-55"
                        >
                          <RefreshCw className={`h-3 w-3 text-rose-300 ${checking ? 'animate-spin' : ''}`} />
                          {checking ? 'Checking Live Search…' : 'Check Date'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDismissRadar(rad)}
                          aria-label={`Remove ${rad.title}`}
                          title="Remove from Cineradar"
                          className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/12 px-3 py-1.5 text-[11px] font-semibold text-rose-200 transition hover:border-rose-300/60 hover:bg-rose-500/20"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </motion.article>
                );
              };

              return (
                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => setShowRadar((v) => !v)}
                    aria-expanded={showRadar}
                    className={`group relative flex w-full min-w-0 items-center justify-between gap-3 overflow-hidden rounded-2xl border px-4 py-3.5 text-left transition-all duration-300 active:scale-[0.995] ${
                      showRadar
                        ? 'border-rose-400/50 bg-gradient-to-r from-[#290f18]/95 via-[#180a10]/95 to-[#09080c]/95 shadow-[0_18px_44px_rgba(0,0,0,0.65),0_0_24px_rgba(244,63,94,0.14)]'
                        : 'border-rose-400/30 bg-gradient-to-r from-[#220c14]/92 via-[#14080d]/92 to-[#09080c]/92 shadow-[0_12px_30px_rgba(0,0,0,0.5)] hover:border-rose-400/50'
                    }`}
                  >
                    <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-rose-300/50 to-transparent" />
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400/35 bg-gradient-to-b from-[#3A1420] to-[#1C0A10] shadow-[inset_0_1px_0_rgba(251,191,208,0.22)]">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                          <defs>
                            <linearGradient id="cineradarVelvet" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#FDE8EF" />
                              <stop offset="55%" stopColor="#F48FB1" />
                              <stop offset="100%" stopColor="#B83B64" />
                            </linearGradient>
                          </defs>
                          <circle cx="12" cy="12" r="9" fill="none" stroke="url(#cineradarVelvet)" strokeWidth="1.2" strokeOpacity="0.5" />
                          <circle cx="12" cy="12" r="5.5" fill="none" stroke="url(#cineradarVelvet)" strokeWidth="1.1" strokeDasharray="2.5 2.5" strokeOpacity="0.8" />
                          <line x1="12" y1="12" x2="17.8" y2="6.2" stroke="url(#cineradarVelvet)" strokeWidth="1.4" strokeLinecap="round" />
                          <circle cx="12" cy="12" r="1.7" fill="url(#cineradarVelvet)" />
                        </svg>
                        <span className="live-pulse absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-[#14080d]" />
                      </span>
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        <h3 className="font-display text-lg font-bold leading-none tracking-wide text-[#fde8ef] sm:text-xl">
                          Cineradar
                        </h3>
                        <span className="inline-flex items-center rounded-full border border-rose-400/30 bg-rose-500/12 px-2.5 py-1 text-xs font-bold uppercase leading-none tracking-[0.12em] text-rose-200 tabular-nums">
                          {cineradar.length} {cineradar.length === 1 ? 'Title' : 'Titles'}
                        </span>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/12 px-3 py-1 text-[11px] font-bold text-rose-200 transition group-hover:border-rose-300/55 group-hover:bg-rose-500/20">
                      {showRadar ? 'Hide' : 'Show'}
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 ${showRadar ? 'rotate-180' : ''}`} />
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {showRadar && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="mt-4 space-y-6 pt-0.5">
                          {radarMovies.length > 0 && (
                            <div>
                              <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                                <h3 className="font-display text-lg font-bold tracking-wide text-gold">Movies</h3>
                                <span className="text-xs font-medium text-zinc-400 tabular-nums">{radarMovies.length} titles</span>
                              </div>
                              <div
                                className={
                                  viewMode === 'grid'
                                    ? 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4'
                                    : 'grid grid-cols-1 gap-4'
                                }
                              >
                                {radarMovies.map((rad, idx) =>
                                  viewMode === 'grid' ? renderRadarPosterTile(rad, idx) : renderRadarListCard(rad, idx)
                                )}
                              </div>
                            </div>
                          )}

                          {radarSeries.length > 0 && (
                            <div>
                              <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                                <h3 className="font-display text-lg font-bold tracking-wide text-gold">Web Series</h3>
                                <span className="text-xs font-medium text-zinc-400 tabular-nums">{radarSeries.length} titles</span>
                              </div>
                              <div
                                className={
                                  viewMode === 'grid'
                                    ? 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4'
                                    : 'grid grid-cols-1 gap-4'
                                }
                              >
                                {radarSeries.map((rad, idx) =>
                                  viewMode === 'grid' ? renderRadarPosterTile(rad, idx) : renderRadarListCard(rad, idx)
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })()}
          </motion.section>
        )}

        {/* ==================== PAGE 2: CINEPICKS ==================== */}
        {activePage === 'recommended' && (
          <motion.section
            key="page-recommended"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Cinepicks"
            className="space-y-5"
          >
            {/* Minimal Luxury Cinepicks Header */}
            <div className="glass-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold tracking-tight text-white">Cinepicks</h2>
                <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-gold tabular-nums">
                  <span className="h-1.5 w-1.5 rounded-full bg-gold/85" />
                  {recommended.length > 0
                    ? `${recommended.length} ${recommended.length === 1 ? 'pick ready' : 'picks ready'}`
                    : 'Queue clear'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={radioBusy}
                  onClick={() => void handleToggleRadio(false)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border bg-gradient-to-b from-[#17140d] to-[#0a0907] px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 ${
                    radioPlaying
                      ? 'border-[#D4AF37]/70 text-[#F7E8BC] shadow-[0_0_18px_rgba(212,175,55,0.22)]'
                      : 'border-[#D4AF37]/35 text-[#EAE0C8] hover:border-[#D4AF37]/65 hover:text-[#F7E8BC]'
                  }`}
                >
                  {radioPlaying ? <Pause className="h-3.5 w-3.5 text-[#D4AF37]" /> : <Volume2 className="h-3.5 w-3.5 text-[#D4AF37]" />}
                  <span>{radioBusy ? 'Tuning…' : radioPlaying ? 'Pause Radio' : 'Radio CineMate'}</span>
                </button>
                <button
                  type="button"
                  disabled={discoverBusy}
                  onClick={handleRunDiscovery}
                  className="btn-gold-luxury inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50 sm:px-4"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${discoverBusy ? 'animate-spin' : ''}`} />
                  {discoverBusy ? 'Discovering…' : 'Discover Picks'}
                </button>
              </div>
            </div>

            {radioData && (
              <div className="rounded-2xl border border-[#D4AF37]/30 bg-gradient-to-r from-[#16130b]/95 via-[#100e09]/95 to-[#0b0d13]/95 px-4 py-3 text-xs shadow-[0_10px_28px_rgba(0,0,0,0.4)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${radioPlaying ? 'animate-pulse bg-[#D4AF37]' : 'bg-zinc-500'}`} />
                    <span className="font-bold text-[#F7E8BC]">Radio CineMate • Weekend Briefing</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleRadio(false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/35 bg-[#D4AF37]/12 px-2.5 py-1 text-[11px] font-semibold text-[#F7E8BC]"
                    >
                      {radioPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      {radioPlaying ? 'Pause' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRadioScriptOpen((v) => !v)}
                      className="rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-white"
                    >
                      {radioScriptOpen ? 'Hide Script' : 'Transcript'}
                    </button>
                    <button
                      type="button"
                      disabled={radioBusy}
                      onClick={() => void handleToggleRadio(true)}
                      className="rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-400 hover:text-gold"
                      title="Refresh Radio Briefing"
                    >
                      <RefreshCw className={`h-3 w-3 ${radioBusy ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>
                {radioScriptOpen && radioData.script && (
                  <p className="mt-2.5 border-t border-white/[0.06] pt-2 leading-relaxed text-zinc-300">{radioData.script}</p>
                )}
              </div>
            )}

            {recommended.length ? (
              <div className="grid grid-cols-1 gap-4">
                {recommended.map((item, idx) => {
                  const metaParts = [
                    item.type === 'series' ? 'Web Series' : 'Movie',
                    item.runtime || ''
                  ].filter(Boolean);
                  const languageLabel = item.language || 'English';
                  const genresList = normalizeGenresForDisplay(item.genres, profileMemory?.extraGenres || [], true).slice(0, 3);
                  const moodsList = normalizeMoodsForDisplay(item.mood, profileMemory?.extraMoods || [], true).slice(0, 2);

                  return (
                    <motion.article
                      key={item.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: Math.min(idx * 0.05, 0.25), ease: [0.22, 1, 0.36, 1] }}
                      className="glass-card group relative overflow-hidden rounded-2xl border border-white/10 transition duration-300 hover:border-gold/35"
                    >
                      {/* Seamless Blurred Cinema Artwork Wash */}
                      {(item.backdrop || item.poster) && (
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.16]">
                          <img
                            referrerPolicy="no-referrer"
                            src={item.backdrop || item.poster}
                            alt=""
                            className="h-full w-full scale-110 object-cover blur-2xl saturate-150"
                          />
                          <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D14] via-[#0B0D14]/82 to-[#0B0D14]/65" />
                        </div>
                      )}

                      <div className="relative z-10 flex flex-col gap-4 p-4 sm:flex-row sm:items-stretch sm:gap-5 sm:p-5">
                        {/* Top Row on Mobile / Left Poster on Desktop */}
                        <div className="flex items-start gap-3.5 sm:block sm:shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setTrailerState({
                                title: item.title,
                                year: item.year,
                                type: item.type,
                                key: item.trailerKey
                              })
                            }
                            aria-label={`Play ${item.title} trailer`}
                            title="Play Trailer"
                            className="poster-sheen group/poster relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-obsidian text-left shadow-2xl transition hover:border-gold/55 sm:w-40 md:w-44"
                          >
                            <img
                              referrerPolicy="no-referrer"
                              src={item.poster || FALLBACK_POSTER}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_POSTER;
                              }}
                              alt={item.title}
                              className="h-full w-full object-cover object-top transition duration-500 group-hover/poster:scale-[1.04]"
                            />
                            <span className="absolute left-2 top-2 rounded-full border border-gold/45 bg-[#090B12]/82 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-gold shadow-lg backdrop-blur-md">
                              {item.badge || 'Pick'}
                            </span>

                          </button>

                          {/* Mobile-only Header beside Poster (prevents narrow text column below) */}
                          <div className="min-w-0 flex-1 sm:hidden">
                            <h3 className="font-display text-lg font-bold leading-snug text-white">
                              {item.title}{' '}
                              {item.year && (
                                <span className="font-sans text-xs font-semibold text-gold/90 tabular-nums">({item.year})</span>
                              )}
                            </h3>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ottBadgeClass(item.ott)}`}>
                                {item.ott} • {item.ottTag || 'Included'}
                              </span>
                              {languageLabel && (
                                <span className="inline-flex items-center rounded-full border border-white/20 bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-zinc-100">
                                  {languageLabel}
                                </span>
                              )}
                            </div>
                            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                              {metaParts.join(' • ')}
                            </p>
                          </div>
                        </div>

                        {/* Content Body (Full-width on Mobile, Right Column on Desktop) */}
                        <div className="flex min-w-0 flex-1 flex-col">
                          {/* Desktop Header */}
                          <div className="hidden sm:block">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h3 className="font-display text-xl font-bold tracking-tight text-white">
                                {item.title}{' '}
                                {item.year && (
                                  <span className="font-sans text-sm font-semibold text-gold/90 tabular-nums">({item.year})</span>
                                )}
                              </h3>
                              <span className="text-xs font-medium text-zinc-400">
                                {metaParts.join(' • ')}
                              </span>
                            </div>
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${ottBadgeClass(item.ott)}`}>
                                {item.ott} • {item.ottTag || 'Included'}
                              </span>
                              {languageLabel && (
                                <span className="inline-flex items-center rounded-full border border-white/20 bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-zinc-100">
                                  {languageLabel}
                                </span>
                              )}
                            </div>
                          </div>

                          <p className="text-sm leading-relaxed text-zinc-200/95 sm:mt-3">{item.summary}</p>

                          {/* Genres (Champagne Gold) & Moods/Tones (Deep British Racing Emerald & Sage) */}
                          {(genresList.length > 0 || moodsList.length > 0) && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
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

                          {/* Editorial Left-Accented Curator Verdict */}
                          {item.finalBossReason && (
                            <div className="mt-3.5 rounded-r-xl border-l-2 border-gold/75 bg-white/[0.035] px-3.5 py-2.5 text-xs leading-relaxed text-zinc-200">
                              <span className="font-semibold text-gold">CineMate Verdict</span>
                              <span className="mx-1.5 text-zinc-500">—</span>
                              {item.finalBossReason}
                            </div>
                          )}

                          {/* Balanced 3-Button Luxury Action Bar: Add to Cinephile + British Racing Emerald Cinelounge + Velvet Burgundy Drop */}
                          <div className="mt-auto grid grid-cols-2 gap-2.5 pt-4 sm:flex sm:flex-wrap sm:items-center">
                            <button
                              type="button"
                              onClick={() => handleApproveRec(item, 'active')}
                              className="btn-gold-luxury col-span-2 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold tracking-wide sm:col-span-1 sm:flex-1"
                            >
                              <Plus className="h-4 w-4" /> Add to Cinephile
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApproveRec(item, 'future')}
                              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-gradient-to-b from-[#133A2C] to-[#0B241B] px-4 py-2 text-xs font-semibold text-[#d2f5e6] shadow-[inset_0_1px_0_rgba(167,243,208,0.18)] transition hover:border-emerald-300/65 hover:from-[#184837] hover:to-[#0F2F23] active:scale-[0.98] sm:min-w-[132px]"
                            >
                              <Clock className="h-3.5 w-3.5" /> Cinelounge
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDismissRec(item)}
                              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-rose-400/45 bg-gradient-to-b from-[#451722] to-[#2B0D14] px-4 py-2 text-xs font-semibold text-[#ffd9e2] shadow-[inset_0_1px_0_rgba(253,164,175,0.16)] transition hover:border-rose-300/65 hover:from-[#571D2B] hover:to-[#38111A] active:scale-[0.98] sm:min-w-[108px]"
                            >
                              <X className="h-3.5 w-3.5" /> Drop
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            ) : guestPreview ? (
              (() => {
                const visibleDemos = GUEST_DEMO_CINEPICKS.filter((d) => !demoDismissedIds.includes(d.id));
                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/25 bg-gold/[0.05] px-4 py-2.5">
                      <div className="flex items-center gap-2 text-xs text-zinc-200">
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-[#0d261e]/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#a7e3cb]">
                          Preview
                        </span>
                        <span>Interactive sample batch — try the 45-day cooldown &amp; curation flow (zero vault writes).</span>
                      </div>
                      {demoDismissedIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDemoDismissedIds([])}
                          className="rounded-lg border border-gold/35 bg-gold/10 px-2.5 py-1 text-[11px] font-semibold text-gold hover:bg-gold/20"
                        >
                          Reset Preview
                        </button>
                      )}
                    </div>
                    {visibleDemos.length > 0 ? (
                      <div className="grid grid-cols-1 gap-4">
                        {visibleDemos.map((item) => (
                          <article
                            key={item.id}
                            className="glass-card relative overflow-hidden rounded-2xl border border-white/10 p-4 sm:p-5"
                          >
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch sm:gap-5">
                              <div className="flex items-start gap-3.5 sm:block sm:shrink-0">
                                <div className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-obsidian sm:w-36">
                                  <img
                                    referrerPolicy="no-referrer"
                                    src={item.poster || FALLBACK_POSTER}
                                    onError={(e) => {
                                      e.currentTarget.src = FALLBACK_POSTER;
                                    }}
                                    alt={item.title}
                                    className="h-full w-full object-cover object-top"
                                  />
                                  <span className="absolute left-2 top-2 rounded-full border border-gold/45 bg-[#090B12]/85 px-2 py-0.5 text-[10px] font-bold text-gold">
                                    Preview
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1 sm:hidden">
                                  <h3 className="font-display text-lg font-bold text-white">
                                    {item.title} <span className="font-sans text-xs text-gold/90">({item.year})</span>
                                  </h3>
                                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${ottBadgeClass(item.ott)}`}>
                                      {item.ott} • {item.ottTag}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex min-w-0 flex-1 flex-col">
                                <div className="hidden sm:flex sm:items-baseline sm:justify-between sm:gap-2">
                                  <h3 className="font-display text-xl font-bold text-white">
                                    {item.title} <span className="font-sans text-sm text-gold/90">({item.year})</span>
                                  </h3>
                                  <span className="text-xs text-zinc-400">{item.runtime}</span>
                                </div>
                                <div className="mt-2 hidden flex-wrap items-center gap-2 sm:flex">
                                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${ottBadgeClass(item.ott)}`}>
                                    {item.ott} • {item.ottTag}
                                  </span>
                                  <span className="rounded-full border border-white/20 bg-white/[0.07] px-2.5 py-0.5 text-[11px] text-zinc-100">
                                    {item.language}
                                  </span>
                                </div>
                                <p className="mt-2.5 text-sm leading-relaxed text-zinc-200/95">{item.summary}</p>
                                {item.finalBossReason && (
                                  <p className="mt-2 border-l-2 border-gold/50 pl-2.5 text-xs text-zinc-300">
                                    {item.finalBossReason}
                                  </p>
                                )}
                                <div className="mt-4 flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDemoDismissedIds((prev) => [...prev, item.id]);
                                      showToast(`Preview: Added ${item.title} to Cinephile (vault untouched).`);
                                    }}
                                    className="btn-gold-luxury inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                                  >
                                    <Plus className="h-4 w-4" /> Add to Cinephile
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDemoDismissedIds((prev) => [...prev, item.id]);
                                      showToast(`Preview: Parked ${item.title} in 45-Day Cooldown (vault untouched).`);
                                    }}
                                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-[#133A2C] px-4 py-2 text-xs font-semibold text-[#d2f5e6]"
                                  >
                                    <Clock className="h-3.5 w-3.5" /> Recommend Later (45d)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDemoDismissedIds((prev) => [...prev, item.id]);
                                      showToast(`Preview: Flagged ${item.title} for 45d India OTT re-check.`);
                                    }}
                                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-400/45 bg-[#38111A] px-4 py-2 text-xs font-semibold text-[#ffd9e2]"
                                  >
                                    <X className="h-3.5 w-3.5" /> Drop
                                  </button>
                                </div>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="glass-card rounded-2xl p-8 text-center">
                        <p className="text-sm text-zinc-200">You&apos;ve reviewed all preview picks!</p>
                        <button
                          type="button"
                          onClick={() => setDemoDismissedIds([])}
                          className="btn-gold-luxury mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-bold"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Replay Preview Batch
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="glass-card rounded-2xl p-8 text-center">
                <p className="text-sm text-zinc-300">No pending picks right now.</p>
                <p className="mt-1 text-xs text-zinc-400">
                  Tap &ldquo;Discover Picks&rdquo; above to pull verified India OTT recommendations.
                </p>
              </div>
            )}
          </motion.section>
        )}

        {/* ==================== PAGE 3: CINEBELL ==================== */}
        {activePage === 'cinebell' && (
          <motion.section
            key="page-cinebell"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Cinebell Alerts"
            className="space-y-7"
          >
            {/* Minimal Luxury Cinebell Header + Live Status Strip */}
            <div className="glass-card relative z-20 flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold tracking-tight text-white">Cinebell</h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300 tabular-nums">
                    <span className="live-pulse h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    {cinebellBuckets.live.length} Streaming Now
                  </span>
                  <span className="text-zinc-600">•</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-gold tabular-nums">
                    <span className="h-1.5 w-1.5 rounded-full bg-gold/80" />
                    {cinebellBuckets.upcoming.length} Upcoming
                  </span>
                  {seasonAlerts.length > 0 && (
                    <>
                      <span className="text-zinc-600">•</span>
                      <span className="font-medium text-amber-200 tabular-nums">
                        {seasonAlerts.length} Returning
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setPushMenuOpen((v) => !v)}
                  aria-label="Push notification settings"
                  title="Push notification settings"
                  className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                    pushEnabled
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : 'border-white/15 bg-surface text-zinc-300 hover:border-gold/45 hover:text-gold'
                  }`}
                >
                  {pushEnabled ? <BellRing className="h-4.5 w-4.5" /> : <BellOff className="h-4.5 w-4.5" />}
                  {pushEnabled && (
                    <span className="live-pulse absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0B0D14]" />
                  )}
                </button>
                <AnimatePresence>
                  {pushMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      className="absolute right-0 top-12 z-50 w-52 rounded-2xl border border-gold/45 bg-[#0D101B] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.92)]"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2.5">
                        <span className="text-xs font-semibold text-zinc-200">Push Alerts</span>
                        <button
                          type="button"
                          disabled={pushBusy || !pushSupported || !pushConfigured}
                          onClick={handleTogglePush}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition disabled:opacity-50 ${
                            pushEnabled
                              ? 'border border-emerald-400/45 bg-emerald-500/20 text-emerald-300'
                              : 'border border-white/15 bg-white/10 text-zinc-300 hover:border-gold/40 hover:text-gold'
                          }`}
                        >
                          {pushBusy ? '…' : pushEnabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      {pushEnabled && (
                        <button
                          type="button"
                          disabled={pushTestBusy}
                          onClick={handleTestPush}
                          className="mt-1 flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border border-gold/35 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold hover:bg-gold/20 disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {pushTestBusy ? 'Sending…' : 'Send Test Alert'}
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* TIER 1: SPOTLIGHT "STREAMING NOW" PREMIERE CARDS */}
            {cinebellBuckets.live.length > 0 && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold tracking-wide text-emerald-300">
                    <span className="live-pulse h-2 w-2 rounded-full bg-emerald-400" />
                    Streaming Now
                  </h3>
                  <span className="text-xs font-medium text-zinc-400 tabular-nums">
                    {cinebellBuckets.live.length} {cinebellBuckets.live.length === 1 ? 'title' : 'titles'}
                  </span>
                </div>

                <div className="space-y-3.5">
                  {cinebellBuckets.live.map((entry, idx) => {
                    const { item, isWatchlist, releaseDate, summary } = entry;
                    const ed = formatEditorialDate(releaseDate);
                    const ottUrl = (item as WatchlistItem).url;
                    return (
                      <motion.article
                        key={entry.id}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.28, delay: Math.min(idx * 0.05, 0.25), ease: [0.22, 1, 0.36, 1] }}
                        onClick={() => {
                          if (isWatchlist) setDetailItem(item as WatchlistItem);
                          else setActivePage('recommended');
                        }}
                        className="glass-card group relative cursor-pointer overflow-hidden rounded-2xl border border-emerald-400/25 transition duration-300 hover:-translate-y-0.5 hover:border-emerald-400/55 hover:shadow-[0_20px_52px_rgba(16,185,129,0.15)]"
                      >
                        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-gold/55 opacity-70 transition-opacity duration-300 group-hover:opacity-100" />
                        {/* Atmospheric Blurred Poster Wash */}
                        {(item.backdrop || item.poster) && (
                          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.16]">
                            <img
                              referrerPolicy="no-referrer"
                              src={item.backdrop || item.poster}
                              alt=""
                              className="h-full w-full scale-110 object-cover blur-2xl saturate-150"
                            />
                            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D14] via-[#0B0D14]/82 to-[#0B0D14]/65" />
                          </div>
                        )}

                        <div className="relative z-10 flex h-full items-stretch gap-3.5 p-3.5 sm:gap-4 sm:p-4">
                          <div className="poster-sheen relative aspect-[2/3] w-[112px] shrink-0 self-start overflow-hidden rounded-2xl border border-white/15 bg-obsidian shadow-[0_14px_32px_rgba(0,0,0,0.72)] ring-1 ring-inset ring-white/10 transition duration-300 group-hover:border-gold/45 sm:w-[128px]">
                            <img
                              referrerPolicy="no-referrer"
                              src={item.poster || FALLBACK_POSTER}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_POSTER;
                              }}
                              alt={item.title}
                              className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04]"
                            />
                          </div>

                          <div className="flex min-w-0 flex-1 flex-col">
                            <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                <span className="live-pulse inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                  Streaming Now
                                </span>
                                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ottBadgeClass(item.ott)}`}>
                                  {item.ott || 'OTT'}
                                </span>
                                {entry.isTheatre && (
                                  <span className="rounded-full border border-gold/25 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold text-gold/90">
                                    Theatre → OTT
                                  </span>
                                )}
                              </div>

                            </div>

                            <h4 className="mt-1.5 line-clamp-2 font-display text-base font-bold leading-snug text-white transition group-hover:text-gold sm:text-lg">
                              {item.title}{' '}
                              {item.year && (
                                <span className="font-sans text-xs font-semibold text-gold/90 tabular-nums">({item.year})</span>
                              )}
                            </h4>

                            {(item.runtime || item.language) && (
                              <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
                                {[item.runtime, item.language].filter(Boolean).join(' • ')}
                              </p>
                            )}

                            {summary && (
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-300/95">
                                {summary}
                              </p>
                            )}

                            {(() => {
                              const cbGenres = normalizeGenresForDisplay(item.genres, profileMemory?.extraGenres || [], false).slice(0, 3);
                              const cbMoods = normalizeMoodsForDisplay((item as any).mood, profileMemory?.extraMoods || [], false).slice(0, 2);
                              if (!cbGenres.length && !cbMoods.length) return null;
                              return (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {cbGenres.map((g) => (
                                    <span
                                      key={g}
                                      className="rounded-full border border-gold/30 bg-gold/[0.08] px-2.5 py-0.5 text-[10px] font-medium text-[#ebd594]"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                  {cbMoods.map((m) => (
                                    <span
                                      key={m}
                                      className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-2.5 py-0.5 text-[10px] font-medium text-[#a7e3cb]"
                                    >
                                      {m}
                                    </span>
                                  ))}
                                </div>
                              );
                            })()}

                            <div className="mt-auto pt-2.5">
                              {(ottUrl || item.ott) ? (
                                <a
                                  href={getCanonicalOttUrl(ottUrl, item.ott, item.title)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => handleSmartWatchClick(e, ottUrl, item.ott, item.title)}
                                  className="btn-gold-luxury inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold tracking-wide"
                                >
                                  <Play className="h-3.5 w-3.5 fill-current" /> Watch Now
                                </a>
                              ) : !isWatchlist ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActivePage('recommended');
                                  }}
                                  className="btn-gold-luxury inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold tracking-wide"
                                >
                                  Review in Cinepicks <ArrowUpRight className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TIER 2: EDITORIAL PREMIERE CALENDAR GRID (UPCOMING) */}
            <div className="space-y-3.5">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <h3 className="flex items-center gap-2 font-display text-base font-bold tracking-wide text-gold">
                  <Calendar className="h-4 w-4" /> Premiere Calendar
                </h3>
                <span className="text-xs font-medium text-zinc-400 tabular-nums">
                  {cinebellBuckets.upcoming.length} upcoming
                </span>
              </div>

              {cinebellBuckets.upcoming.length > 0 ? (
                <div className="space-y-3.5">
                  {cinebellBuckets.upcoming.map((entry, idx) => {
                    const { item, isWatchlist, releaseDate, diffDays, countdownLabel, isTheatre } = entry;
                    const ed = formatEditorialDate(releaseDate);
                    const progressPct =
                      diffDays !== null && diffDays > 0
                        ? Math.max(10, Math.min(95, Math.round(((30 - Math.min(diffDays, 30)) / 30) * 100)))
                        : 20;

                    return (
                      <motion.article
                        key={entry.id}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.26, delay: Math.min(idx * 0.045, 0.24), ease: [0.22, 1, 0.36, 1] }}
                        onClick={() => {
                          if (isWatchlist) setDetailItem(item as WatchlistItem);
                          else setActivePage('recommended');
                        }}
                        className="glass-card group relative cursor-pointer overflow-hidden rounded-2xl border border-gold/20 transition duration-300 hover:-translate-y-0.5 hover:border-gold/55 hover:shadow-[0_18px_46px_rgba(230,184,79,0.14)]"
                      >
                        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent opacity-65 transition-opacity duration-300 group-hover:opacity-100" />
                        {/* Atmospheric Blurred Artwork Wash */}
                        {(item.backdrop || item.poster) && (
                          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.14]">
                            <img
                              referrerPolicy="no-referrer"
                              src={item.backdrop || item.poster}
                              alt=""
                              className="h-full w-full scale-110 object-cover blur-2xl saturate-150"
                            />
                            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D14] via-[#0B0D14]/84 to-[#0B0D14]/65" />
                          </div>
                        )}

                        <div className="relative z-10 flex h-full items-stretch gap-3.5 p-3.5 sm:gap-5 sm:p-4">
                          {/* Uncropped 2:3 Collector Poster (auto-switches to frosted object-contain for square/wide promo art) */}
                          {(() => {
                            const isWideArt = Boolean(
                              widePosterIds[item.id] || /1080x1080|keralatv\.in|aguamenti\.news/i.test(String(item.poster || ''))
                            );
                            return (
                              <div className="poster-sheen relative aspect-[2/3] w-[112px] shrink-0 self-center overflow-hidden rounded-2xl border border-white/15 bg-obsidian shadow-[0_14px_32px_rgba(0,0,0,0.75)] ring-1 ring-inset ring-white/10 transition duration-300 group-hover:border-gold/50 sm:w-[128px]">
                                {isWideArt && item.poster && (
                                  <img
                                    aria-hidden="true"
                                    referrerPolicy="no-referrer"
                                    src={item.poster}
                                    alt=""
                                    className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-45 blur-xl saturate-150"
                                  />
                                )}
                                <img
                                  referrerPolicy="no-referrer"
                                  src={item.poster || FALLBACK_POSTER}
                                  onLoad={(e) => {
                                    const img = e.currentTarget;
                                    if (img.naturalWidth && img.naturalHeight && img.naturalWidth / img.naturalHeight > 0.82) {
                                      setWidePosterIds((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }));
                                    }
                                  }}
                                  onError={(e) => {
                                    e.currentTarget.src = FALLBACK_POSTER;
                                  }}
                                  alt={item.title}
                                  className={`relative z-10 h-full w-full transition duration-500 group-hover:scale-[1.03] ${
                                    isWideArt ? 'object-contain object-center p-1' : 'object-cover object-top'
                                  }`}
                                />
                              </div>
                            );
                          })()}

                          {/* Vertically Centered Editorial Premiere Details (Zero hollow vertical gap) */}
                          <div className="flex min-w-0 flex-1 flex-col justify-center">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-baseline gap-1 rounded-lg border border-gold/40 bg-gold/[0.14] px-2 py-0.5 text-[11px] font-bold tracking-wide text-gold tabular-nums sm:hidden">
                                {ed ? (
                                  <>
                                    <span>{ed.month}</span>
                                    <span className="text-xs text-white">{ed.day}</span>
                                  </>
                                ) : (
                                  'TBA'
                                )}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/12 px-2.5 py-0.5 text-[11px] font-bold tracking-tight text-amber-200 tabular-nums sm:hidden">
                                <Clock className="h-3 w-3 text-gold" />
                                {releaseDate ? formatCountdownDHM(releaseDate, nowTick) : countdownLabel}
                              </span>
                              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ottBadgeClass(item.ott)}`}>
                                {item.ott || 'Expected OTT'}
                              </span>
                              {isTheatre && (
                                <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold text-gold/95">
                                  Theatre → OTT
                                </span>
                              )}
                            </div>

                            <h4 className="mt-2 line-clamp-2 font-display text-base font-bold leading-snug text-white transition group-hover:text-gold sm:text-[19px]">
                              {item.title}{' '}
                              {item.year && (
                                <span className="font-sans text-xs font-semibold text-gold/85 tabular-nums">({item.year})</span>
                              )}
                            </h4>

                            {(item.runtime || item.language) && (
                              <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
                                {[item.runtime, item.language].filter(Boolean).join(' • ')}
                              </p>
                            )}

                            {((item as any).hook || (item as any).summary) && (
                              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-300/95">
                                {(item as any).hook || (item as any).summary}
                              </p>
                            )}

                            {(() => {
                              const pcGenres = normalizeGenresForDisplay(item.genres, profileMemory?.extraGenres || [], false).slice(0, 3);
                              const pcMoods = normalizeMoodsForDisplay((item as any).mood, profileMemory?.extraMoods || [], false).slice(0, 2);
                              if (!pcGenres.length && !pcMoods.length) return null;
                              return (
                                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                                  {pcGenres.map((g) => (
                                    <span
                                      key={g}
                                      className="rounded-full border border-gold/30 bg-gold/[0.08] px-2.5 py-0.5 text-[10px] font-medium text-[#ebd594]"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                  {pcMoods.map((m) => (
                                    <span
                                      key={m}
                                      className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-2.5 py-0.5 text-[10px] font-medium text-[#a7e3cb]"
                                    >
                                      {m}
                                    </span>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>

                          {/* Gilded Premiere Chronograph Plaque (sm+ / Desktop) */}
                          {(() => {
                            const parts = getCountdownParts(releaseDate, nowTick);
                            return (
                              <div className="relative hidden shrink-0 flex-col items-center justify-center overflow-hidden rounded-2xl border border-gold/35 bg-gradient-to-b from-[#17140d]/95 via-[#0c0e16]/95 to-[#090b12]/95 px-4 py-3.5 text-center shadow-[0_12px_32px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,240,190,0.16)] ring-1 ring-inset ring-gold/15 sm:flex sm:min-w-[178px]">
                                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/80 to-transparent" />
                                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(230,184,79,0.22),transparent_68%)]" />
                                <span className="relative z-10 text-[9px] font-bold uppercase tracking-[0.26em] text-gold/80">
                                  Premieres
                                </span>
                                <div className="relative z-10 mt-1 flex items-baseline gap-1.5">
                                  <span className="font-display text-sm font-bold uppercase tracking-[0.14em] text-gold/95">
                                    {ed ? ed.month : 'TBA'}
                                  </span>
                                  <span className="bg-gradient-to-b from-white via-[#f7e7b8] to-[#d4af37] bg-clip-text font-display text-3xl font-bold leading-none text-transparent tabular-nums">
                                    {ed ? ed.day : '—'}
                                  </span>
                                </div>
                                {parts && !parts.isToday ? (
                                  <div className="relative z-10 mt-3 grid grid-cols-3 gap-1.5">
                                    {[
                                      { val: parts.days, lbl: 'DAYS' },
                                      { val: parts.hours, lbl: 'HRS' },
                                      { val: parts.mins, lbl: 'MIN' }
                                    ].map((cell) => (
                                      <div
                                        key={cell.lbl}
                                        className="flex min-w-[44px] flex-col items-center rounded-xl border border-gold/25 bg-black/55 px-1.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                                      >
                                        <span className="font-mono text-xs font-bold leading-none text-[#f7e7b8] tabular-nums">
                                          {cell.val}
                                        </span>
                                        <span className="mt-1 text-[8px] font-bold tracking-[0.14em] text-zinc-400">
                                          {cell.lbl}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="relative z-10 mt-2.5 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-3 py-0.5 text-[10px] font-bold text-emerald-300">
                                    {countdownLabel}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        {/* Animated Champagne-Gold Countdown Progress Rail */}
                        <div className="relative z-10 h-[2px] w-full bg-white/[0.05]">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${progressPct}%` }}
                            transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                            className="h-full bg-gradient-to-r from-gold/35 via-gold to-emerald-300/90 shadow-[0_0_10px_rgba(230,184,79,0.65)]"
                          />
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              ) : (
                <div className="glass-card rounded-2xl p-6 text-center text-sm text-zinc-400">
                  No upcoming premieres scheduled right now.
                </div>
              )}
            </div>

            {/* TIER 3: NEXT CHAPTERS (RETURNING SEASONS & SEQUELS FROM WATCHED VAULT — DEDUPED AGAINST LIVE & CALENDAR) */}
            {(() => {
              const higherTierTitles = new Set([
                ...cinebellBuckets.live.map((e) => String(e.item.title || '').trim().toLowerCase()),
                ...cinebellBuckets.upcoming.map((e) => String(e.item.title || '').trim().toLowerCase())
              ]);
              const visibleNextChapters = seasonAlerts.filter((item) => {
                const k = String(item.nextChapter?.title || item.title || '').trim().toLowerCase();
                return !higherTierTitles.has(k);
              });
              if (!visibleNextChapters.length) return null;
              return (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold tracking-wide text-white">
                    <Sparkles className="h-4 w-4 text-gold" /> Next Chapters
                  </h3>
                  <span className="text-xs font-medium text-zinc-400 tabular-nums">
                    {visibleNextChapters.length} {visibleNextChapters.length === 1 ? 'chapter' : 'chapters'}
                  </span>
                </div>

                <div className="space-y-3.5">
                  {visibleNextChapters.map((item, idx) => {
                    const ch = item.nextChapter;
                    const isSequel = ch?.kind === 'sequel';
                    const isLive = Boolean(ch?.isLive);
                    const isFav = isFavouriteTitle(item.title);
                    const ed = ch?.releaseDate ? formatEditorialDate(ch.releaseDate) : null;
                    const displayTitle = ch?.title || item.title;
                    const displayNote = ch?.label || item.nextSeasonAlert || '';
                    const targetChapterDate = ch?.releaseDate || ch?.theatricalDate || '';
                    const chapterMonthYear =
                      targetChapterDate && !isNaN(new Date(targetChapterDate).getTime())
                        ? new Date(targetChapterDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        : '';
                    const hasOttDate = Boolean(ch?.releaseDate && !ch?.isTheatrical);
                    const chapterOttName = ch?.ott && !/theatre|theater|theatrical|tba/i.test(ch.ott) ? ch.ott : '';
                    const chapterStatusTag = isLive
                      ? ''
                      : hasOttDate && chapterMonthYear
                      ? `${chapterOttName || 'OTT'} • ${chapterMonthYear}`
                      : chapterMonthYear
                      ? `In Theatres • ${chapterMonthYear}`
                      : '';
                    const alreadyTracked = watchlist.some(
                      (w) =>
                        w.status !== 'Watched' &&
                        String(w.title || '').trim().toLowerCase() === String(displayTitle).trim().toLowerCase()
                    );

                    return (
                      <motion.article
                        key={item.id}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.28, delay: Math.min(idx * 0.05, 0.25), ease: [0.22, 1, 0.36, 1] }}
                        onClick={() => setDetailItem(item)}
                        className="glass-card group relative cursor-pointer overflow-hidden rounded-2xl border border-gold/25 transition duration-300 hover:-translate-y-0.5 hover:border-gold/55 hover:shadow-[0_20px_52px_rgba(230,184,79,0.14)]"
                      >
                        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-gold/55 to-transparent opacity-65 transition-opacity duration-300 group-hover:opacity-100" />
                        {(item.backdrop || ch?.poster || item.poster) && (
                          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.14]">
                            <img
                              referrerPolicy="no-referrer"
                              src={item.backdrop || ch?.poster || item.poster}
                              alt=""
                              className="h-full w-full scale-110 object-cover blur-2xl saturate-150"
                            />
                            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D14] via-[#0B0D14]/84 to-[#0B0D14]/65" />
                          </div>
                        )}

                        <div className="relative z-10 flex h-full items-stretch gap-3.5 p-3.5 sm:p-4">
                          {/* True 2:3 Framed Poster + Gold Heart Favourite Seal */}
                          <div className="poster-sheen relative aspect-[2/3] w-[100px] shrink-0 self-center overflow-hidden rounded-2xl border border-white/15 bg-obsidian shadow-[0_14px_32px_rgba(0,0,0,0.75)] ring-1 ring-inset ring-white/10 transition duration-300 group-hover:border-gold/45 sm:w-[114px]">
                            <img
                              referrerPolicy="no-referrer"
                              src={ch?.poster || item.poster || FALLBACK_POSTER}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_POSTER;
                              }}
                              alt={displayTitle}
                              className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04]"
                            />
                            {isFav && (
                              <span
                                title="Watched Vault Favourite"
                                className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-gold/55 bg-[#090B12]/80 text-gold shadow-md backdrop-blur-md"
                              >
                                <Heart className="h-3 w-3 fill-current" />
                              </span>
                            )}
                          </div>

                          <div className="flex min-w-0 flex-1 flex-col justify-center">
                            {/* Type Pill + Unified Status + Subtle Watched Vault Heritage Seal */}
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isLive ? (
                                  <>
                                    <span className="live-pulse inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                      Streaming Now
                                    </span>
                                    <span className="rounded-full border border-gold/35 bg-gold/[0.12] px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#ebd594]">
                                      {isSequel ? 'Upcoming Sequel' : 'New Season'}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="inline-flex items-center rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-emerald-300">
                                      {isSequel ? 'Upcoming Sequel' : 'Returning Season'}
                                    </span>
                                    {chapterStatusTag && (
                                      <span
                                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold backdrop-blur-md ${
                                          hasOttDate && chapterOttName
                                            ? ottBadgeClass(chapterOttName)
                                            : 'border-gold/45 bg-[#090B12]/82 text-[#ebd594]'
                                        }`}
                                      >
                                        {chapterStatusTag}
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                              <span className="hidden text-[10px] font-bold uppercase tracking-[0.18em] text-gold/70 sm:inline">
                                From Watched Vault
                              </span>
                            </div>

                            <h4 className="mt-1.5 line-clamp-2 font-display text-[15px] font-bold leading-snug text-white transition group-hover:text-gold sm:text-base">
                              {displayTitle}
                            </h4>

                            {displayNote && displayNote.trim().toLowerCase() !== chapterStatusTag.trim().toLowerCase() && (
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-gold/90">
                                {displayNote}
                              </p>
                            )}

                            {(() => {
                              const ncGenres = normalizeGenresForDisplay(item.genres, profileMemory?.extraGenres || [], false).slice(0, 3);
                              const ncMoods = normalizeMoodsForDisplay(item.mood, profileMemory?.extraMoods || [], false).slice(0, 2);
                              if (!ncGenres.length && !ncMoods.length) return null;
                              return (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {ncGenres.map((g) => (
                                    <span
                                      key={g}
                                      className="rounded-full border border-gold/30 bg-gold/[0.08] px-2.5 py-0.5 text-[10px] font-medium text-[#ebd594]"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                  {ncMoods.map((m) => (
                                    <span
                                      key={m}
                                      className="rounded-full border border-emerald-400/30 bg-[#0d261e]/85 px-2.5 py-0.5 text-[10px] font-medium text-[#a7e3cb]"
                                    >
                                      {m}
                                    </span>
                                  ))}
                                </div>
                              );
                            })()}

                            {isLive && (
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${ottBadgeClass(ch?.ott || item.ott)}`}>
                                  {ch?.ott || item.ott || 'OTT'}
                                </span>
                              </div>
                            )}

                            {/* Exact same full-size Add to Cinephile button as Cinepicks */}
                            <div className="mt-3">
                              {isLive && (item.url || item.ott) ? (
                                <a
                                  href={getCanonicalOttUrl(item.url, item.ott, item.title)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => handleSmartWatchClick(e, item.url, item.ott, item.title)}
                                  className="btn-gold-luxury inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold tracking-wide"
                                >
                                  <Play className="h-4 w-4 fill-current" /> Watch Now
                                </a>
                              ) : alreadyTracked ? (
                                <span className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-[#0d261e]/85 px-5 py-2 text-xs font-bold tracking-wide text-[#a7e3cb]">
                                  <Check className="h-4 w-4" /> In Cinephile
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleTrackNextChapter(item);
                                  }}
                                  className="btn-gold-luxury inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold tracking-wide"
                                >
                                  <Plus className="h-4 w-4" /> Add to Cinephile
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              </div>
              );
            })()}

            {/* 60-Day Stale Nudges */}
            {staleBellItems.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold tracking-wide text-amber-300">
                    <Clock className="h-4 w-4" /> Waiting in Queue (60+ Days)
                  </h3>
                  <span className="text-xs font-medium text-zinc-400 tabular-nums">{staleBellItems.length}</span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {staleBellItems.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setDetailItem(item)}
                      className="glass-card flex cursor-pointer items-center justify-between gap-3 rounded-2xl p-3.5 transition hover:border-amber-400/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-white">{item.title}</p>
                        <p className="mt-0.5 text-xs text-zinc-400">In your queue 60+ days • {item.ott}</p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setWatchedModalItem(item);
                        }}
                        className="shrink-0 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                      >
                        Mark Watched
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.section>
        )}

        {/* ==================== PAGE 4: CHAT ✨ ==================== */}
        {activePage === 'chat' && (
          <motion.div
            key="page-chat"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
          <CuratorChat
            chatHistory={chatHistory}
            watchlist={watchlist}
            profileMemory={profileMemory}
            pendingPrompt={pendingChatPrompt}
            onClearPendingPrompt={() => setPendingChatPrompt('')}
            sharedIncoming={sharedIncoming}
            onClearSharedIncoming={() => setSharedIncoming(null)}
            chatLocked={!unlockedPin}
            guestPreview={guestPreview}
            unlockedPin={unlockedPin}
            onRequestUnlock={() => setPinModalOpen(true)}
            onChatSuccess={(data, userText) => {
              setChatHistory((prev) => [
                ...prev,
                { role: 'user', text: userText },
                {
                  role: 'assistant',
                  text: data.reply,
                  recommendations: data.recommendations || [],
                  followUps: Array.isArray(data.followUps) ? data.followUps : [],
                  profileSaved: Boolean(data.profileSaved),
                  vaultSaved: Boolean(data.vaultSaved),
                  appliedActions: Array.isArray(data.appliedActions) ? data.appliedActions : []
                }
              ]);
              if (data.profileMemory) setProfileMemory(data.profileMemory);
              if (Array.isArray(data.watchlist)) {
                setWatchlist(data.watchlist);
                persistCache(data.watchlist, recommended);
              }
            }}
            onClearChat={handleClearChat}
            onAddRec={handleApproveRec}
            onRemoveFromWatchlist={handleRemoveFromWatchlistFromChat}
            onMarkWatched={handleMarkWatchedFromChat}
            onToggleFavourite={handleToggleFavouriteFromChat}
            onOpenTrailer={(t) => setTrailerState(t)}
            showToast={showToast}
          />
          </motion.div>
        )}
      </main>

      {/* Frosted-Glass Mobile Bottom Tab Bar (Lucide Icons + Framer Motion Sliding Pill) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-gold/20 bg-[#090B12] px-2 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] shadow-[0_-16px_42px_rgba(0,0,0,0.92)] sm:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {navItems.map((n) => {
            const Icon = n.icon;
            const on = activePage === n.id;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setActivePage(n.id);
                  window.scrollTo({ top: 0 });
                }}
                className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-semibold transition ${
                  on ? 'text-gold' : 'text-zinc-400'
                }`}
              >
                {on && (
                  <motion.span
                    layoutId="mobActivePill"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl border border-gold/25 bg-gold/12"
                  />
                )}
                <span className="relative z-10 flex items-center justify-center">
                  <Icon className="h-5 w-5" />
                  {n.count !== undefined && n.count > 0 && (
                    <span className="absolute -right-4 -top-2 rounded-full border border-gold/40 bg-[#1B1710] px-1.5 py-[1px] text-[9px] font-bold leading-tight text-gold ring-2 ring-[#090B12] tabular-nums">
                      {n.count}
                    </span>
                  )}
                </span>
                <span className="relative z-10">{n.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <TrailerModal trailer={trailerState} onClose={() => setTrailerState(null)} />
      <DetailDrawer
        item={detailItem}
        profileMemory={profileMemory}
        dnaPct={detailItem ? dnaMatchMap[detailItem.id] : undefined}
        isFavourite={detailItem ? isFavouriteTitle(detailItem.title) : false}
        isFavouriteTitle={isFavouriteTitle}
        vaultMode={isVaultTab}
        radarItem={detailRadarItem}
        radarBusy={Boolean(detailRadarItem && radarBusyId === detailRadarItem.id)}
        onCheckRadarDate={handleCheckRadarDate}
        onDismissRadar={handleDismissRadar}
        onRateSinglePart={handleRateSinglePart}
        onToggleFavourite={handleToggleFavouriteFromVault}
        onClose={() => {
          setDetailItem(null);
          setDetailRadarItem(null);
        }}
        onOpenTrailer={(t) => {
          setDetailItem(null);
          setTrailerState(t);
        }}
        onMarkWatched={(it) => {
          setDetailItem(null);
          setWatchedModalItem(it);
        }}
        onMarkPaused={(it) => {
          setDetailItem(null);
          setHalfModalItem(it);
        }}
      />
      <WatchedRatingModal item={watchedModalItem} goatCount={vaultDna.goatCount} onClose={() => setWatchedModalItem(null)} onSave={handleSaveWatched} />
      <HalfWatchedModal item={halfModalItem} onClose={() => setHalfModalItem(null)} onSave={handleSaveHalf} onWatchedInTheatre={handleWatchedInTheatreFromCinephile} />
      <DismissRecModal item={dismissModalItem} source={dismissModalSource} onClose={() => setDismissModalItem(null)} onConfirm={handleConfirmDismissRec} />
      <PickForMeModal
        open={pick2Open}
        watchlist={watchlist}
        profileMemory={profileMemory}
        extraGenres={profileMemory?.extraGenres || []}
        extraMoods={profileMemory?.extraMoods || []}
        guestPreview={guestPreview}
        onClose={() => setPick2Open(false)}
        onOpenTrailer={(t) => {
          setPick2Open(false);
          setTrailerState(t);
        }}
        onOpenDetails={(it) => setDetailItem(it)}
      />
      <PostWatchModal item={postWatchItem} onClose={() => setPostWatchItem(null)} />
      <WrappedModal open={wrappedOpen} vault={watchedVaultPool} profileMemory={profileMemory} onClose={() => setWrappedOpen(false)} showToast={showToast} />
      <PinModal open={pinModalOpen} onClose={() => setPinModalOpen(false)} onVerify={handleVerifyPin} />
      <SettingsModal
        open={settingsOpen}
        profileMemory={profileMemory}
        onClose={() => setSettingsOpen(false)}
        onSaveNotes={handleSaveNotes}
        onExportBackup={handleExportBackup}
      />

      {/* Quiet-Luxury Stacked Obsidian-Gold Toasts */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-24 left-1/2 z-50 flex w-[min(92vw,390px)] -translate-x-1/2 flex-col items-center gap-2 sm:bottom-6"
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => {
            const toneStyle =
              t.tone === 'error'
                ? {
                    border: 'border-rose-400/45',
                    iconBg: 'bg-rose-500/15 border-rose-400/35 text-rose-300',
                    text: 'text-rose-100',
                    bar: 'from-rose-400/70 via-rose-300 to-rose-400/70'
                  }
                : t.tone === 'alert'
                ? {
                    border: 'border-amber-400/45',
                    iconBg: 'bg-amber-500/15 border-amber-400/35 text-amber-300',
                    text: 'text-amber-100',
                    bar: 'from-amber-400/70 via-gold to-amber-300'
                  }
                : t.tone === 'gold'
                ? {
                    border: 'border-[#D4AF37]/50',
                    iconBg: 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#F7E8BC]',
                    text: 'text-[#FAF0D0]',
                    bar: 'from-[#B8922E] via-[#F7E8BC] to-[#D4AF37]'
                  }
                : {
                    border: 'border-emerald-400/40',
                    iconBg: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300',
                    text: 'text-zinc-100',
                    bar: 'from-emerald-400/70 via-gold to-emerald-300'
                  };
            return (
              <motion.div
                key={t.id}
                layout
                drag="y"
                dragConstraints={{ top: 0, bottom: 48 }}
                dragElastic={0.25}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 22 || info.velocity.y > 180) dismissToast(t.id);
                }}
                initial={{ opacity: 0, y: 18, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 440, damping: 30 }}
                className={`pointer-events-auto relative flex w-auto max-w-full cursor-grab items-center gap-2.5 overflow-hidden rounded-2xl border bg-gradient-to-b from-[#171510]/95 via-[#101218]/95 to-[#090A0F]/95 px-3.5 py-2.5 shadow-[0_18px_46px_rgba(0,0,0,0.82)] backdrop-blur-xl active:cursor-grabbing ${toneStyle.border}`}
              >
                <div className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-[#F7E8BC]/45 to-transparent" />
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${toneStyle.iconBg}`}>
                  {t.tone === 'error' ? (
                    <X className="h-3 w-3" />
                  ) : t.tone === 'alert' ? (
                    <BellRing className="h-3 w-3" />
                  ) : t.tone === 'gold' ? (
                    <Sparkles className="h-3 w-3" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                </span>
                <span className={`text-xs font-medium leading-snug ${toneStyle.text}`}>{t.message}</span>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToast(t.id)}
                  className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                >
                  <X className="h-3 w-3" />
                </button>
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: t.duration / 1000, ease: 'linear' }}
                  className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-gradient-to-r ${toneStyle.bar}`}
                />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </>
  );
}
