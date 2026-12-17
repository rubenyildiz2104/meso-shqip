import { useState, useEffect, useMemo, useCallback } from 'react';
import phrasebookData from './data/albanian_phrasebook.json';
import {
  AppState,
  Phrase,
  Dialect,
  Grade,
  loadAppState,
  saveAppState,
  recordStudyAction,
  reviewsDoneToday,
  calculateSM2,
  getSessionQueue,
  getDueSummary,
  newCard,
  DEFAULT_STATE,
} from './lib/srs';
import { Header } from './components/Header';
import { FlashcardStudy } from './components/FlashcardStudy';
import { SentenceLibrary } from './components/SentenceLibrary';
import { StatsModal } from './components/StatsModal';
import { DialectComparisonModal } from './components/DialectComparisonModal';
import { PwaPrompt } from './components/PwaPrompt';

export function App() {
  const phrases = useMemo(() => phrasebookData.phrases as Phrase[], []);
  const [appState, setAppState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<'study' | 'library' | 'stats'>('study');
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showDialectModal, setShowDialectModal] = useState(false);
  const [studySessionOverrides, setStudySessionOverrides] = useState<Phrase[] | null>(null);
  // The session queue is a snapshot: it only regenerates on explicit reset,
  // never as a side effect of rating cards (which used to skip phrases).
  const [sessionSeed, setSessionSeed] = useState(0);

  useEffect(() => {
    saveAppState(appState);
  }, [appState]);

  const currentQueue = useMemo(() => {
    if (studySessionOverrides && studySessionOverrides.length > 0) {
      return studySessionOverrides;
    }
    return getSessionQueue(phrases, appState.cards, appState.settings.dailyNewCards);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phrases, sessionSeed, studySessionOverrides]);

  const dueSummary = useMemo(
    () => getDueSummary(phrases, appState.cards, appState.settings.dailyNewCards),
    [phrases, appState.cards, appState.settings.dailyNewCards],
  );

  const handleRateCard = useCallback((phraseId: number, grade: Grade) => {
    setAppState((prev) => {
      const existingCard = prev.cards[phraseId] ?? newCard(phraseId);
      return {
        ...prev,
        stats: recordStudyAction(prev.stats, grade, existingCard.stage === 'preview'),
        cards: { ...prev.cards, [phraseId]: calculateSM2(existingCard, grade) },
      };
    });
  }, []);

  const handleBookmarkCard = useCallback((phraseId: number) => {
    setAppState((prev) => {
      const existingCard = prev.cards[phraseId] ?? newCard(phraseId);
      return {
        ...prev,
        cards: {
          ...prev.cards,
          [phraseId]: { ...existingCard, isBookmarked: !existingCard.isBookmarked },
        },
      };
    });
  }, []);

  const handleDialectChange = (dialect: Dialect) => {
    setAppState((prev) => ({
      ...prev,
      settings: { ...prev.settings, primaryDialect: dialect },
    }));
  };

  const handleStudySinglePhrase = (phraseId: number) => {
    const target = phrases.find((p) => p.id === phraseId);
    if (target) {
      setStudySessionOverrides([target]);
      setSessionSeed((s) => s + 1);
      setActiveTab('study');
    }
  };

  const handleResetSession = () => {
    setStudySessionOverrides(null);
    setSessionSeed((s) => s + 1);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Header
        primaryDialect={appState.settings.primaryDialect}
        onDialectChange={handleDialectChange}
        activeTab={activeTab}
        onTabChange={(tab) => {
          if (tab === 'stats') setShowStatsModal(true);
          else setActiveTab(tab);
        }}
        streak={appState.stats.streak}
        dueToday={dueSummary.dueToday}
        totalPhrasesCount={phrases.length}
        onOpenDialectInfo={() => setShowDialectModal(true)}
      />

      <main className="flex-1 pb-28 sm:pb-16 overflow-y-auto">
        {/* Study stays mounted (hidden) so session progress survives tab switches. */}
        <div className={activeTab === 'study' ? '' : 'hidden'}>
          <FlashcardStudy
            key={sessionSeed}
            queue={currentQueue}
            allPhrases={phrases}
            cardsState={appState.cards}
            primaryDialect={appState.settings.primaryDialect}
            speechRate={appState.settings.speechRate}
            dailyGoal={appState.settings.dailyGoal}
            reviewsToday={reviewsDoneToday(appState.stats)}
            onRateCard={handleRateCard}
            onBookmarkCard={handleBookmarkCard}
            onResetSession={handleResetSession}
          />
        </div>

        {activeTab === 'library' && (
          <SentenceLibrary
            phrases={phrases}
            cardsState={appState.cards}
            primaryDialect={appState.settings.primaryDialect}
            speechRate={appState.settings.speechRate}
            onBookmarkCard={handleBookmarkCard}
            onStudySinglePhrase={handleStudySinglePhrase}
          />
        )}
      </main>

      {showDialectModal && (
        <DialectComparisonModal onClose={() => setShowDialectModal(false)} />
      )}

      {showStatsModal && (
        <StatsModal
          appState={appState}
          phrases={phrases}
          totalPhrasesCount={phrases.length}
          onClose={() => setShowStatsModal(false)}
          onUpdateSettings={(newSettings) =>
            setAppState((prev) => ({
              ...prev,
              settings: { ...prev.settings, ...newSettings },
            }))
          }
          onRestoreState={(restored) => {
            setAppState(restored);
            handleResetSession();
          }}
          onResetAllProgress={() => {
            const fresh = structuredClone(DEFAULT_STATE);
            setAppState(fresh);
            saveAppState(fresh);
            setShowStatsModal(false);
            handleResetSession();
          }}
        />
      )}

      <PwaPrompt />
    </div>
  );
}

export default App;
