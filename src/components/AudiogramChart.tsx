import {
  FREQUENCY_GRID,
  type EarSide,
  type FrequencyEntry,
  type FrequencyHz,
  type FrequencyStatus,
} from '../types';
import { computeUsableZone, formatHz } from '../training/staircase';

interface AudiogramChartProps {
  profile: FrequencyEntry[];
  activeFreq?: FrequencyHz | null;
  includeWeak?: boolean;
  onSelectFreq?: (freq: FrequencyHz) => void;
  compact?: boolean;
  ear?: EarSide;
}

const SHORT_LABELS: Record<FrequencyHz, string> = {
  125: '125',
  175: '175',
  250: '250',
  350: '350',
  500: '500',
  700: '700',
  1000: '1k',
  1400: '1,4k',
  2000: '2k',
  2800: '2,8k',
  4000: '4k',
};

function getBarHeight(status: FrequencyStatus | undefined): number {
  switch (status) {
    case 'audible':
      return 74;
    case 'faible':
      return 42;
    case 'inaudible':
      return 14;
    default:
      return 22;
  }
}

function getBarColor(status: FrequencyStatus | undefined, isUsable: boolean): string {
  switch (status) {
    case 'audible':
      return '#30D158';
    case 'faible':
      return isUsable ? '#FF9F0A' : 'rgba(255, 159, 10, 0.65)';
    case 'inaudible':
      return 'rgba(255, 69, 58, 0.45)';
    default:
      return 'rgba(255, 255, 255, 0.14)';
  }
}

export function AudiogramChart({
  profile,
  activeFreq = null,
  includeWeak = false,
  onSelectFreq,
  compact = false,
  ear = 'left',
}: AudiogramChartProps) {
  const statusMap = new Map(profile.map((e) => [e.freq, e.status]));
  const zone = computeUsableZone(profile, includeWeak);
  const usableSet = new Set<FrequencyHz>(zone.eligibleFreqs);

  const chartHeight = compact ? 84 : 106;
  const barTopOffset = 10;
  const usableLabel =
    zone.eligibleFreqs.length > 0
      ? `${formatHz(zone.minHz)} – ${formatHz(zone.maxHz)}`
      : 'Non définie';

  return (
    <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-wider text-white/50">
            Audiogramme · {ear === 'right' ? 'Oreille droite' : 'Oreille gauche'}
          </p>
          <p className="text-[14px] text-white/90 mt-0.5 tabular-nums">
            Zone utile :{' '}
            <span className={zone.eligibleFreqs.length > 0 ? 'text-[#30D158] font-semibold' : 'text-white/50'}>
              {usableLabel}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2.5 text-[11px] text-white/60">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#30D158]" />
            Audible
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#FF9F0A]" />
            Faible
          </span>
        </div>
      </div>

      <div
        className="grid grid-cols-11 gap-1.5 items-end"
        style={{ height: `${chartHeight}px` }}
        role="group"
        aria-label="Profil fréquentiel de 125 Hz à 4000 Hz"
      >
        {FREQUENCY_GRID.map((freq) => {
          const status = statusMap.get(freq);
          const isActive = activeFreq === freq;
          const isUsable = usableSet.has(freq);
          const barPct = getBarHeight(status);
          const color = getBarColor(status, isUsable);

          const interactive = Boolean(onSelectFreq);
          const Wrapper = interactive ? 'button' : 'div';

          return (
            <Wrapper
              key={freq}
              type={interactive ? 'button' : undefined}
              onClick={interactive ? () => onSelectFreq?.(freq) : undefined}
              className={`group flex flex-col items-center justify-end h-full select-none rounded-lg py-1 transition-colors duration-150 ${
                interactive ? 'cursor-pointer active:scale-95' : ''
              } ${isActive ? 'bg-[#0A84FF]/20 ring-1 ring-[#0A84FF]' : isUsable ? 'bg-[#30D158]/[0.06]' : ''}`}
              aria-label={`${freq} Hz : ${status ?? 'non testé'}`}
            >
              <div
                className="w-full flex-1 flex items-end justify-center px-0.5"
                style={{ paddingTop: `${barTopOffset}px` }}
              >
                <div
                  className="w-full max-w-[14px] rounded-full transition-all duration-200 ios-ease"
                  style={{
                    height: `${barPct}%`,
                    backgroundColor: color,
                    boxShadow: isActive ? '0 0 10px rgba(10, 132, 255, 0.55)' : undefined,
                  }}
                />
              </div>
              <span
                className={`mt-1.5 text-[10px] tabular-nums leading-none ${
                  isActive
                    ? 'text-[#0A84FF] font-semibold'
                    : status === 'audible'
                      ? 'text-white/90 font-medium'
                      : 'text-white/45'
                }`}
              >
                {SHORT_LABELS[freq]}
              </span>
            </Wrapper>
          );
        })}
      </div>
    </div>
  );
}
