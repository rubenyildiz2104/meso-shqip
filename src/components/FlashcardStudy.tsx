import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Phrase, CardProgress, Dialect, Grade, CardStage, intervalLabel, newCard } from '../lib/srs';
import { buildChoices, checkAnswer, AnswerVerdict } from '../lib/learning';
import { SpeakButton } from './SpeakButton';
import {
  Bookmark, RotateCw, CheckCircle2, Sparkles, ArrowRight, Eye, RefreshCw,
  ThumbsUp, Keyboard, ListChecks, XCircle, Target,
} from 'lucide-react';
import confetti from 'canvas-confetti';

interface FlashcardStudyProps {
  queue: Phrase[];
  allPhrases: Phrase[];
  cardsState: Record<number, CardProgress>;
  primaryDialect: Dialect;
  speechRate: number;
  dailyGoal: number;
  reviewsToday: number;
  onRateCard: (phraseId: number, grade: Grade) => void;
  onBookmarkCard: (phraseId: number) => void;
  onResetSession: () => void;
}

type RecognitionMode = 'qcm' | 'flip';
type ProductionMode = 'type' | 'flip';

function loadMode<T extends string>(key: string, fallback: T): T {
  try {
    return (localStorage.getItem(key) as T) || fallback;
  } catch {
    return fallback;
  }
}

export const FlashcardStudy: React.FC<FlashcardStudyProps> = ({
  queue: initialQueue,
  allPhrases,
  cardsState,
  primaryDialect,
  speechRate,
  dailyGoal,
  reviewsToday,
  onRateCard,
  onBookmarkCard,
  onResetSession,
}) => {
  // Session queue is frozen locally: rating a card must not reshuffle the
  // session (the old code recomputed the queue after every rating and
  // silently skipped cards). Failed/preview cards are re-queued at the end.
  const [queue, setQueue] = useState<Phrase[]>(initialQueue);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showAlternative, setShowAlternative] = useState(false);
  const [recognitionMode, setRecognitionMode] = useState<RecognitionMode>(() =>
    loadMode('meso_shqip_recognition_mode', 'qcm'),
  );
  const [productionMode, setProductionMode] = useState<ProductionMode>(() =>
    loadMode('meso_shqip_production_mode', 'type'),
  );
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [verdict, setVerdict] = useState<AnswerVerdict | null>(null);
  const [sessionStats, setSessionStats] = useState({ rated: 0, correct: 0, again: 0 });
  const requeueCount = useRef<Record<number, number>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  const currentPhrase = queue[currentIndex];
  const cardProgress: CardProgress =
    (currentPhrase && cardsState[currentPhrase.id]) || newCard(currentPhrase?.id ?? 0);
  const stage: CardStage = cardProgress.stage;
  const isBookmarked = !!cardProgress.isBookmarked;
  const targetAlbanian = currentPhrase
    ? primaryDialect === 'gheg' ? currentPhrase.gheg : currentPhrase.tosk
    : '';
  const otherDialect = primaryDialect === 'gheg' ? 'tosk' : 'gheg';
  const otherAlbanian = currentPhrase
    ? otherDialect === 'gheg' ? currentPhrase.gheg : currentPhrase.tosk
    : '';

  const choices = useMemo(
    () => (currentPhrase && stage === 'recognition' ? buildChoices(currentPhrase, allPhrases, currentIndex) : []),
    [currentPhrase, stage, allPhrases, currentIndex],
  );

  const answered =
    isFlipped || selectedChoice !== null || verdict !== null;

  useEffect(() => {
    setIsFlipped(false);
    setShowAlternative(false);
    setSelectedChoice(null);
    setTyped('');
    setVerdict(null);
  }, [currentIndex, currentPhrase?.id, stage]);

  useEffect(() => {
    if (stage === 'production' && productionMode === 'type' && !verdict) {
      inputRef.current?.focus();
    }
  }, [stage, productionMode, currentIndex, verdict]);

  const handleRate = (grade: Grade) => {
    if (!currentPhrase) return;
    const wasPreview = stage === 'preview';
    onRateCard(currentPhrase.id, grade);
    if (!wasPreview) {
      setSessionStats((s) => ({
        rated: s.rated + 1,
        correct: s.correct + (grade >= 3 ? 1 : 0),
        again: s.again + (grade === 1 ? 1 : 0),
      }));
    }
    // Re-queue: preview cards come back for recognition this session;
    // failed cards come back until they pass (max 3 extra passes).
    const count = requeueCount.current[currentPhrase.id] ?? 0;
    const shouldRequeue = wasPreview || (grade === 1 && count < 3);
    let nextLength = queue.length;
    if (shouldRequeue) {
      requeueCount.current[currentPhrase.id] = count + 1;
      setQueue((q) => [...q, currentPhrase]);
      nextLength += 1;
    }
    if (currentIndex + 1 >= nextLength) {
      try {
        confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      } catch { /* ignore */ }
    }
    setCurrentIndex((prev) => prev + 1);
  };

  const checkTyped = () => {
    if (!typed.trim()) return;
    // Accept the other dialect too — it is still correct Albanian.
    const main = checkAnswer(typed, targetAlbanian);
    const alt = checkAnswer(typed, otherAlbanian);
    setVerdict(main === 'exact' || alt === 'exact' ? 'exact' : main === 'close' || alt === 'close' ? 'close' : 'wrong');
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!currentPhrase) return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space' && stage !== 'preview' && !answered) {
        e.preventDefault();
        setIsFlipped(true);
      } else if (answered || stage === 'preview') {
        if (e.key >= '1' && e.key <= '4') handleRate(Number(e.key) as Grade);
      }
      if (e.key.toLowerCase() === 'b') onBookmarkCard(currentPhrase.id);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPhrase, answered, stage, queue, currentIndex]);

  const goalPct = Math.min(100, Math.round((reviewsToday / Math.max(1, dailyGoal)) * 100));

  // Empty queue: everything is up to date.
  if (queue.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center animate-fade-in">
        <div className="w-20 h-20 mx-auto mb-6 rounded-3xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-2xl font-extrabold text-white mb-2">Tout est à jour !</h2>
        <p className="text-slate-400 text-sm mb-6">
          Aucune révision due et le quota de nouvelles phrases du jour est atteint.
          Revenez demain, ou explorez la bibliothèque pour réviser librement.
        </p>
        <button
          onClick={onResetSession}
          className="w-full py-3.5 px-4 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 transition"
        >
          <RotateCw className="w-4 h-4" /> Vérifier à nouveau
        </button>
      </div>
    );
  }

  // Session completed.
  if (!currentPhrase || currentIndex >= queue.length) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center animate-fade-in">
        <div className="w-20 h-20 mx-auto mb-6 rounded-3xl bg-gradient-to-tr from-emerald-500/20 to-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-xl">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-2xl font-extrabold text-white mb-2">Bravo ! Seancë e përfunduar !</h2>
        <p className="text-slate-400 text-sm mb-6">
          Session terminée. Les prochaines révisions sont planifiées automatiquement (SRS).
        </p>
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 mb-6 text-left space-y-2 text-xs text-slate-400">
          <div className="flex justify-between"><span>Cartes notées :</span><span className="font-bold text-white text-sm">{sessionStats.rated}</span></div>
          <div className="flex justify-between"><span>Réussies (Bien/Facile) :</span><span className="font-bold text-emerald-400 text-sm">{sessionStats.correct}</span></div>
          <div className="flex justify-between"><span>À revoir :</span><span className="font-bold text-rose-400 text-sm">{sessionStats.again}</span></div>
          <div className="flex justify-between">
            <span>Objectif du jour :</span>
            <span className="font-bold text-white text-sm">{reviewsToday} / {dailyGoal} {reviewsToday >= dailyGoal ? '✓' : ''}</span>
          </div>
        </div>
        <button
          onClick={onResetSession}
          className="w-full py-3.5 px-4 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 active:scale-[0.98] text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 transition"
        >
          <RotateCw className="w-4 h-4" /> Continuer / Réviser encore
        </button>
      </div>
    );
  }

  const ratingButtons: { grade: Grade; label: string; classes: string; sub: string }[] = [
    { grade: 1, label: 'À revoir', classes: 'bg-rose-950/40 hover:bg-rose-900/60 border-rose-800/40 text-rose-300', sub: 'text-rose-400/80' },
    { grade: 2, label: 'Difficile', classes: 'bg-amber-950/40 hover:bg-amber-900/60 border-amber-800/40 text-amber-300', sub: 'text-amber-400/80' },
    { grade: 3, label: 'Bien', classes: 'bg-blue-950/40 hover:bg-blue-900/60 border-blue-800/40 text-blue-300', sub: 'text-blue-400/80' },
    { grade: 4, label: 'Facile', classes: 'bg-emerald-950/40 hover:bg-emerald-900/60 border-emerald-800/40 text-emerald-300', sub: 'text-emerald-400/80' },
  ];

  const suggestedGrade: Grade | null =
    verdict === 'exact' ? 3 : verdict === 'close' ? 2 : verdict === 'wrong' ? 1
    : selectedChoice !== null ? (selectedChoice === currentPhrase.french ? 3 : 1)
    : null;

  return (
    <div className="max-w-lg mx-auto px-4 py-4 md:py-6">
      {/* Daily goal */}
      <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-3 px-1" aria-label={`Objectif du jour : ${reviewsToday} sur ${dailyGoal} révisions`}>
        <Target className="w-3.5 h-3.5 text-red-400" />
        <span className="font-semibold text-slate-300">Objectif du jour</span>
        <div className="flex-1 bg-slate-800/80 rounded-full h-1.5 overflow-hidden">
          <div className="bg-gradient-to-r from-red-600 to-amber-500 h-1.5 rounded-full transition-all" style={{ width: `${goalPct}%` }} />
        </div>
        <span className="font-bold text-slate-200">{reviewsToday}/{dailyGoal}</span>
      </div>

      {/* Session progress */}
      <div className="flex items-center justify-between text-xs text-slate-400 mb-3 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-slate-200 shrink-0">{currentIndex + 1} / {queue.length}</span>
          <span className="text-slate-600">•</span>
          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[11px] font-medium text-slate-300 truncate">
            {currentPhrase.category}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {stage === 'preview' && <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-semibold flex items-center gap-1"><Sparkles className="w-3 h-3" /> Découverte</span>}
          {stage === 'recognition' && <span className="px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-300 text-[11px] font-semibold flex items-center gap-1"><Eye className="w-3 h-3" /> Reconnaissance</span>}
          {stage === 'production' && <span className="px-2 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-[11px] font-semibold flex items-center gap-1"><ThumbsUp className="w-3 h-3" /> Production</span>}
          {stage === 'mastered' && <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Maîtrisé</span>}
          <button
            onClick={() => onBookmarkCard(currentPhrase.id)}
            aria-label={isBookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            aria-pressed={isBookmarked}
            className={`p-1.5 rounded-md transition ${isBookmarked ? 'text-amber-400 bg-amber-400/10' : 'text-slate-500 hover:text-slate-300'}`}
            title="Favori / phrase difficile (B)"
          >
            <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      <div className="w-full bg-slate-800/80 rounded-full h-1.5 mb-5 overflow-hidden">
        <div className="bg-gradient-to-r from-red-600 to-amber-500 h-1.5 rounded-full transition-all duration-300" style={{ width: `${(currentIndex / queue.length) * 100}%` }} />
      </div>

      {stage === 'preview' ? (
        <div className="bg-gradient-to-b from-slate-900 via-slate-900/95 to-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl">
          <div className="text-[10px] font-bold tracking-widest text-slate-500 uppercase mb-4 flex items-center justify-between">
            <span>Découverte et lecture</span>
            <span className="text-slate-400">#{currentPhrase.id}</span>
          </div>
          <div className="mb-6">
            <span className="text-xs font-semibold text-slate-400 block mb-1">Français :</span>
            <p className="text-lg md:text-xl font-medium text-slate-200 leading-snug">{currentPhrase.french}</p>
          </div>
          <div className="mb-5 p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-red-400 uppercase tracking-wider">{primaryDialect} :</span>
              <SpeakButton text={targetAlbanian} rate={speechRate} label="Écouter" />
            </div>
            <p className="text-xl md:text-2xl font-bold text-white tracking-wide leading-relaxed">{targetAlbanian}</p>
          </div>
          <div className="mb-5">
            <button onClick={() => setShowAlternative(!showAlternative)} className="text-xs font-semibold text-slate-400 hover:text-slate-300 flex items-center gap-1 transition" aria-expanded={showAlternative}>
              <span>{showAlternative ? 'Masquer' : 'Comparer avec la version'}</span>
              <span className="uppercase text-slate-300 font-bold">{otherDialect}</span>
            </button>
            {showAlternative && (
              <div className="mt-2 p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 animate-fade-in">
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-bold text-slate-400 uppercase text-[10px]">{otherDialect} :</span>
                  <SpeakButton text={otherAlbanian} rate={speechRate} />
                </div>
                <p className="text-sm font-medium">{otherAlbanian}</p>
              </div>
            )}
          </div>
          {currentPhrase.notes && (
            <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 text-amber-200/90 text-xs mb-6">
              <span className="font-bold text-amber-400 mr-1.5">Note :</span>{currentPhrase.notes}
            </div>
          )}
          <button onClick={() => handleRate(3)} className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 active:scale-[0.98] text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 transition">
            <span>J'ai bien mémorisé • Tester ma mémoire</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div>
          {/* Mode toggle */}
          <div className="flex items-center justify-end gap-1 mb-3" role="group" aria-label="Mode d'exercice">
            {stage === 'recognition' ? (
              <>
                <button
                  onClick={() => { setRecognitionMode('qcm'); localStorage.setItem('meso_shqip_recognition_mode', 'qcm'); }}
                  aria-pressed={recognitionMode === 'qcm'}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${recognitionMode === 'qcm' ? 'bg-sky-600 text-white border-sky-500' : 'bg-slate-900 text-slate-400 border-slate-800'}`}
                ><ListChecks className="w-3.5 h-3.5" /> QCM</button>
                <button
                  onClick={() => { setRecognitionMode('flip'); localStorage.setItem('meso_shqip_recognition_mode', 'flip'); }}
                  aria-pressed={recognitionMode === 'flip'}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${recognitionMode === 'flip' ? 'bg-sky-600 text-white border-sky-500' : 'bg-slate-900 text-slate-400 border-slate-800'}`}
                ><RefreshCw className="w-3.5 h-3.5" /> Carte</button>
              </>
            ) : (
              <>
                <button
                  onClick={() => { setProductionMode('type'); localStorage.setItem('meso_shqip_production_mode', 'type'); }}
                  aria-pressed={productionMode === 'type'}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${productionMode === 'type' ? 'bg-purple-600 text-white border-purple-500' : 'bg-slate-900 text-slate-400 border-slate-800'}`}
                ><Keyboard className="w-3.5 h-3.5" /> Écrire</button>
                <button
                  onClick={() => { setProductionMode('flip'); localStorage.setItem('meso_shqip_production_mode', 'flip'); }}
                  aria-pressed={productionMode === 'flip'}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${productionMode === 'flip' ? 'bg-purple-600 text-white border-purple-500' : 'bg-slate-900 text-slate-400 border-slate-800'}`}
                ><RefreshCw className="w-3.5 h-3.5" /> Carte</button>
              </>
            )}
          </div>

          <div className="min-h-[300px] bg-gradient-to-b from-slate-900 to-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-4">
              <span>{stage === 'recognition' ? 'Reconnaissance • Albanais → Français' : 'Rappel actif • Français → Albanais'}</span>
              <span className="text-slate-400">#{currentPhrase.id}</span>
            </div>

            <div className="my-auto text-center py-4">
              {stage === 'recognition' ? (
                <div>
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-widest block mb-3">Albanais ({primaryDialect})</span>
                  <p className="text-2xl md:text-3xl font-extrabold text-white tracking-wide mb-3 leading-relaxed">{targetAlbanian}</p>
                  <SpeakButton text={targetAlbanian} rate={speechRate} label="Écouter" />
                </div>
              ) : (
                <div>
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-widest block mb-3">En français :</span>
                  <p className="text-2xl md:text-3xl font-extrabold text-white mb-2 leading-relaxed">{currentPhrase.french}</p>
                  <p className="text-xs text-slate-400 mt-2">Comment le dites-vous en albanais ({primaryDialect}) ?</p>
                </div>
              )}
            </div>

            {/* QCM */}
            {stage === 'recognition' && recognitionMode === 'qcm' && (
              <div className="mt-4 grid gap-2" role="group" aria-label="Choisissez la traduction">
                {choices.map((choice) => {
                  const isCorrect = choice === currentPhrase.french;
                  const isSelected = selectedChoice === choice;
                  const stateClasses = selectedChoice === null
                    ? 'bg-slate-800/60 border-slate-700 hover:border-sky-500 hover:bg-slate-800 text-slate-200'
                    : isCorrect
                      ? 'bg-emerald-950/60 border-emerald-500 text-emerald-200'
                      : isSelected
                        ? 'bg-rose-950/60 border-rose-500 text-rose-200'
                        : 'bg-slate-900 border-slate-800 text-slate-500';
                  return (
                    <button
                      key={choice}
                      disabled={selectedChoice !== null}
                      onClick={() => setSelectedChoice(choice)}
                      className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition flex items-center justify-between gap-2 ${stateClasses}`}
                    >
                      <span>{choice}</span>
                      {selectedChoice !== null && isCorrect && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      {isSelected && !isCorrect && <XCircle className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Typing */}
            {stage !== 'recognition' && productionMode === 'type' && verdict === null && (
              <form
                className="mt-4 flex gap-2"
                onSubmit={(e) => { e.preventDefault(); checkTyped(); }}
              >
                <label htmlFor="typed-answer" className="sr-only">Votre réponse en albanais</label>
                <input
                  id="typed-answer"
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={`Écrivez en ${primaryDialect}… (accents optionnels)`}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500 transition"
                />
                <button type="submit" disabled={!typed.trim()} className="px-4 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white font-bold text-sm transition shrink-0">
                  Vérifier
                </button>
              </form>
            )}
            {stage !== 'recognition' && productionMode === 'type' && verdict === null && (
              <button onClick={() => setVerdict('wrong')} className="mt-3 text-xs text-slate-500 hover:text-slate-300 transition self-center">
                Je ne sais pas — montrer la réponse
              </button>
            )}

            {/* Revealed answer */}
            {answered && (
              <div className="mt-6 pt-5 border-t border-slate-800 animate-fade-in text-left" aria-live="polite">
                {verdict && (
                  <p className={`text-sm font-bold mb-2 flex items-center gap-1.5 ${verdict === 'exact' ? 'text-emerald-400' : verdict === 'close' ? 'text-amber-400' : 'text-rose-400'}`}>
                    {verdict === 'exact' ? <><CheckCircle2 className="w-4 h-4" /> Exact, bravo !</>
                      : verdict === 'close' ? <><CheckCircle2 className="w-4 h-4" /> Presque ! Vérifiez l'orthographe ci-dessous.</>
                      : <><XCircle className="w-4 h-4" /> Pas tout à fait. La bonne réponse :</>}
                  </p>
                )}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block mb-1">
                      {stage === 'recognition' ? 'Traduction en français :' : `Traduction en albanais (${primaryDialect}) :`}
                    </span>
                    <p className="text-xl font-bold text-white mb-1">
                      {stage === 'recognition' ? currentPhrase.french : targetAlbanian}
                    </p>
                    {stage !== 'recognition' && (
                      <p className="text-xs text-slate-400 mb-2">
                        <span className="uppercase font-bold">{otherDialect} :</span> {otherAlbanian}
                      </p>
                    )}
                  </div>
                  {stage !== 'recognition' && <SpeakButton text={targetAlbanian} rate={speechRate} label="Écouter" />}
                </div>
                {currentPhrase.notes && (
                  <p className="text-xs text-slate-400 bg-slate-800/40 p-2.5 rounded-xl border border-slate-800 mt-2">
                    <span className="font-semibold text-slate-300">Note :</span> {currentPhrase.notes}
                  </p>
                )}
              </div>
            )}

            {!answered && ((stage === 'recognition' && recognitionMode === 'flip') || (stage !== 'recognition' && productionMode === 'flip')) && (
              <button
                onClick={() => setIsFlipped(true)}
                className="mt-6 w-full py-3 rounded-xl border border-dashed border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500 text-sm font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <RefreshCw className="w-4 h-4" /> Révéler la réponse
              </button>
            )}
          </div>

          {answered && (
            <div className="mt-4 grid grid-cols-4 gap-2 animate-slide-up" role="group" aria-label="Notez votre rappel">
              {ratingButtons.map(({ grade, label, classes, sub }) => (
                <button
                  key={grade}
                  onClick={() => handleRate(grade)}
                  aria-label={`${label}, prochaine révision ${intervalLabel(cardProgress, grade)}`}
                  className={`flex flex-col items-center justify-center py-3 px-2 rounded-2xl active:scale-95 border transition ${classes} ${suggestedGrade === grade ? 'ring-2 ring-white/60' : ''}`}
                >
                  <span className="text-xs font-bold">{label}</span>
                  <span className={`text-[10px] ${sub}`}>{intervalLabel(cardProgress, grade)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-6 text-center text-[11px] text-slate-500 hidden sm:block">
        Raccourcis : <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400">Espace</kbd> révéler,{' '}
        <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400">1–4</kbd> noter,{' '}
        <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400">B</kbd> favori.
      </div>
    </div>
  );
};
