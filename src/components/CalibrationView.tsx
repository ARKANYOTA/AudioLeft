import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/engine';
import { ChevronRightIcon, StopIcon, VolumeIcon } from './Icons';

interface CalibrationViewProps {
  gain: number;
  onGainChange: (gain: number) => void;
  hasUsableProfile: boolean;
  onGoScanner: () => void;
  onGoTraining: () => void;
}

export function CalibrationView({
  gain,
  onGainChange,
  hasUsableProfile,
  onGoScanner,
  onGoTraining,
}: CalibrationViewProps) {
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

    const started = await audioEngine.startCalibrationLoop((pulsing) => {
      setIsPulsing(pulsing);
    });

    if (started) {
      setIsTesting(true);
    } else {
      setAudioError("Impossible d'activer l'audio sur ce navigateur.");
    }
  };

  const handleSliderChange = (value: number) => {
    onGainChange(value);
    audioEngine.setGain(value);
  };

  const gainPercent = Math.round(gain * 100);

  return (
    <div className="flex flex-col flex-1 justify-between gap-4">
      <div className="space-y-4">
        {/* Discreet iOS & hearing aid reminder */}
        <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 px-4 py-3 flex items-start gap-3">
          <span
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#FF9F0A]"
            aria-hidden="true"
          />
          <p className="text-[13px] leading-snug text-white/70">
            Retirez l&apos;appareil droit · Désactivez le mode silencieux si aucun son ne sort.
          </p>
        </div>

        {/* Left-only stereo visual card */}
        <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-[12px] font-medium uppercase tracking-wider text-white/50">
              Sortie audio stéréo
            </span>
            <span className="text-[12px] font-medium text-[#0A84FF] tabular-nums">
              500 Hz · Pulsé
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div
              className={`relative rounded-xl border px-4 py-3.5 flex items-center justify-between transition-colors duration-200 ${
                isTesting
                  ? 'bg-[#0A84FF]/15 border-[#0A84FF]/50'
                  : 'bg-[#2C2C2E]/70 border-white/10'
              }`}
            >
              <div>
                <p className="text-[15px] font-semibold text-white">Gauche</p>
                <p className="text-[12px] text-[#0A84FF] font-medium">Actif (100 %)</p>
              </div>
              <div className="relative flex items-center justify-center w-9 h-9">
                {isTesting && isPulsing && (
                  <span className="absolute inset-0 rounded-full bg-[#0A84FF]/40 animate-pulse-ring" />
                )}
                <span
                  className={`relative flex items-center justify-center w-8 h-8 rounded-full transition-transform duration-150 ${
                    isTesting && isPulsing
                      ? 'bg-[#0A84FF] text-white scale-105'
                      : 'bg-[#0A84FF]/20 text-[#0A84FF]'
                  }`}
                >
                  <VolumeIcon className="w-4 h-4" />
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.06] bg-black/40 px-4 py-3.5 flex items-center justify-between opacity-55">
              <div>
                <p className="text-[15px] font-semibold text-white/60">Droite</p>
                <p className="text-[12px] text-white/40">Muet (0 %)</p>
              </div>
              <span className="text-[12px] font-medium text-white/40 px-2 py-0.5 rounded-full bg-white/5">
                OFF
              </span>
            </div>
          </div>

          {/* Software gain slider */}
          <div className="pt-2 border-t border-white/10">
            <div className="flex items-baseline justify-between mb-1.5">
              <label htmlFor="calibration-gain" className="text-[14px] font-medium text-white">
                Volume interne
              </label>
              <span className="text-[15px] font-semibold text-[#0A84FF] tabular-nums">
                {gainPercent} %
              </span>
            </div>

            <input
              id="calibration-gain"
              type="range"
              min={0.05}
              max={1}
              step={0.01}
              value={gain}
              onChange={(e) => handleSliderChange(parseFloat(e.target.value))}
              className="ios-slider"
              aria-label="Volume interne logiciel"
            />

            <div className="flex justify-between text-[11px] text-white/40 tabular-nums -mt-1 mb-2">
              <span>5 %</span>
              <span>50 % (sécurité)</span>
              <span>100 %</span>
            </div>

            <p className="text-[13px] leading-snug text-white/60">
              Ajustez le volume physique de l&apos;iPhone pour obtenir un son{' '}
              <span className="text-white/90 font-medium">perceptible mais confortable</span>.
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
      <div className="space-y-2.5 pt-2">
        <button
          type="button"
          onClick={handleToggleTest}
          className={`w-full min-h-[60px] rounded-2xl font-semibold text-[17px] flex items-center justify-center gap-2.5 select-none active:scale-[0.97] transition-all duration-150 ios-ease cursor-pointer ${
            isTesting
              ? 'bg-[#FF453A] text-white'
              : 'bg-[#0A84FF] text-white'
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
              <span>Tester le son (gauche)</span>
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
            {hasUsableProfile ? "Continuer vers l'entraînement" : 'Cartographier mes fréquences'}
          </span>
          <ChevronRightIcon className="w-4 h-4 text-white/60" />
        </button>
      </div>
    </div>
  );
}
