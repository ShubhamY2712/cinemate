export interface CastProfile {
  name: string;
  gender: number; // 1 = female (Actress), 2 = male (Actor), 0 = unspecified (backend/DNA only)
  profileUrl?: string;
}

export interface WatchlistItem {
  id: string;
  type: 'movie' | 'series';
  section?: 'active' | 'future';
  title: string;
  year?: string;
  ott: string;
  ottTag?: string;
  runtime?: string;
  genres?: string[];
  language?: string;
  mood?: string | string[];
  hook?: string;
  summary?: string;
  poster?: string;
  backdrop?: string;
  trailerKey?: string;
  voteAverage?: string;
  reviewSource?: string;
  cast?: string[];
  castProfiles?: CastProfile[];
  url?: string;
  status?: 'To Watch' | 'Half-Watched' | 'Watched' | 'Dropped';
  watchedVia?: 'ott' | 'theatre';
  rating?: number;
  isMasterpiece?: boolean;
  userReview?: string;
  progressNote?: string;
  dropReason?: string;
  parts?: Array<{ label: string; title: string; year?: string; runtime?: string; note?: string; ott?: string; status: string; rating?: number; isMasterpiece?: boolean }>;
  releaseDate?: string;
  theatricalDate?: string;
  expectedLabel?: string;
  ottShiftAlert?: string;
  nextSeasonAlert?: string;
  nextChapter?: {
    kind: 'season' | 'sequel';
    title: string;
    label: string;
    releaseDate?: string;
    theatricalDate?: string;
    isTheatrical?: boolean;
    isLive?: boolean;
    poster?: string;
    backdrop?: string;
    ott?: string;
  };
  addedAt?: string;
  watchedAt?: string;
  updatedAt?: string;
  lastChapterScanAt?: string;
}

export interface RecommendedItem {
  id: string;
  type: 'movie' | 'series';
  title: string;
  year?: string;
  summary?: string;
  genres?: string[];
  mood?: string[];
  setting?: string;
  language?: string;
  ott: string;
  ottTag?: string;
  runtime?: string;
  finalBossReason?: string;
  badge?: string;
  poster?: string;
  backdrop?: string;
  trailerKey?: string;
  voteAverage?: string;
  cast?: string[];
  castProfiles?: CastProfile[];
  url?: string;
  releaseDate?: string;
  alreadyWatched?: boolean;
  parts?: WatchlistItem['parts'];
  createdAt?: string;
}

export interface RadarItem {
  id: string;
  title: string;
  parentTitle: string;
  parentId?: string;
  kind: 'sequel' | 'season';
  type: 'movie' | 'series';
  label: string;
  ott?: string;
  releaseDate?: string;
  theatricalDate?: string;
  expectedYear?: string;
  isTheatrical?: boolean;
  poster?: string;
  backdrop?: string;
  note?: string;
  addedAt?: string;
  lastCheckedAt?: string;
}

export interface ChatFollowUp {
  label: string;
  prompt: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  recommendations?: RecommendedItem[];
  followUps?: ChatFollowUp[];
  profileSaved?: boolean;
  vaultSaved?: boolean;
  appliedActions?: string[];
  createdAt?: string;
}

export interface ProfileMemory {
  watchedAndLoved: string[];
  watchedRatings?: Record<string, number>;
  extraGenres: string[];
  extraMoods: string[];
  tasteNotes: string;
}
