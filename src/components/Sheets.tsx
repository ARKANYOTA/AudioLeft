import { audioEngine } from '../audio/engine';
import type { SessionRecord } from '../types';
import { formatPercent, formatSemitones } from '../training/staircase';
import { CloseIcon } from './Icons';

interface VolumeSheetProps {
  open: boolean;
  gain: number;
  onGainChange: (gain: number) => void;
  onClose: () => void;
}

export function VolumeSheet({ open, gain, onGainChange, onClose }: VolumeSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Réglage rapide du volume"
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-[#1C1C1E] border-t border-white/15 px-5 pt-3 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-4" />

        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[17px] font-semibold text-white">Volume interne (gauche)</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#2C2C2E] flex items-center justify-center text-white/70 active:scale-95 cursor-pointer"
            aria-label="Fermer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-4">
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-[14px] text-white/60">Gain logiciel</span>
            <span className="text-[17px] font-semibold text-[#0A84FF] tabular-nums">
              {Math.round(gain * 100)} %
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.01}
            value={gain}
            onChange={(e) => {
              const next = parseFloat(e.target.value);
              onGainChange(next);
              audioEngine.setGain(next);
            }}
            className="ios-slider"
            aria-label="Volume interne"
          />
          <p className="text-[12px] text-white/50 mt-1">
            Ajustez également les boutons de volume de l&apos;iPhone si besoin.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void audioEngine.playTone(500, { durationMs: 450 })}
          className="w-full min-h-[48px] rounded-xl bg-[#2C2C2E] border border-white/10 text-white font-medium text-[15px] active:scale-[0.97] transition-transform cursor-pointer mb-2"
        >
          Tester 500 Hz (gauche)
        </button>
      </div>
    </div>
  );
}

interface HistorySheetProps {
  open: boolean;
  sessions: SessionRecord[];
  onClose: () => void;
}

function formatSessionDate(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}

export function HistorySheet({ open, sessions, onClose }: HistorySheetProps) {
  if (!open) return null;

  const bestEver =
    sessions.length > 0
      ? sessions.reduce((min, s) => (s.bestSemitones < min ? s.bestSemitones : min), sessions[0].bestSemitones)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Historique des sessions"
    >
      <div
        className="w-full max-w-md max-h-[82dvh] flex flex-col rounded-t-3xl bg-[#1C1C1E] border-t border-white/15 px-5 pt-3 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-4 shrink-0" />

        <div className="flex items-center justify-between mb-4 shrink-0">
          <div>
            <h2 className="text-[18px] font-semibold text-white">Historique</h2>
            {bestEver !== null && (
              <p className="text-[13px] text-[#30D158] tabular-nums">
                Record : {formatSemitones(bestEver)} demi-ton{bestEver > 1 ? 's' : ''}
              </p>
            )}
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

        <div className="overflow-y-auto space-y-2 pb-2">
          {sessions.length === 0 ? (
            <div className="rounded-2xl bg-[#2C2C2E]/60 p-6 text-center text-[14px] text-white/50">
              Aucune session enregistrée pour le moment.
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl bg-[#2C2C2E]/70 border border-white/[0.07] px-4 py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-[15px] font-semibold text-white tabular-nums">
                    {formatSemitones(s.bestSemitones)} st{' '}
                    <span className="text-white/50 font-normal text-[13px]">
                      ({formatPercent(s.bestPercent)})
                    </span>
                  </p>
                  <p className="text-[12px] text-white/50 mt-0.5">{formatSessionDate(s.date)}</p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-[15px] font-semibold text-[#30D158]">{s.accuracyPct} %</p>
                  <p className="text-[12px] text-white/50">
                    {s.correct}/{s.trials} essais
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
