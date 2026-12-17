import {
  FREQUENCY_GRID,
  type FrequencyEntry,
  type FrequencyHz,
  type PitchDirection,
} from '../types';

/**
 * Staircase ladder in semitones (from easiest to hardest):
 * - Above 6 st: steps of 2 semitones
 * - 6 down to 2 st: steps of 1 semitone
 * - Below 2 st: steps of 0.5 then 0.25 semitones
 */
export const SEMITONE_LADDER = [
  24, 22, 20, 18, 16, 14, 12, 10, 8, 6, 5, 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25,
] as const;

export interface UsableZone {
  eligibleFreqs: FrequencyHz[];
  minHz: number;
  maxHz: number;
  maxSemitones: number;
  segments: Array<[number, number]>;
}

export interface PitchTrial {
  f1: number;
  f2: number;
  direction: PitchDirection;
  semitones: number;
}

export interface StaircaseState {
  ladderIndex: number;
  minLadderIndex: number; // Highest semitone index allowed by the user's usable zone
  consecutiveCorrect: number;
  trials: number;
  correct: number;
  bestSemitones: number | null;
  recentDirections: PitchDirection[];
}

export function semitonesToRatio(semitones: number): number {
  return Math.pow(2, semitones / 12);
}

export function semitonesToPercent(semitones: number): number {
  return (semitonesToRatio(semitones) - 1) * 100;
}

export function hzSpanInSemitones(lowHz: number, highHz: number): number {
  if (lowHz <= 0 || highHz <= lowHz) return 0;
  return 12 * Math.log2(highHz / lowHz);
}

/**
 * Derives the usable frequency zone and contiguous audible segments from the Module 2 profile.
 */
export function computeUsableZone(
  profile: FrequencyEntry[],
  includeWeak: boolean
): UsableZone {
  const statusMap = new Map(profile.map((e) => [e.freq, e.status]));

  const isEligible = (freq: FrequencyHz): boolean => {
    const s = statusMap.get(freq);
    if (s === 'audible') return true;
    if (includeWeak && s === 'faible') return true;
    return false;
  };

  const eligibleFreqs = FREQUENCY_GRID.filter(isEligible);

  if (eligibleFreqs.length === 0) {
    return {
      eligibleFreqs: [],
      minHz: 0,
      maxHz: 0,
      maxSemitones: 0,
      segments: [],
    };
  }

  // Group contiguous eligible grid frequencies into continuous safe segments
  const segments: Array<[number, number]> = [];
  let segStart: number | null = null;
  let segEnd: number | null = null;

  for (const freq of FREQUENCY_GRID) {
    if (isEligible(freq)) {
      if (segStart === null) {
        segStart = freq;
      }
      segEnd = freq;
    } else if (segStart !== null && segEnd !== null) {
      segments.push([segStart, segEnd]);
      segStart = null;
      segEnd = null;
    }
  }
  if (segStart !== null && segEnd !== null) {
    segments.push([segStart, segEnd]);
  }

  const minHz = eligibleFreqs[0];
  const maxHz = eligibleFreqs[eligibleFreqs.length - 1];
  const maxSemitones = hzSpanInSemitones(minHz, maxHz);

  return {
    eligibleFreqs,
    minHz,
    maxHz,
    maxSemitones,
    segments,
  };
}

/**
 * Finds the starting (easiest) ladder index that fits within the user's usable frequency span.
 */
export function getStartingLadderIndex(zone: UsableZone): number {
  if (zone.eligibleFreqs.length === 0) return 0;

  // If only 1 frequency is marked audible, allow small semitone variations around it (up to 4 st)
  const effectiveMaxSpan =
    zone.eligibleFreqs.length === 1 ? 4 : Math.max(0.25, zone.maxSemitones);

  const idx = SEMITONE_LADDER.findIndex((st) => st <= effectiveMaxSpan + 0.001);
  return idx === -1 ? SEMITONE_LADDER.length - 1 : idx;
}

export function createInitialStaircase(zone: UsableZone): StaircaseState {
  const startIdx = getStartingLadderIndex(zone);
  return {
    ladderIndex: startIdx,
    minLadderIndex: startIdx,
    consecutiveCorrect: 0,
    trials: 0,
    correct: 0,
    bestSemitones: null,
    recentDirections: [],
  };
}

function isFrequencySafe(freq: number, zone: UsableZone): boolean {
  if (zone.eligibleFreqs.length === 1) {
    const center = zone.eligibleFreqs[0];
    return freq >= center / semitonesToRatio(3) && freq <= center * semitonesToRatio(3);
  }
  // Safe if within any contiguous audible segment OR within ±15% of an isolated eligible frequency
  for (const [low, high] of zone.segments) {
    if (low === high) {
      if (freq >= low * 0.9 && freq <= high * 1.1) return true;
    } else if (freq >= low * 0.999 && freq <= high * 1.001) {
      return true;
    }
  }
  return false;
}

function chooseBalancedDirection(recent: PitchDirection[]): PitchDirection {
  // Prevent more than 3 identical directions in a row
  if (recent.length >= 3) {
    const last3 = recent.slice(-3);
    if (last3.every((d) => d === 'up')) return 'down';
    if (last3.every((d) => d === 'down')) return 'up';
  }
  return Math.random() < 0.5 ? 'up' : 'down';
}

/**
 * Generates a frequency pair (f1, f2) separated by `semitones`, guaranteed to stay inside
 * the user's usable frequency zone (and never landing inside an inaudible notch).
 */
export function generateTrial(
  zone: UsableZone,
  semitones: number,
  recentDirections: PitchDirection[]
): PitchTrial {
  const direction = chooseBalancedDirection(recentDirections);
  const ratio = semitonesToRatio(semitones);

  let fLow: number;
  let fHigh: number;

  if (zone.eligibleFreqs.length === 1) {
    // Center the interval around the single eligible frequency
    const center = zone.eligibleFreqs[0];
    const halfRatio = Math.sqrt(ratio);
    fLow = center / halfRatio;
    fHigh = center * halfRatio;
  } else {
    // Find valid log-frequency intervals where both fLow and fLow * ratio are inside safe segments
    const candidateRanges: Array<[number, number]> = [];

    for (const [sLow, sHigh] of zone.segments) {
      // Both notes inside the same contiguous segment
      const maxLowInSeg = sHigh / ratio;
      if (maxLowInSeg >= sLow) {
        candidateRanges.push([sLow, maxLowInSeg]);
      }
      // Or fLow in this segment and fHigh in another higher segment
      for (const [tLow, tHigh] of zone.segments) {
        if (tLow <= sHigh) continue;
        const lowMin = Math.max(sLow, tLow / ratio);
        const lowMax = Math.min(sHigh, tHigh / ratio);
        if (lowMax >= lowMin) {
          candidateRanges.push([lowMin, lowMax]);
        }
      }
    }

    if (candidateRanges.length > 0) {
      // Weight segments by their log-width so sampling feels uniform across pitch space
      const weights = candidateRanges.map(([a, b]) => Math.max(0.05, Math.log2(b / a)));
      const totalWeight = weights.reduce((acc, w) => acc + w, 0);
      let pick = Math.random() * totalWeight;
      let chosen = candidateRanges[0];
      for (let i = 0; i < candidateRanges.length; i++) {
        pick -= weights[i];
        if (pick <= 0) {
          chosen = candidateRanges[i];
          break;
        }
      }
      const [lowMin, lowMax] = chosen;
      const logMin = Math.log2(lowMin);
      const logMax = Math.log2(lowMax);
      fLow = Math.pow(2, logMin + Math.random() * (logMax - logMin));
      fHigh = fLow * ratio;
    } else {
      // Fallback: sample log-uniformly inside [minHz, maxHz / ratio] and verify safety
      const safeMaxLow = Math.max(zone.minHz, zone.maxHz / ratio);
      fLow = zone.minHz;
      fHigh = Math.min(zone.maxHz, fLow * ratio);

      for (let attempt = 0; attempt < 24; attempt++) {
        const logMin = Math.log2(zone.minHz);
        const logMax = Math.log2(safeMaxLow);
        const candidateLow = Math.pow(2, logMin + Math.random() * Math.max(0, logMax - logMin));
        const candidateHigh = candidateLow * ratio;
        if (isFrequencySafe(candidateLow, zone) && isFrequencySafe(candidateHigh, zone)) {
          fLow = candidateLow;
          fHigh = candidateHigh;
          break;
        }
      }
    }
  }

  const roundedLow = Math.round(fLow * 10) / 10;
  const roundedHigh = Math.round(fHigh * 10) / 10;

  return {
    f1: direction === 'up' ? roundedLow : roundedHigh,
    f2: direction === 'up' ? roundedHigh : roundedLow,
    direction,
    semitones,
  };
}

/**
 * 1-up / 2-down adaptive rule:
 * - 2 consecutive correct answers -> decrease gap by 1 ladder step (harder)
 * - 1 incorrect answer -> increase gap by 1 ladder step (easier), clamped to usable zone
 */
export function applyTrialAnswer(
  state: StaircaseState,
  trial: PitchTrial,
  isCorrect: boolean
): StaircaseState {
  const trials = state.trials + 1;
  const correct = state.correct + (isCorrect ? 1 : 0);
  const recentDirections = [...state.recentDirections.slice(-4), trial.direction];

  if (isCorrect) {
    const nextBest =
      state.bestSemitones === null
        ? trial.semitones
        : Math.min(state.bestSemitones, trial.semitones);

    const nextConsecutive = state.consecutiveCorrect + 1;
    if (nextConsecutive >= 2) {
      const nextIndex = Math.min(SEMITONE_LADDER.length - 1, state.ladderIndex + 1);
      return {
        ...state,
        ladderIndex: nextIndex,
        consecutiveCorrect: 0,
        trials,
        correct,
        bestSemitones: nextBest,
        recentDirections,
      };
    }

    return {
      ...state,
      consecutiveCorrect: nextConsecutive,
      trials,
      correct,
      bestSemitones: nextBest,
      recentDirections,
    };
  }

  // Incorrect: step up (easier) by 1 rung, reset consecutive streak
  const easierIndex = Math.max(state.minLadderIndex, state.ladderIndex - 1);
  return {
    ...state,
    ladderIndex: easierIndex,
    consecutiveCorrect: 0,
    trials,
    correct,
    recentDirections,
  };
}

export function formatSemitones(st: number): string {
  if (Number.isInteger(st)) return `${st}`;
  return st.toFixed(st % 0.5 === 0 ? 1 : 2).replace('.', ',');
}

export function formatPercent(pct: number): string {
  if (pct >= 10) return `${Math.round(pct)} %`;
  return `${pct.toFixed(1).replace('.', ',')} %`;
}

export function formatHz(hz: number): string {
  if (hz >= 1000) {
    const khz = hz / 1000;
    const formatted = Number.isInteger(khz)
      ? `${khz}`
      : khz.toFixed(2).replace(/0$/, '').replace('.', ',');
    return `${formatted} kHz`;
  }
  return `${Math.round(hz)} Hz`;
}
