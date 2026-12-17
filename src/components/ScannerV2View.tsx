import { useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio/engine';
import {
  FREQUENCY_GRID,
  type EarSide,
  type FrequencyEntry,
  type FrequencyHz,
  type FrequencyStatus,
} from '../types';
import { computeUsableZone, formatHz } from '../training/staircase';
import { AudiogramChart } from './AudiogramChart';
import { ChevronRightIcon, PlayIcon, ReplayIcon, WaveformIcon } from './Icons';

interface ScannerV2ViewProps {
  ear: EarSide;
  profile: FrequencyEntry[];
  includeWeak: boolean;
  onEarChange: (ear: EarSide) => void;
  onUpdateStatus: (freq: FrequencyHz, status: FrequencyStatus) => void;
  onResetProfile: () => void;
  onGoTraining: () => void;
}

const STATUS_LABELS: Record<FrequencyStatus, { text: string; color: string }> = {
  audible: { text: 'Audible', color: 'text-[#30D158] bg-[#30D158]/15 border-[#30D158]/30' },
  faible: { text: 'Faible', color: 'text-[#FF9F0A] bg-[#FF9F0A]/15 border-[#FF9F0A]/30' },
  inaudible: { text: 'Inaudible', color: 'text-[#FF453A] bg-[#FF453A]/15 border-[#FF453A]/30' },
};

export function ScannerV2View({
  ear,
  profile,
  includeWeak,
  onEarChange,
  onUpdateStatus,
  onResetProfile,
  onGoTraining,
}: ScannerV2ViewProps) {
  const statusMap = useMemo(
    () => new Map<FrequencyHz, FrequencyStatus>(profile.map((e) => [e.freq, e.status])),
    [profile]
  );

  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    const firstUntested = FREQUENCY_GRID.findIndex((f) => !statusMap.has(f));
    return firstUntested !== -1 ? firstUntested : 4;
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasPlayedCurrent, setHasPlayedCurrent] = useState(false);
  const autoPlayTimerRef = useRef<number | null>(null);

  // When switching ear, stop playback and point to first untested frequency of that ear
  useEffect(() => {
    if (autoPlayTimerRef.current !== null) {
      window.clearTimeout(autoPlayTimerRef.current);
      autoPlayTimerRef.current = null;
    }
    audioEngine.stopAll();
    setIsPlaying(false);
    setHasPlayedCurrent(false);
    const firstUntested = FREQUENCY_GRID.findIndex(
      (f) => !profile.some((entry) => entry.freq === f)
    );
    setCurrentIndex(firstUntested !== -1 ? firstUntested : 4);
  }, [ear]);

  useEffect(() => {
    return () => {
      if (autoPlayTimerRef.current !== null) {
        window.clearTimeout(autoPlayTimerRef.current);
      }
      audioEngine.stopAll();
    };
  }, []);

  const currentFreq = FREQUENCY_GRID[currentIndex];
  const currentStatus = statusMap.get(currentFreq);
  const testedCount = profile.length;
  const totalCount = FREQUENCY_GRID.length;
  const isComplete = testedCount === totalCount;

  const zone = useMemo(
    () => computeUsableZone(profile, includeWeak),
    [profile, includeWeak]
  );

  const clearAutoPlay = () => {
    if (autoPlayTimerRef.current !== null) {
      window.clearTimeout(autoPlayTimerRef.current);
      autoPlayTimerRef.current = null;
    }
  };

  // Frequency audiometry uses pure sine on the selected ear so harmonics don't mask dead zones
  const playFrequency = async (freq: FrequencyHz) => {
    clearAutoPlay();
    setIsPlaying(true);
    setHasPlayedCurrent(true);
    const ok = await audioEngine.playTone(freq, {
      durationMs: 650,
      ear,
      timbre: 'sine',
      onEnded: () => setIsPlaying(false),
    });
    if (!ok) {
      setIsPlaying(false);
    }
  };

  const handleSelectFromChart = (freq: FrequencyHz) => {
    const idx = FREQUENCY_GRID.indexOf(freq);
    if (idx === -1) return;
    setCurrentIndex(idx);
    void playFrequency(freq);
  };

  const handleAnswer = (status: FrequencyStatus) => {
    clearAutoPlay();
    void audioEngine.unlock();
    onUpdateStatus(currentFreq, status);

    const nextSequential = currentIndex + 1;
    if (nextSequential < totalCount) {
      const nextFreq = FREQUENCY_GRID[nextSequential];
      setCurrentIndex(nextSequential);
      setHasPlayedCurrent(false);
      autoPlayTimerRef.current = window.setTimeout(() => {
        void playFrequency(nextFreq);
      }, 320);
    } else {
      audioEngine.stopAll();
      setIsPlaying(false);
    }
  };

  const handleReset = () => {
    clearAutoPlay();
    audioEngine.stopAll();
    setIsPlaying(false);
    setHasPlayedCurrent(false);
    setCurrentIndex(0);
    onResetProfile();
  };

  return (
    <div className="flex flex-col flex-1 justify-between gap-3.5">
      <div className="space-y-3">
        {/* Ear profile switch (Left shared with v1, Right separate) */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#1C1C1E] border border-white/10">
          <button
            type="button"
            onClick={() => onEarChange('left')}
            className={`min-h-[34px] rounded-[9px] text-[13px] font-semibold transition-all select-none cursor-pointer ${
              ear === 'left'
                ? 'bg-[#0A84FF] text-white'
                : 'text-white/55 hover:text-white/80'
            }`}
          >
            Profil gauche (v1 &amp; v2)
          </button>
          <button
            type="button"
            onClick={() => onEarChange('right')}
            className={`min-h-[34px] rounded-[9px] text-[13px] font-semibold transition-all select-none cursor-pointer ${
              ear === 'right'
                ? 'bg-[#30D158] text-black'
                : 'text-white/55 hover:text-white/80'
            }`}
          >
            Profil droit (compar.)
          </button>
        </div>

        {/* Interactive Audiogram */}
        <AudiogramChart
          profile={profile}
          activeFreq={currentFreq}
          includeWeak={includeWeak}
          onSelectFreq={handleSelectFromChart}
          ear={ear}
        />

        {/* Current frequency focus card */}
        <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-4 flex flex-col items-center text-center">
          <div className="w-full flex items-center justify-between text-[12px] text-white/50 mb-2.5">
            <span className="tabular-nums font-medium">
              Fréquence {currentIndex + 1} / {totalCount} · Sinusoïde pure
            </span>
            {testedCount > 0 && (
              <button
                type="button"
                onClick={handleReset}
                className="text-white/50 hover:text-white/80 active:scale-95 transition-transform px-2 py-0.5 -mr-2 cursor-pointer select-none"
              >
                Réinitialiser
              </button>
            )}
          </div>

          <div className="flex items-center justify-center gap-3 my-1">
            <span
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors duration-150 ${
                isPlaying
                  ? ear === 'right'
                    ? 'bg-[#30D158] text-black'
                    : 'bg-[#0A84FF] text-white'
                  : 'bg-[#2C2C2E] text-white/60'
              }`}
            >
              <WaveformIcon className="w-5 h-5" />
            </span>
            <p className="text-[38px] leading-none font-bold tracking-tight tabular-nums text-white">
              {formatHz(currentFreq)}
            </p>
          </div>

          <div className="mt-2.5 min-h-[24px] flex items-center justify-center">
            {currentStatus ? (
              <span
                className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full border ${STATUS_LABELS[currentStatus].color}`}
              >
                Enregistré : {STATUS_LABELS[currentStatus].text}
              </span>
            ) : (
              <span className="text-[13px] text-white/50">
                {isPlaying
                  ? `Écoute en cours (oreille ${ear === 'right' ? 'droite' : 'gauche'})…`
                  : 'Touchez le bouton ci-dessous pour écouter'}
              </span>
            )}
          </div>
        </div>

        {isComplete && zone.eligibleFreqs.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clearAutoPlay();
              audioEngine.stopAll();
              onGoTraining();
            }}
            className="w-full min-h-[46px] rounded-2xl bg-[#30D158]/15 border border-[#30D158]/35 text-[#30D158] font-semibold text-[14px] flex items-center justify-center gap-1.5 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            <span>
              Profil complet ({zone.eligibleFreqs.length} fréq.) · Passer à l&apos;entraînement
            </span>
            <ChevronRightIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Bottom thumb zone */}
      <div className="space-y-2.5 pt-1">
        <button
          type="button"
          onClick={() => void playFrequency(currentFreq)}
          className="w-full min-h-[56px] rounded-2xl bg-[#0A84FF] text-white font-semibold text-[17px] flex items-center justify-center gap-2 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
        >
          {hasPlayedCurrent ? (
            <>
              <ReplayIcon className="w-5 h-5" />
              <span>Rejouer ({formatHz(currentFreq)})</span>
            </>
          ) : (
            <>
              <PlayIcon className="w-5 h-5" />
              <span>Jouer ({formatHz(currentFreq)})</span>
            </>
          )}
        </button>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => handleAnswer('inaudible')}
            className="min-h-[58px] rounded-2xl bg-[#2C2C2E] border border-white/10 text-[#FF453A] font-semibold text-[14px] px-2 flex items-center justify-center select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            Pas entendu
          </button>

          <button
            type="button"
            onClick={() => handleAnswer('faible')}
            className="min-h-[58px] rounded-2xl bg-[#2C2C2E] border border-[#FF9F0A]/25 text-[#FF9F0A] font-semibold text-[14px] px-2 flex items-center justify-center select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            Faible
          </button>

          <button
            type="button"
            onClick={() => handleAnswer('audible')}
            className="min-h-[58px] rounded-2xl bg-[#30D158] text-black font-semibold text-[15px] px-2 flex items-center justify-center select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            Entendu
          </button>
        </div>
      </div>
    </div>
  );
}
