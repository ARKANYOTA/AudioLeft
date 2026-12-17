import type { AppVersion } from '../types';
import { CheckIcon, CloseIcon } from './Icons';

interface VersionSheetProps {
  open: boolean;
  currentVersion: AppVersion;
  onSelectVersion: (version: AppVersion) => void;
  onClose: () => void;
}

export function VersionSheet({
  open,
  currentVersion,
  onSelectVersion,
  onClose,
}: VersionSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Choisir une version d'AudioLeft"
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-[#1C1C1E] border-t border-white/15 px-5 pt-3 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-4" />

        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-[18px] font-semibold text-white">Versions AudioLeft</h2>
            <p className="text-[12px] text-white/50">
              Profil fréquentiel partagé entre v1 et v2
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#2C2C2E] flex items-center justify-center text-white/70 active:scale-95 cursor-pointer"
            aria-label="Fermer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 pb-2">
          {/* v2 Active */}
          <button
            type="button"
            onClick={() => {
              onSelectVersion('v2');
              onClose();
            }}
            className={`w-full text-left rounded-2xl border p-4 transition-all active:scale-[0.98] cursor-pointer ${
              currentVersion === 'v2'
                ? 'bg-[#0A84FF]/15 border-[#0A84FF]/55'
                : 'bg-[#2C2C2E]/70 border-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[16px] font-semibold text-white">v2</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#0A84FF]/25 text-[#0A84FF]">
                  Actuelle
                </span>
                <span className="text-[11px] text-white/40 font-mono">/v2</span>
              </div>
              {currentVersion === 'v2' && (
                <span className="w-6 h-6 rounded-full bg-[#0A84FF] text-white flex items-center justify-center">
                  <CheckIcon className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
            <p className="text-[13px] text-white/65 mt-1 leading-snug">
              Mode Pareil / Différent, choix du timbre (Pur, Triangle, Piano) et comparaison
              Gauche / Droite.
            </p>
          </button>

          {/* v1 Archive */}
          <button
            type="button"
            onClick={() => {
              onSelectVersion('v1');
              onClose();
            }}
            className={`w-full text-left rounded-2xl border p-4 transition-all active:scale-[0.98] cursor-pointer ${
              currentVersion === 'v1'
                ? 'bg-[#0A84FF]/15 border-[#0A84FF]/55'
                : 'bg-[#2C2C2E]/70 border-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[16px] font-semibold text-white">v1</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                  Archive
                </span>
                <span className="text-[11px] text-white/40 font-mono">/v1</span>
              </div>
              {currentVersion === 'v1' && (
                <span className="w-6 h-6 rounded-full bg-[#0A84FF] text-white flex items-center justify-center">
                  <CheckIcon className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
            <p className="text-[13px] text-white/65 mt-1 leading-snug">
              Exercice original intact : sinusoïde pure, oreille gauche uniquement, Aigu / Grave
              1-up/2-down.
            </p>
          </button>

          {/* v3 Roadmap */}
          <div
            aria-disabled="true"
            className="w-full rounded-2xl border border-white/[0.06] bg-[#2C2C2E]/35 p-4 opacity-55 select-none"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-semibold text-white/80">v3</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#FF9F0A]/15 text-[#FF9F0A]">
                  Bientôt
                </span>
              </div>
              <span className="text-[11px] text-white/35 font-mono">/v3</span>
            </div>
            <p className="text-[13px] text-white/55 mt-1 leading-snug">
              Contour mélodique (3 notes : Monte-Monte, Monte-Descend…) + Durée / Rythme.
            </p>
          </div>

          {/* v4 Roadmap */}
          <div
            aria-disabled="true"
            className="w-full rounded-2xl border border-white/[0.06] bg-[#2C2C2E]/35 p-4 opacity-55 select-none"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-semibold text-white/80">v4</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#FF9F0A]/15 text-[#FF9F0A]">
                  Bientôt
                </span>
              </div>
              <span className="text-[11px] text-white/35 font-mono">/v4</span>
            </div>
            <p className="text-[13px] text-white/55 mt-1 leading-snug">
              Discrimination de timbres et paires minimales (syllabes simples).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
