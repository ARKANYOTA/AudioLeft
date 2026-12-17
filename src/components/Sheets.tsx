import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/engine';
import type { EarSide, SessionRecord, TimbreType, V2SessionRecord } from '../types';
import { formatPercent, formatSemitones } from '../training/staircase';
import { CloseIcon } from './Icons';

interface VolumeSheetProps {
  open: boolean;
  gain: number;
  ear?: EarSide;
  timbre?: TimbreType;
  onGainChange: (gain: number) => void;
  onClose: () => void;
}

export function VolumeSheet({
  open,
  gain,
  ear = 'left',
  timbre = 'sine',
  onGainChange,
  onClose,
}: VolumeSheetProps) {
  if (!open) return null;

  const earLabel = ear === 'right' ? 'droite' : 'gauche';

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
          <h2 className="text-[17px] font-semibold text-white">
            Volume interne ({earLabel})
          </h2>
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
          onClick={() => void audioEngine.playTone(500, { durationMs: 450, ear, timbre })}
          className="w-full min-h-[48px] rounded-xl bg-[#2C2C2E] border border-white/10 text-white font-medium text-[15px] active:scale-[0.97] transition-transform cursor-pointer mb-2"
        >
          Tester 500 Hz ({earLabel})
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
      ? sessions.reduce(
          (min, s) => (s.bestSemitones < min ? s.bestSemitones : min),
          sessions[0].bestSemitones
        )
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
            <h2 className="text-[18px] font-semibold text-white">Historique (v1)</h2>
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

interface V2HistorySheetProps {
  open: boolean;
  initialEar: EarSide;
  sessions: V2SessionRecord[];
  onClose: () => void;
}

const TIMBRE_BADGE: Record<TimbreType, string> = {
  sine: 'Pur',
  triangle: 'Triangle',
  piano: 'Piano',
};

export function V2HistorySheet({
  open,
  initialEar,
  sessions,
  onClose,
}: V2HistorySheetProps) {
  const [filterEar, setFilterEar] = useState<EarSide>(initialEar);

  useEffect(() => {
    if (open) {
      setFilterEar(initialEar);
    }
  }, [open, initialEar]);

  if (!open) return null;

  const leftSessions = sessions.filter((s) => s.ear === 'left');
  const rightSessions = sessions.filter((s) => s.ear === 'right');
  const visibleSessions = filterEar === 'right' ? rightSessions : leftSessions;

  const bestFor = (list: V2SessionRecord[]) =>
    list.length > 0
      ? list.reduce((min, s) => (s.bestSemitones < min ? s.bestSemitones : min), list[0].bestSemitones)
      : null;

  const bestLeft = bestFor(leftSessions);
  const bestRight = bestFor(rightSessions);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Historique des sessions v2"
    >
      <div
        className="w-full max-w-md max-h-[84dvh] flex flex-col rounded-t-3xl bg-[#1C1C1E] border-t border-white/15 px-5 pt-3 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-4 shrink-0" />

        <div className="flex items-center justify-between mb-3 shrink-0">
          <h2 className="text-[18px] font-semibold text-white">Historique v2</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#2C2C2E] flex items-center justify-center text-white/70 active:scale-95 cursor-pointer"
            aria-label="Fermer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Left vs Right comparison summary */}
        <div className="grid grid-cols-2 gap-2.5 mb-3 shrink-0 tabular-nums">
          <div className="rounded-xl bg-[#2C2C2E]/70 border border-white/[0.08] px-3.5 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-white/45">
              Record gauche
            </p>
            <p className="text-[17px] font-semibold text-[#0A84FF] mt-0.5">
              {bestLeft !== null ? `${formatSemitones(bestLeft)} st` : '—'}
            </p>
          </div>
          <div className="rounded-xl bg-[#2C2C2E]/70 border border-white/[0.08] px-3.5 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-white/45">
              Record droite
            </p>
            <p className="text-[17px] font-semibold text-[#30D158] mt-0.5">
              {bestRight !== null ? `${formatSemitones(bestRight)} st` : '—'}
            </p>
          </div>
        </div>

        {/* Segmented ear filter */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-black/50 border border-white/10 mb-3 shrink-0">
          <button
            type="button"
            onClick={() => setFilterEar('left')}
            className={`min-h-[34px] rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer select-none ${
              filterEar === 'left' ? 'bg-[#2C2C2E] text-white' : 'text-white/50'
            }`}
          >
            Gauche ({leftSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterEar('right')}
            className={`min-h-[34px] rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer select-none ${
              filterEar === 'right' ? 'bg-[#2C2C2E] text-white' : 'text-white/50'
            }`}
          >
            Droite ({rightSessions.length})
          </button>
        </div>

        <div className="overflow-y-auto space-y-2 pb-2">
          {visibleSessions.length === 0 ? (
            <div className="rounded-2xl bg-[#2C2C2E]/60 p-6 text-center text-[14px] text-white/50">
              Aucune session enregistrée pour l&apos;oreille{' '}
              {filterEar === 'right' ? 'droite' : 'gauche'}.
            </div>
          ) : (
            visibleSessions.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl bg-[#2C2C2E]/70 border border-white/[0.07] px-4 py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[15px] font-semibold text-white tabular-nums">
                      {formatSemitones(s.bestSemitones)} st
                    </span>
                    <span className="text-[12px] text-white/50 tabular-nums">
                      ({formatPercent(s.bestPercent)})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-white/10 text-white/75">
                      {s.exerciseMode === 'same-different' ? 'Pareil / Diff.' : 'Grave / Aigu'}
                    </span>
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[#0A84FF]/15 text-[#0A84FF]">
                      {TIMBRE_BADGE[s.timbre]}
                    </span>
                    <span className="text-[11px] text-white/45">
                      {formatSessionDate(s.date)}
                    </span>
                  </div>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <p className="text-[15px] font-semibold text-[#30D158]">{s.accuracyPct} %</p>
                  <p className="text-[12px] text-white/50">
                    {s.correct}/{s.trials}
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
