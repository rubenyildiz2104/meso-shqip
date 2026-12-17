import React, { useRef, useEffect, useState } from 'react';
import {
  AppState, Phrase, sanitizeAppState, getDueSummary, getCategoryProgress,
  isStarted, reviewsDoneToday,
} from '../lib/srs';
import { BarChart3, Download, Upload, RotateCcw, Flame, CheckCircle, Sparkles, Eye, ThumbsUp, X } from 'lucide-react';

interface StatsModalProps {
  appState: AppState;
  phrases: Phrase[];
  totalPhrasesCount: number;
  onClose: () => void;
  onUpdateSettings: (newSettings: Partial<AppState['settings']>) => void;
  onRestoreState: (state: AppState) => void;
  onResetAllProgress: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({
  appState, phrases, totalPhrasesCount, onClose, onUpdateSettings, onRestoreState, onResetAllProgress,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importMessage, setImportMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const { settings, stats, cards } = appState;
  const cardsList = Object.values(cards);
  const previewCount = cardsList.filter((c) => isStarted(c) && c.stage === 'preview').length;
  const recogCount = cardsList.filter((c) => c.stage === 'recognition').length;
  const prodCount = cardsList.filter((c) => c.stage === 'production').length;
  const masteredCount = cardsList.filter((c) => c.stage === 'mastered').length;
  const startedCount = cardsList.filter((c) => isStarted(c)).length;
  const unstartedCount = Math.max(0, totalPhrasesCount - startedCount);
  const due = getDueSummary(phrases, cards, settings.dailyNewCards);
  const categories = getCategoryProgress(phrases, cards);
  const accuracy = stats.totalReviews > 0
    ? Math.round((stats.correctReviews / stats.totalReviews) * 100)
    : null;

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meso_shqip_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const restored = sanitizeAppState(JSON.parse(event.target?.result as string));
        if (!restored) {
          setImportMessage({ ok: false, text: 'Fichier de sauvegarde invalide : aucune donnée reconnue.' });
          return;
        }
        onRestoreState(restored);
        setImportMessage({ ok: true, text: 'Sauvegarde restaurée avec succès !' });
      } catch {
        setImportMessage({ ok: false, text: 'Erreur lors de la lecture du fichier JSON.' });
      }
    };
    reader.readAsText(file);
  };

  const optionButton = (active: boolean) =>
    `py-1.5 rounded-lg text-xs font-bold border transition ${
      active ? 'bg-red-600 text-white border-red-500'
             : 'bg-slate-900 text-slate-400 border-slate-800 hover:border-slate-700'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in" role="dialog" aria-modal="true" aria-label="Statistiques et préférences">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl p-6 relative">
        <button onClick={onClose} aria-label="Fermer" className="absolute top-5 right-5 p-2 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-400 hover:text-white transition">
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-6">
          <div className="p-2 rounded-xl bg-red-600/20 text-red-500"><BarChart3 className="w-5 h-5" /></div>
          <div>
            <h2 className="text-xl font-bold text-white">Statistiques & Préférences</h2>
            <p className="text-xs text-slate-400">Suivez votre avancement et sauvegardez vos données</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-3">
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex items-center gap-3">
            <div className="p-3 rounded-xl bg-amber-500/10 text-amber-500"><Flame className="w-6 h-6 fill-amber-500" /></div>
            <div>
              <span className="text-2xl font-black text-white">{stats.streak} j</span>
              <span className="text-[11px] text-slate-400 block font-medium">Série consécutive</span>
            </div>
          </div>
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex items-center gap-3">
            <div className="p-3 rounded-xl bg-blue-500/10 text-blue-400"><CheckCircle className="w-6 h-6" /></div>
            <div>
              <span className="text-2xl font-black text-white">{stats.totalReviews}</span>
              <span className="text-[11px] text-slate-400 block font-medium">Révisions effectuées</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-6 text-center">
          <div className="bg-slate-950 p-3 rounded-2xl border border-slate-800">
            <span className="text-lg font-black text-white block">{reviewsDoneToday(stats)}/{settings.dailyGoal}</span>
            <span className="text-[10px] text-slate-400 font-medium">Objectif du jour</span>
          </div>
          <div className="bg-slate-950 p-3 rounded-2xl border border-slate-800">
            <span className="text-lg font-black text-white block">{accuracy !== null ? `${accuracy} %` : '—'}</span>
            <span className="text-[10px] text-slate-400 font-medium">Réussite globale</span>
          </div>
          <div className="bg-slate-950 p-3 rounded-2xl border border-slate-800">
            <span className="text-lg font-black text-white block">{stats.bestStreak} j</span>
            <span className="text-[10px] text-slate-400 font-medium">Meilleure série</span>
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Révisions à venir (7 jours)</h3>
          <div className="flex items-end gap-2 h-20">
            {due.next7Days.map((count, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[10px] font-bold text-slate-300">{count}</span>
                <div
                  className={`w-full rounded-t-md ${i === 0 ? 'bg-red-500' : 'bg-slate-700'}`}
                  style={{ height: `${Math.max(6, (count / Math.max(1, ...due.next7Days)) * 48)}px` }}
                />
                <span className="text-[9px] text-slate-500">{i === 0 ? 'Auj.' : `J+${i}`}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            {due.newRemaining} nouvelle{due.newRemaining > 1 ? 's' : ''} phrase{due.newRemaining > 1 ? 's' : ''} encore disponible{due.newRemaining > 1 ? 's' : ''} aujourd'hui.
          </p>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Progression par catégorie</h3>
          <div className="space-y-3">
            {categories.map((cat) => (
              <div key={cat.category}>
                <div className="flex justify-between text-[11px] mb-1 gap-2">
                  <span className="text-slate-300 font-medium">{cat.category}</span>
                  <span className="text-slate-500 shrink-0">
                    {cat.started}/{cat.total}{cat.mastered > 0 ? ` • ${cat.mastered} maîtrisées` : ''}{cat.due > 0 ? ` • ${cat.due} due${cat.due > 1 ? 's' : ''}` : ''}
                  </span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden flex">
                  <div className="bg-emerald-500 h-full" style={{ width: `${(cat.mastered / cat.total) * 100}%` }} />
                  <div className="bg-blue-500 h-full" style={{ width: `${((cat.started - cat.mastered) / cat.total) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">État des {totalPhrasesCount} phrases</h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300"><Sparkles className="w-3.5 h-3.5 text-amber-400" />Découvertes</span>
              <span className="font-bold text-amber-400">{previewCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300"><Eye className="w-3.5 h-3.5 text-sky-400" />En reconnaissance (Alb → Fr)</span>
              <span className="font-bold text-sky-400">{recogCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300"><ThumbsUp className="w-3.5 h-3.5 text-purple-400" />En production (Fr → Alb)</span>
              <span className="font-bold text-purple-400">{prodCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-300"><CheckCircle className="w-3.5 h-3.5 text-emerald-400" />Maîtrisées (intervalle 21 j+)</span>
              <span className="font-bold text-emerald-400">{masteredCount}</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
              <span className="text-slate-500">Pas encore commencées</span>
              <span className="font-bold text-slate-500">{unstartedCount}</span>
            </div>
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Paramètres d'étude</h3>
          <div className="space-y-4">
            <div>
              <span className="text-xs font-medium text-slate-300 block mb-1.5">Nouvelles phrases par jour :</span>
              <div className="grid grid-cols-4 gap-2">
                {[5, 10, 15, 20].map((num) => (
                  <button key={num} onClick={() => onUpdateSettings({ dailyNewCards: num })} aria-pressed={settings.dailyNewCards === num} className={optionButton(settings.dailyNewCards === num)}>
                    {num} phrases
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="text-xs font-medium text-slate-300 block mb-1.5">Objectif quotidien (révisions notées) :</span>
              <div className="grid grid-cols-4 gap-2">
                {[10, 20, 30, 50].map((num) => (
                  <button key={num} onClick={() => onUpdateSettings({ dailyGoal: num })} aria-pressed={settings.dailyGoal === num} className={optionButton(settings.dailyGoal === num)}>
                    {num} / jour
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="speech-rate" className="text-xs font-medium text-slate-300 block mb-1.5">
                Vitesse de la voix albanaise : {settings.speechRate.toFixed(2)}×
              </label>
              <input
                id="speech-rate" type="range" min={0.6} max={1.2} step={0.05}
                value={settings.speechRate}
                onChange={(e) => onUpdateSettings({ speechRate: Number(e.target.value) })}
                className="w-full accent-red-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">Utilise la voix albanaise (sq) de l'appareil si elle est installée.</p>
            </div>
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Sauvegarde & synchronisation téléphone</h3>
          <p className="text-[11px] text-slate-400 mb-4 leading-relaxed">
            Exportez votre progression en JSON pour la conserver ou l'importer sur votre smartphone. Les sauvegardes des anciennes versions restent compatibles.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={handleExport} className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition">
              <Download className="w-3.5 h-3.5 text-blue-400" /><span>Exporter (Backup)</span>
            </button>
            <button onClick={() => fileInputRef.current?.click()} className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition">
              <Upload className="w-3.5 h-3.5 text-emerald-400" /><span>Importer (Restore)</span>
            </button>
            <input type="file" ref={fileInputRef} onChange={handleImport} accept=".json,application/json" className="hidden" aria-label="Importer une sauvegarde JSON" />
          </div>
          {importMessage && (
            <p role="status" className={`text-xs font-semibold text-center mt-3 ${importMessage.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
              {importMessage.text}
            </p>
          )}
        </div>

        <div className="pt-2 text-center">
          <button
            onClick={() => {
              if (confirm('Voulez-vous vraiment réinitialiser toutes vos révisions et statistiques ?')) {
                onResetAllProgress();
              }
            }}
            className="inline-flex items-center gap-1 text-xs text-rose-500/80 hover:text-rose-400 transition"
          >
            <RotateCcw className="w-3 h-3" /><span>Réinitialiser toute ma progression</span>
          </button>
        </div>
      </div>
    </div>
  );
};
