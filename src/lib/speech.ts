// Albanian text-to-speech via the Web Speech API. Uses an sq-* voice when
// the device has one; otherwise still speaks with lang=sq-AL so the engine
// picks its closest voice. Gracefully no-ops when unsupported.

let voicesCache: SpeechSynthesisVoice[] = [];

function refreshVoices() {
  if ('speechSynthesis' in window) voicesCache = window.speechSynthesis.getVoices();
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.onvoiceschanged = refreshVoices;
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function hasAlbanianVoice(): boolean {
  refreshVoices();
  return voicesCache.some((v) => v.lang.toLowerCase().startsWith('sq'));
}

/** Speak a phrase. Blanks and "/" alternatives are cleaned before speaking. */
export function speakAlbanian(text: string, rate = 0.9): boolean {
  if (!speechSupported()) return false;
  const clean = text.split('/')[0].replace(/_+/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return false;
  refreshVoices();
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = 'sq-AL';
  utterance.rate = rate;
  const voice = voicesCache.find((v) => v.lang.toLowerCase().startsWith('sq'));
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}
