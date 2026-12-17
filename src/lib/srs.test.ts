import { describe, it, expect } from 'vitest';
import {
  calculateSM2, getSessionQueue, recordStudyAction, sanitizeAppState,
  newCard, DEFAULT_STATE, Phrase,
} from './srs';
import { checkAnswer, normalizeAnswer, buildChoices, phraseMatches } from './learning';

const phrases: Phrase[] = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1,
  french: `Phrase ${i + 1}`,
  gheg: `Fraza ${i + 1}`,
  tosk: `Fjali ${i + 1}`,
  category: i < 10 ? 'A' : 'B',
}));

describe('calculateSM2', () => {
  it('preview promotes to recognition due today and stamps introduction', () => {
    const card = calculateSM2(newCard(1), 3, '2026-12-17');
    expect(card.stage).toBe('recognition');
    expect(card.dueDate).toBe('2026-12-17');
    expect(card.introducedDate).toBe('2026-12-17');
  });

  it('recognition success promotes to production tomorrow', () => {
    const card = calculateSM2({ ...newCard(1), stage: 'recognition', lastReviewed: 'x' }, 3, '2026-12-17');
    expect(card.stage).toBe('production');
    expect(card.dueDate).toBe('2026-12-18');
  });

  it('failure keeps the card due today and counts a lapse', () => {
    const card = calculateSM2(
      { ...newCard(1), stage: 'production', reps: 3, interval: 10, lastReviewed: 'x' },
      1,
      '2026-12-17',
    );
    expect(card.dueDate).toBe('2026-12-17');
    expect(card.lapses).toBe(1);
    expect(card.stage).toBe('production');
  });
});

describe('getSessionQueue', () => {
  it('bookmarking an unstarted phrase does not make it due or started', () => {
    const cards = { 1: { ...newCard(1), isBookmarked: true } };
    const queue = getSessionQueue(phrases, cards, 5, '2026-12-17');
    expect(queue).toHaveLength(5);
    expect(queue[0].id).toBe(1); // favourite new phrase first, not as a review
  });

  it('daily new limit accounts for phrases already introduced today', () => {
    const cards = Object.fromEntries(
      [1, 2, 3].map((id) => [id, {
        ...newCard(id), stage: 'recognition' as const, lastReviewed: '2026-12-17T10:00:00Z',
        introducedDate: '2026-12-17', dueDate: '2026-12-18',
      }]),
    );
    const queue = getSessionQueue(phrases, cards, 5, '2026-12-17');
    expect(queue).toHaveLength(2); // 5 - 3 already introduced
  });

  it('due reviews come first, most overdue first', () => {
    const cards = {
      2: { ...newCard(2), stage: 'production' as const, lastReviewed: 'x', dueDate: '2026-12-17' },
      3: { ...newCard(3), stage: 'production' as const, lastReviewed: 'x', dueDate: '2026-12-10' },
    };
    const queue = getSessionQueue(phrases, cards, 0, '2026-12-17');
    expect(queue.map((p) => p.id)).toEqual([3, 2]);
  });
});

describe('recordStudyAction', () => {
  it('counts every review, not just the first of the day', () => {
    let stats = structuredClone(DEFAULT_STATE.stats);
    stats = recordStudyAction(stats, 3, false, '2026-12-17');
    stats = recordStudyAction(stats, 1, false, '2026-12-17');
    stats = recordStudyAction(stats, 4, false, '2026-12-17');
    expect(stats.totalReviews).toBe(3);
    expect(stats.correctReviews).toBe(2);
    expect(stats.reviewsToday).toBe(3);
    expect(stats.streak).toBe(1);
  });

  it('streak increments on consecutive days and resets after a gap', () => {
    let stats = structuredClone(DEFAULT_STATE.stats);
    stats = recordStudyAction(stats, 3, true, '2026-12-16');
    stats = recordStudyAction(stats, 3, true, '2026-12-17');
    expect(stats.streak).toBe(2);
    expect(stats.bestStreak).toBe(2);
    stats = recordStudyAction(stats, 3, true, '2026-12-20');
    expect(stats.streak).toBe(1);
    expect(stats.bestStreak).toBe(2);
  });
});

describe('sanitizeAppState', () => {
  it('migrates a v1 save and clamps invalid values', () => {
    const state = sanitizeAppState({
      settings: { primaryDialect: 'tosk', dailyNewCards: 999 },
      stats: { streak: 4, lastStudyDate: '2026-12-16', totalReviews: 42 },
      cards: { 1: { stage: 'production', reps: 2, interval: 3, easeFactor: 99, dueDate: 'bad', lastReviewed: 'x' } },
    });
    expect(state?.settings.primaryDialect).toBe('tosk');
    expect(state?.settings.dailyNewCards).toBe(50);
    expect(state?.settings.dailyGoal).toBe(20);
    expect(state?.cards[1].easeFactor).toBe(3);
    expect(state?.cards[1].dueDate).toBe('');
  });

  it('drops progress for phrases removed in the v1.2 cleanup, keeps the rest', () => {
    const state = sanitizeAppState({ cards: { 13: { stage: 'mastered' }, 2: { stage: 'production' }, 150: { stage: 'recognition' } } });
    expect(Object.keys(state!.cards).sort()).toEqual(['150', '2']);
  });
  it('rejects garbage', () => {
    expect(sanitizeAppState(null)).toBeNull();
    expect(sanitizeAppState({ hello: 'world' })).toBeNull();
  });
});

describe('answer checking', () => {
  it('is diacritic and punctuation tolerant', () => {
    expect(normalizeAnswer('Mirë se vjen!')).toBe('mire se vjen');
    expect(checkAnswer('mire se vjen', 'Mirë se vjen!')).toBe('exact');
    expect(checkAnswer('Qysh je', 'Përshëndetje! Qysh je?')).toBe('wrong');
  });

  it('accepts slash alternatives and flags near misses', () => {
    expect(checkAnswer('sa gjuhe flet', 'Sa gjuhë flet? / Sa gjuhë i fol?')).toBe('exact');
    expect(checkAnswer('mire se vjenn', 'Mirë se vjen!')).toBe('close');
  });

  it('search is diacritic-insensitive', () => {
    expect(phraseMatches({ id: 1, french: 'Bienvenue', gheg: 'Mirë se vjen', tosk: 'Mirë se vini', category: 'A' }, 'mire')).toBe(true);
  });

  it('QCM choices contain the answer once plus 3 distractors', () => {
    const choices = buildChoices(phrases[0], phrases, 0);
    expect(choices).toHaveLength(4);
    expect(new Set(choices).size).toBe(4);
    expect(choices).toContain('Phrase 1');
  });
});
