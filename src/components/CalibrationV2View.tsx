import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/engine';
import type { EarSide, TimbreType } from '../types';
import { ChevronRightIcon, StopIcon, VolumeIcon } from './Icons';

interface CalibrationV2ViewProps {
  gain: number;
  ear: EarSide;
  timbre: TimbreType;
  onGainChange: (gain: number) => void;
  onEarChange: (ear: EarSide) => void;
  onTimbreChange: (timbre: TimbreType) => void;
  hasUsableProfile: boolean;
  onGoScanner: () => void;
  onGoTraining: () => void;
}

const TIMBRE_OPTIONS: Array<{
  id: TimbreType;
  label: string;
  sublabel: string;
}> = [
  { id: 'sine', label: 'Pur', sublabel: 'Sinusoïde' },
  { id: 'triangle', label: 'Riche', sublabel: 'Triangle' },
  { id: 'piano', label: 'Piano', sublabel: 'Harmoniques' },
];

export function CalibrationV2View({
  gain,
  ear,
  timbre,
  onGainChange,
  onEarChange,
  onTimbreChange,
  hasUsableProfile,
  onGoScanner,
  onGoTraining,
}: CalibrationV2ViewProps) {
  const [isTesting, setIsTesting] = useState(false);
  const [isPulsing, setIsPulsing] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      audioEngine.stopAll();
    };
  }, []);

  const handleToggleTest = async () => {
    setAudioError(null);
    if (isTesting) {
      audioEngine.stopAll();
      setIsTesting(false);
      setIsPulsing(false);
      return;
    }

    const started = await audioEngine.startCalibrationLoop(
      (pulsing) => setIsPulsing(pulsing),
      { ear, timbre }
    );

    if (started) {
      setIsTesting(true);
    } else {
      setAudioError("Impossible d'activer l'audio sur ce navigateur.");
    }
  };

  const handleSelectEar = (nextEar: EarSide) => {
    onEarChange(nextEar);
    audioEngine.setEar(nextEar);
  };

  const handleSelectTimbre = (nextTimbre: TimbreType) => {
    onTimbreChange(nextTimbre);
    audioEngine.setTimbre(nextTimbre);
  };

  const handleSliderChange = (value: number) => {
    onGainChange(value);
    audioEngine.setGain(value);
  };

  const gainPercent = Math.round(gain * 100);
  const isRight = ear === 'right';

  return (
    <div className="flex flex-col flex-1 justify-between gap-3.5">
      <div className="space-y-3">
        {/* Contextual iOS & hearing aid reminder */}
        <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 px-4 py-2.5 flex items-start gap-2.5">
          <span
            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
              isRight ? 'bg-[#0A84FF]' : 'bg-[#FF9F0A]'
            }`}
            aria-hidden="true"
          />
          <p className="text-[13px] leading-snug text-white/70">
            {isRight
              ? "Mode comparaison oreille droite · Désactivez le mode silencieux si aucun son ne sort."
              : "Retirez l'appareil droit · Désactivez le mode silencieux si aucun son ne sort."}
          </p>
        </div>

        {/* Stereo channel selector (Left pan=-1 / Right pan=+1) */}
        <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium uppercase tracking-wider text-white/50">
              Oreille &amp; sortie stéréo
            </span>
            <span className="text-[12px] font-medium text-[#0A84FF] tabular-nums">
              {isRight ? 'pan = +1' : 'pan = −1'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleSelectEar('left')}
              className={`rounded-xl border px-3.5 py-3 flex items-center justify-between text-left transition-all duration-150 select-none active:scale-[0.98] cursor-pointer ${
                !isRight
                  ? isTesting
                    ? 'bg-[#0A84FF]/20 border-[#0A84FF]/60'
                    : 'bg-[#0A84FF]/12 border-[#0A84FF]/45'
                  : 'bg-black/40 border-white/[0.06] opacity-60'
              }`}
            >
              <div>
                <p className="text-[15px] font-semibold text-white">Gauche</p>
                <p className="text-[11px] font-medium text-[#0A84FF]">
                  {!isRight ? 'Actif (100 %)' : 'Muet'}
                </p>
              </div>
              <div className="relative flex items-center justify-center w-8 h-8">
                {!isRight && isTesting && isPulsing && (
                  <span className="absolute inset-0 rounded-full bg-[#0A84FF]/40 animate-pulse-ring" />
                )}
                <span
                  className={`relative flex items-center justify-center w-7 h-7 rounded-full ${
                    !isRight
                      ? 'bg-[#0A84FF] text-white'
                      : 'bg-white/10 text-white/40'
                  }`}
                >
                  <VolumeIcon className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectEar('right')}
              className={`rounded-xl border px-3.5 py-3 flex items-center justify-between text-left transition-all duration-150 select-none active:scale-[0.98] cursor-pointer ${
                isRight
                  ? isTesting
                    ? 'bg-[#30D158]/20 border-[#30D158]/60'
                    : 'bg-[#30D158]/12 border-[#30D158]/45'
                  : 'bg-black/40 border-white/[0.06] opacity-60'
              }`}
            >
              <div>
                <p className="text-[15px] font-semibold text-white">Droite</p>
                <p
                  className={`text-[11px] font-medium ${
                    isRight ? 'text-[#30D158]' : 'text-white/40'
                  }`}
                >
                  {isRight ? 'Comparaison' : 'Muet'}
                </p>
              </div>
              <div className="relative flex items-center justify-center w-8 h-8">
                {isRight && isTesting && isPulsing && (
                  <span className="absolute inset-0 rounded-full bg-[#30D158]/40 animate-pulse-ring" />
                )}
                <span
                  className={`relative flex items-center justify-center w-7 h-7 rounded-full ${
                    isRight
                      ? 'bg-[#30D158] text-black'
                      : 'bg-white/10 text-white/40'
                  }`}
                >
                  <VolumeIcon className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          </div>

          {/* Timbre selector */}
          <div className="pt-3 border-t border-white/10">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[13px] font-medium text-white">Timbre sonore</span>
              <span className="text-[11px] text-white/45">Aide à percevoir la hauteur</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {TIMBRE_OPTIONS.map((opt) => {
                const selected = timbre === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectTimbre(opt.id)}
                    className={`min-h-[54px] rounded-xl border px-2 py-2 flex flex-col items-center justify-center text-center select-none active:scale-[0.97] transition-all duration-150 cursor-pointer ${
                      selected
                        ? 'bg-[#0A84FF]/18 border-[#0A84FF] text-white'
                        : 'bg-[#2C2C2E]/70 border-white/10 text-white/75'
                    }`}
                  >
                    <span className="text-[14px] font-semibold leading-tight">
                      {opt.label}
                    </span>
                    <span className="text-[11px] text-white/50 leading-tight mt-0.5">
                      {opt.sublabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Software gain slider */}
          <div className="pt-3 border-t border-white/10">
            <div className="flex items-baseline justify-between mb-1">
              <label htmlFor="v2-calibration-gain" className="text-[14px] font-medium text-white">
                Volume interne
              </label>
              <span className="text-[15px] font-semibold text-[#0A84FF] tabular-nums">
                {gainPercent} %
              </span>
            </div>

            <input
              id="v2-calibration-gain"
              type="range"
              min={0.05}
              max={1}
              step={0.01}
              value={gain}
              onChange={(e) => handleSliderChange(parseFloat(e.target.value))}
              className="ios-slider"
              aria-label="Volume interne logiciel"
            />

            <div className="flex justify-between text-[11px] text-white/40 tabular-nums -mt-1 mb-1.5">
              <span>5 %</span>
              <span>50 % (sécurité)</span>
              <span>100 %</span>
            </div>

            <p className="text-[12px] leading-snug text-white/55">
              Ajustez le volume physique de l&apos;iPhone pour un niveau{' '}
              <span className="text-white/85 font-medium">perceptible mais confortable</span>.
            </p>
          </div>
        </div>

        {audioError && (
          <div className="rounded-xl bg-[#FF453A]/15 border border-[#FF453A]/40 px-4 py-3 text-[13px] text-[#FF453A]">
            {audioError}
          </div>
        )}
      </div>

      {/* Bottom thumb zone */}
      <div className="space-y-2.5 pt-1">
        <button
          type="button"
          onClick={handleToggleTest}
          className={`w-full min-h-[60px] rounded-2xl font-semibold text-[17px] flex items-center justify-center gap-2.5 select-none active:scale-[0.97] transition-all duration-150 ios-ease cursor-pointer ${
            isTesting ? 'bg-[#FF453A] text-white' : 'bg-[#0A84FF] text-white'
          }`}
        >
          {isTesting ? (
            <>
              <StopIcon className="w-5 h-5" />
              <span>Arrêter le test</span>
            </>
          ) : (
            <>
              <VolumeIcon className="w-5 h-5" />
              <span>Tester le son ({isRight ? 'droite' : 'gauche'})</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            audioEngine.stopAll();
            setIsTesting(false);
            if (hasUsableProfile) {
              onGoTraining();
            } else {
              onGoScanner();
            }
          }}
          className="w-full min-h-[52px] rounded-2xl bg-[#2C2C2E] border border-white/10 text-white font-medium text-[15px] flex items-center justify-center gap-1.5 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
        >
          <span>
            {hasUsableProfile
              ? "Continuer vers l'entraînement"
              : `Scanner l'oreille ${isRight ? 'droite' : 'gauche'}`}
          </span>
          <ChevronRightIcon className="w-4 h-4 text-white/60" />
        </button>
      </div>
    </div>
  );
}
