import React, { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { speakAlbanian, speechSupported } from '../lib/speech';

interface SpeakButtonProps {
  text: string;
  rate?: number;
  label?: string;
  className?: string;
}

export const SpeakButton: React.FC<SpeakButtonProps> = ({ text, rate = 0.9, label, className = '' }) => {
  const [speaking, setSpeaking] = useState(false);
  if (!speechSupported()) return null;
  return (
    <button
      type="button"
      aria-label={label ?? `Écouter : ${text}`}
      title="Écouter la prononciation"
      onClick={(e) => {
        e.stopPropagation();
        if (speakAlbanian(text, rate)) {
          setSpeaking(true);
          window.setTimeout(() => setSpeaking(false), 1200);
        }
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold transition ${
        speaking
          ? 'bg-red-600 text-white'
          : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700'
      } ${className}`}
    >
      <Volume2 className="w-3.5 h-3.5" />
      {label && <span>{label}</span>}
    </button>
  );
};
