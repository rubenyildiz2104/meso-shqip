// Spaced Repetition Engine (SM-2 based) with staged progression.
// Storage schema stays backward compatible with v1 saves: every new field is
// optional and sanitised on load/import, so existing progress is preserved.

export type Dialect = 'gheg' | 'tosk';
export type CardStage = 'preview' | 'recognition' | 'production' | 'mastered';
export type Grade = 1 | 2 | 3 | 4; // 1 Again, 2 Hard, 3 Good, 4 Easy

export interface Phrase {
  id: number;
  french: string;
  gheg: string;
  tosk: string;
  category: string;
  notes?: string;
}

export interface CardProgress {
  id: number;
  stage: CardStage;
  reps: number;
  interval: number; // days
  easeFactor: number;
  dueDate: string; // YYYY-MM-DD, '' when never studied
  lastReviewed: string | null;
  isBookmarked?: boolean;
  introducedDate?: string; // YYYY-MM-DD the phrase was first discovered
  lapses?: number;
  reviews?: number;
  correct?: number;
}

export interface UserSettings {
  primaryDialect: Dialect;
  dailyNewCards: number;
  showComparison: boolean;
  dailyGoal: number; // rated reviews per day
  speechRate: number; // 0.6 - 1.2
}

export interface UserStats {
  streak: number;
  bestStreak: number;
  lastStudyDate: string;
  totalReviews: number;
  correctReviews: number;
  reviewsToday: number;
  reviewsDate: string;
}

export interface AppState {
  settings: UserSettings;
  stats: UserStats;
  cards: Record<number, CardProgress>;
}

const STORAGE_KEY = 'meso_shqip_app_state_v1';

// Phrases removed in the everyday-Gheg cleanup (v1.2): their saved progress
// is dropped on load/import so orphaned cards cannot block new-card limits.
export const REMOVED_PHRASE_IDS = new Set([11,12,13,14,15,16,17,21,24,40,45,54,55,56,58,60,63,69,71,73,76,77,78,79,80,81,84,87,94,95,96,97,98,99,103,104,105,106,107,111,112,115]);

export const DEFAULT_STATE: AppState = {
  settings: {
    primaryDialect: 'gheg',
    dailyNewCards: 10,
    showComparison: true,
    dailyGoal: 20,
    speechRate: 0.9,
  },
  stats: {
    streak: 0,
    bestStreak: 0,
    lastStudyDate: '',
    totalReviews: 0,
    correctReviews: 0,
    reviewsToday: 0,
    reviewsDate: '',
  },
  cards: {},
};

export function newCard(id: number): CardProgress {
  return {
    id,
    stage: 'preview',
    reps: 0,
    interval: 0,
    easeFactor: 2.5,
    dueDate: '',
    lastReviewed: null,
    lapses: 0,
    reviews: 0,
    correct: 0,
  };
}

/** Local (not UTC) YYYY-MM-DD, so due dates/streaks flip at local midnight. */
export function toDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function getTodayString(now = new Date()): string {
  return toDateString(now);
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

// ---------- Sanitisation / migration ----------

const STAGES: CardStage[] = ['preview', 'recognition', 'production', 'mastered'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeAppState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Record<string, unknown>;
  if (!input.cards && !input.settings && !input.stats) return null;

  const s = (input.settings ?? {}) as Record<string, unknown>;
  const settings: UserSettings = {
    primaryDialect: s.primaryDialect === 'tosk' ? 'tosk' : 'gheg',
    dailyNewCards: Math.round(num(s.dailyNewCards, 10, 1, 50)),
    showComparison: s.showComparison !== false,
    dailyGoal: Math.round(num(s.dailyGoal, 20, 5, 200)),
    speechRate: num(s.speechRate, 0.9, 0.6, 1.2),
  };

  const t = (input.stats ?? {}) as Record<string, unknown>;
  const streak = Math.round(num(t.streak, 0, 0, 100000));
  const stats: UserStats = {
    streak,
    bestStreak: Math.max(streak, Math.round(num(t.bestStreak, streak, 0, 100000))),
    lastStudyDate: typeof t.lastStudyDate === 'string' && DATE_RE.test(t.lastStudyDate) ? t.lastStudyDate : '',
    totalReviews: Math.round(num(t.totalReviews, 0, 0, 1000000)),
    correctReviews: Math.round(num(t.correctReviews, 0, 0, 1000000)),
    reviewsToday: Math.round(num(t.reviewsToday, 0, 0, 100000)),
    reviewsDate: typeof t.reviewsDate === 'string' && DATE_RE.test(t.reviewsDate) ? t.reviewsDate : '',
  };

  const cards: Record<number, CardProgress> = {};
  const rawCards = (input.cards ?? {}) as Record<string, unknown>;
  if (rawCards && typeof rawCards === 'object') {
    for (const [key, value] of Object.entries(rawCards)) {
      const id = Number(key);
      if (!Number.isInteger(id) || id <= 0 || REMOVED_PHRASE_IDS.has(id) || !value || typeof value !== 'object') continue;
      const c = value as Record<string, unknown>;
      cards[id] = {
        id,
        stage: STAGES.includes(c.stage as CardStage) ? (c.stage as CardStage) : 'preview',
        reps: Math.round(num(c.reps, 0, 0, 1000)),
        interval: Math.round(num(c.interval, 0, 0, 3650)),
        easeFactor: num(c.easeFactor, 2.5, 1.3, 3),
        dueDate: typeof c.dueDate === 'string' && DATE_RE.test(c.dueDate) ? c.dueDate : '',
        lastReviewed: typeof c.lastReviewed === 'string' ? c.lastReviewed : null,
        isBookmarked: c.isBookmarked === true,
        introducedDate:
          typeof c.introducedDate === 'string' && DATE_RE.test(c.introducedDate)
            ? c.introducedDate
            : undefined,
        lapses: Math.round(num(c.lapses, 0, 0, 100000)),
        reviews: Math.round(num(c.reviews, 0, 0, 100000)),
        correct: Math.round(num(c.correct, 0, 0, 100000)),
      };
    }
  }
  return { settings, stats, cards };
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    return sanitizeAppState(JSON.parse(raw)) ?? structuredClone(DEFAULT_STATE);
  } catch (e) {
    console.error('Failed to load app state from localStorage:', e);
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Failed to save app state to localStorage:', e);
  }
}

// ---------- Streak & daily counters ----------

/** Call on every study action. Preview counts for the streak, not as a review. */
export function recordStudyAction(
  stats: UserStats,
  grade: Grade,
  isPreview: boolean,
  today = getTodayString(),
): UserStats {
  let { streak, bestStreak, lastStudyDate } = stats;
  if (lastStudyDate !== today) {
    streak = lastStudyDate === addDays(today, -1) ? streak + 1 : 1;
    bestStreak = Math.max(bestStreak, streak);
    lastStudyDate = today;
  }
  const reviewsToday = stats.reviewsDate === today ? stats.reviewsToday : 0;
  return {
    ...stats,
    streak,
    bestStreak,
    lastStudyDate,
    totalReviews: stats.totalReviews + (isPreview ? 0 : 1),
    correctReviews: stats.correctReviews + (!isPreview && grade >= 3 ? 1 : 0),
    reviewsToday: reviewsToday + (isPreview ? 0 : 1),
    reviewsDate: today,
  };
}

export function reviewsDoneToday(stats: UserStats, today = getTodayString()): number {
  return stats.reviewsDate === today ? stats.reviewsToday : 0;
}

// ---------- SM-2 ----------

export function calculateSM2(card: CardProgress, grade: Grade, today = getTodayString()): CardProgress {
  const now = new Date().toISOString();
  const base: CardProgress = {
    ...card,
    lastReviewed: now,
    reviews: (card.reviews ?? 0) + (card.stage === 'preview' ? 0 : 1),
    correct: (card.correct ?? 0) + (card.stage !== 'preview' && grade >= 3 ? 1 : 0),
    lapses: (card.lapses ?? 0) + (card.stage !== 'preview' && grade === 1 ? 1 : 0),
  };

  if (card.stage === 'preview') {
    return {
      ...base,
      stage: 'recognition',
      interval: 0,
      dueDate: today,
      introducedDate: card.introducedDate ?? today,
    };
  }

  let { stage, reps, interval, easeFactor } = card;

  if (stage === 'recognition') {
    if (grade >= 3) {
      stage = 'production';
      reps = 1;
      interval = grade === 4 ? 2 : 1;
    } else {
      interval = 0; // stays due today; the session re-queues it
      if (grade === 1) easeFactor = Math.max(1.3, easeFactor - 0.1);
    }
  } else {
    if (grade === 1) {
      reps = 0;
      interval = 0;
      stage = 'production';
      easeFactor = Math.max(1.3, easeFactor - 0.2);
    } else if (grade === 2) {
      interval = Math.max(1, Math.round(interval * 1.2));
      easeFactor = Math.max(1.3, easeFactor - 0.15);
    } else if (grade === 3) {
      interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(interval * easeFactor);
      reps += 1;
    } else {
      interval = reps === 0 ? 2 : reps === 1 ? 5 : Math.round(interval * easeFactor * 1.3);
      reps += 1;
      easeFactor = Math.min(3.0, easeFactor + 0.15);
    }
    if (interval >= 21) stage = 'mastered';
    else if (stage === 'mastered') stage = 'production';
  }

  return { ...base, stage, reps, interval, easeFactor, dueDate: addDays(today, interval) };
}

/** Human label for what a grade would schedule, e.g. "aujourd'hui", "3 j". */
export function intervalLabel(card: CardProgress, grade: Grade): string {
  const { interval } = calculateSM2(card, grade);
  if (interval === 0) return "aujourd'hui";
  if (interval === 1) return 'demain';
  if (interval < 30) return `${interval} j`;
  return `${Math.round(interval / 30)} mois`;
}

// ---------- Queue ----------

/** A card only counts as started once it has actually been studied. */
export function isStarted(card: CardProgress | undefined): boolean {
  return !!card && card.lastReviewed !== null;
}

export function isDue(card: CardProgress | undefined, today = getTodayString()): boolean {
  return isStarted(card) && !!card!.dueDate && card!.dueDate <= today;
}

function introducedTodayCount(cards: Record<number, CardProgress>, today: string): number {
  return Object.values(cards).filter((c) => {
    if (c.introducedDate) return c.introducedDate === today;
    // Legacy saves have no introducedDate: approximate with first-review day.
    return c.stage !== 'preview' && c.lastReviewed?.slice(0, 10) === today && (c.reviews ?? 0) <= 1;
  }).length;
}

export function getSessionQueue(
  allPhrases: Phrase[],
  cardsState: Record<number, CardProgress>,
  dailyNewLimit: number,
  today = getTodayString(),
): Phrase[] {
  const due: Phrase[] = [];
  const unstarted: Phrase[] = [];
  for (const phrase of allPhrases) {
    const card = cardsState[phrase.id];
    if (isDue(card, today)) due.push(phrase);
    else if (!isStarted(card)) unstarted.push(phrase);
  }
  // Most overdue first; favourites and production cards before recognition.
  const stageRank = (p: Phrase) =>
    cardsState[p.id]?.stage === 'production' || cardsState[p.id]?.stage === 'mastered' ? 0 : 1;
  due.sort((a, b) => {
    const ca = cardsState[a.id];
    const cb = cardsState[b.id];
    if (ca.dueDate !== cb.dueDate) return ca.dueDate < cb.dueDate ? -1 : 1;
    if (!!ca.isBookmarked !== !!cb.isBookmarked) return ca.isBookmarked ? -1 : 1;
    return stageRank(a) - stageRank(b);
  });

  const remainingNew = Math.max(0, dailyNewLimit - introducedTodayCount(cardsState, today));
  // Favourited new phrases first, then phrasebook order.
  unstarted.sort((a, b) => Number(!!cardsState[b.id]?.isBookmarked) - Number(!!cardsState[a.id]?.isBookmarked));
  return [...due, ...unstarted.slice(0, remainingNew)];
}

export interface DueSummary {
  dueToday: number;
  dueTomorrow: number;
  next7Days: number[];
  newRemaining: number;
}

export function getDueSummary(
  phrases: Phrase[],
  cards: Record<number, CardProgress>,
  dailyNewLimit: number,
  today = getTodayString(),
): DueSummary {
  const next7Days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i);
    return phrases.filter((p) => {
      const c = cards[p.id];
      return isStarted(c) && (i === 0 ? c!.dueDate <= day : c!.dueDate === day);
    }).length;
  });
  return {
    dueToday: next7Days[0],
    dueTomorrow: next7Days[1],
    next7Days,
    newRemaining: Math.max(0, dailyNewLimit - introducedTodayCount(cards, today)),
  };
}

export interface CategoryProgress {
  category: string;
  total: number;
  started: number;
  mastered: number;
  due: number;
}

export function getCategoryProgress(
  phrases: Phrase[],
  cards: Record<number, CardProgress>,
  today = getTodayString(),
): CategoryProgress[] {
  const map = new Map<string, CategoryProgress>();
  for (const p of phrases) {
    const row = map.get(p.category) ?? { category: p.category, total: 0, started: 0, mastered: 0, due: 0 };
    row.total += 1;
    const card = cards[p.id];
    if (isStarted(card)) row.started += 1;
    if (card?.stage === 'mastered') row.mastered += 1;
    if (isDue(card, today)) row.due += 1;
    map.set(p.category, row);
  }
  return [...map.values()];
}
