import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'meso_shqip_install_dismissed';

/** Update-available banner + install prompt (Android/desktop) / iOS hint. */
export const PwaPrompt: React.FC = () => {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === '1');
  const [updateSW, setUpdateSW] = useState<((reload?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const update = registerSW({
      onNeedRefresh: () => setNeedRefresh(true),
    });
    setUpdateSW(() => update);
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setDismissed(true);
  };

  if (needRefresh) {
    return (
      <div className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md animate-slide-up" role="status">
        <div className="flex items-center gap-3 rounded-2xl border border-blue-500/40 bg-slate-900 px-4 py-3 shadow-2xl">
          <RefreshCw className="w-5 h-5 text-blue-400 shrink-0" />
          <p className="text-sm text-slate-200 flex-1">Une nouvelle version est disponible.</p>
          <button
            onClick={() => updateSW?.(true)}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition"
          >
            Mettre à jour
          </button>
          <button onClick={() => setNeedRefresh(false)} aria-label="Ignorer" className="text-slate-500 hover:text-slate-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  if (isStandalone || dismissed || (!installEvent && !isIos)) return null;

  return (
    <div className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md animate-slide-up" role="status">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 shadow-2xl">
        <Download className="w-5 h-5 text-red-400 shrink-0" />
        <p className="text-sm text-slate-200 flex-1">
          {installEvent
            ? "Installez Mëso Shqip pour l'utiliser hors-ligne, comme une vraie app."
            : "Sur iPhone : Partager → « Sur l'écran d'accueil » pour installer l'app."}
        </p>
        {installEvent && (
          <button
            onClick={async () => {
              await installEvent.prompt();
              const choice = await installEvent.userChoice;
              if (choice.outcome === 'accepted') setInstallEvent(null);
              else dismiss();
            }}
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition shrink-0"
          >
            Installer
          </button>
        )}
        <button onClick={dismiss} aria-label="Fermer" className="text-slate-500 hover:text-slate-300 shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
