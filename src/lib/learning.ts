import type { Phrase } from './srs';

/** Lowercase, strip diacritics/punctuation/blanks so typing is forgiving. */
export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ë/g, 'e')
    .replace(/ç/g, 'c')
    .replace(/_+/g, ' ')
    .replace(/[.,!?;:'"«»()\-–—/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

export type AnswerVerdict = 'exact' | 'close' | 'wrong';

/**
 * Check a typed answer against the expected phrase. Alternatives separated
 * by "/" in the phrasebook are each accepted; a near miss (small edit
 * distance) is reported as "close" instead of a flat failure.
 */
export function checkAnswer(input: string, expected: string): AnswerVerdict {
  const typed = normalizeAnswer(input);
  if (!typed) return 'wrong';
  const variants = expected.split('/').map(normalizeAnswer).filter(Boolean);
  if (variants.includes(typed)) return 'exact';
  const best = Math.min(...variants.map((v) => levenshtein(typed, v) / Math.max(typed.length, v.length, 1)));
  return best <= 0.18 ? 'close' : 'wrong';
}

/** Diacritic-insensitive substring search across all phrase fields. */
export function phraseMatches(phrase: Phrase, rawTerm: string): boolean {
  const term = normalizeAnswer(rawTerm);
  if (!term) return true;
  if (String(phrase.id) === rawTerm.trim()) return true;
  return [phrase.french, phrase.gheg, phrase.tosk, phrase.category, phrase.notes ?? '']
    .some((field) => normalizeAnswer(field).includes(term));
}

// Deterministic pseudo-random so choices don't reshuffle on re-render.
function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed * 2654435761 % 4294967296;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 4 French options for recognition QCM, distractors from the same category first. */
export function buildChoices(phrase: Phrase, all: Phrase[], seed: number): string[] {
  const sameCategory = all.filter((p) => p.id !== phrase.id && p.category === phrase.category);
  const others = all.filter((p) => p.id !== phrase.id && p.category !== phrase.category);
  const distractors = [
    ...seededShuffle(sameCategory, seed + phrase.id),
    ...seededShuffle(others, seed + phrase.id * 7),
  ].slice(0, 3);
  return seededShuffle([phrase.french, ...distractors.map((p) => p.french)], seed + phrase.id * 13);
}
