import {
  FREQUENCY_GRID,
  type FrequencyEntry,
  type FrequencyHz,
  type PitchDirection,
  type SameDiffAnswer,
} from '../types';

/**
 * Staircase ladder for Pitch (Plus grave / Plus aigu) in semitones:
 * - Above 6 st: steps of 2 semitones
 * - 6 down to 2 st: steps of 1 semitone
 * - Below 2 st: steps of 0.5 then 0.25 semitones
 */
export const SEMITONE_LADDER = [
  24, 22, 20, 18, 16, 14, 12, 10, 8, 6, 5, 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25,
] as const;

/**
 * Staircase ladder for v2 Mode A (Pareil / Différent) in semitones:
 * Starts at 12 st (bounded by usable zone) and narrows down to 0.5 st.
 */
export const SAME_DIFF_LADDER = [
  12, 10, 8, 6, 5, 4, 3, 2, 1.5, 1, 0.75, 0.5,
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

export interface SameDiffTrial {
  f1: number;
  f2: number;
  answer: SameDiffAnswer;
  direction: PitchDirection | null; // null when 'same'
  targetSemitones: number; // current ladder gap
  actualSemitones: number; // 0 when 'same', targetSemitones when 'different'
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

export interface SameDiffStaircaseState {
  ladderIndex: number;
  minLadderIndex: number;
  consecutiveCorrect: number;
  trials: number;
  correct: number;
  bestSemitones: number | null;
  recentAnswers: SameDiffAnswer[];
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
 * Derives the usable frequency zone and contiguous audible segments from the Scanner profile.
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

function getStartingIndexForLadder(zone: UsableZone, ladder: readonly number[]): number {
  if (zone.eligibleFreqs.length === 0) return 0;

  const effectiveMaxSpan =
    zone.eligibleFreqs.length === 1 ? 4 : Math.max(0.5, zone.maxSemitones);

  const idx = ladder.findIndex((st) => st <= effectiveMaxSpan + 0.001);
  return idx === -1 ? ladder.length - 1 : idx;
}

export function getStartingLadderIndex(zone: UsableZone): number {
  return getStartingIndexForLadder(zone, SEMITONE_LADDER);
}

export function getStartingSameDiffIndex(zone: UsableZone): number {
  return getStartingIndexForLadder(zone, SAME_DIFF_LADDER);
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

export function createInitialSameDiffStaircase(
  zone: UsableZone
): SameDiffStaircaseState {
  const startIdx = getStartingSameDiffIndex(zone);
  return {
    ladderIndex: startIdx,
    minLadderIndex: startIdx,
    consecutiveCorrect: 0,
    trials: 0,
    correct: 0,
    bestSemitones: null,
    recentAnswers: [],
    recentDirections: [],
  };
}

function isFrequencySafe(freq: number, zone: UsableZone): boolean {
  if (zone.eligibleFreqs.length === 1) {
    const center = zone.eligibleFreqs[0];
    return freq >= center / semitonesToRatio(3) && freq <= center * semitonesToRatio(3);
  }
  for (const [low, high] of zone.segments) {
    if (low === high) {
      if (freq >= low * 0.9 && freq <= high * 1.1) return true;
    } else if (freq >= low * 0.999 && freq <= high * 1.001) {
      return true;
    }
  }
  return false;
}

function chooseBalancedBinary<T extends string>(
  recent: T[],
  optionA: T,
  optionB: T
): T {
  if (recent.length >= 3) {
    const last3 = recent.slice(-3);
    if (last3.every((d) => d === optionA)) return optionB;
    if (last3.every((d) => d === optionB)) return optionA;
  }
  return Math.random() < 0.5 ? optionA : optionB;
}

function pickSingleSafeFrequency(zone: UsableZone): number {
  if (zone.eligibleFreqs.length === 1) {
    return zone.eligibleFreqs[0];
  }
  if (zone.segments.length === 0) {
    return 500;
  }
  const weights = zone.segments.map(([a, b]) =>
    b > a ? Math.max(0.1, Math.log2(b / a)) : 0.2
  );
  const total = weights.reduce((acc, w) => acc + w, 0);
  let pick = Math.random() * total;
  let chosen = zone.segments[0];
  for (let i = 0; i < zone.segments.length; i++) {
    pick -= weights[i];
    if (pick <= 0) {
      chosen = zone.segments[i];
      break;
    }
  }
  const [low, high] = chosen;
  if (high <= low) return low;
  const logLow = Math.log2(low);
  const logHigh = Math.log2(high);
  const raw = Math.pow(2, logLow + Math.random() * (logHigh - logLow));
  return Math.round(raw * 10) / 10;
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
  const direction = chooseBalancedBinary(recentDirections, 'up', 'down');
  const ratio = semitonesToRatio(semitones);

  let fLow: number;
  let fHigh: number;

  if (zone.eligibleFreqs.length === 1) {
    const center = zone.eligibleFreqs[0];
    const halfRatio = Math.sqrt(ratio);
    fLow = center / halfRatio;
    fHigh = center * halfRatio;
  } else {
    const candidateRanges: Array<[number, number]> = [];

    for (const [sLow, sHigh] of zone.segments) {
      const maxLowInSeg = sHigh / ratio;
      if (maxLowInSeg >= sLow) {
        candidateRanges.push([sLow, maxLowInSeg]);
      }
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
      const safeMaxLow = Math.max(zone.minHz, zone.maxHz / ratio);
      fLow = zone.minHz;
      fHigh = Math.min(zone.maxHz, fLow * ratio);

      for (let attempt = 0; attempt < 24; attempt++) {
        const logMin = Math.log2(zone.minHz);
        const logMax = Math.log2(safeMaxLow);
        const candidateLow = Math.pow(
          2,
          logMin + Math.random() * Math.max(0, logMax - logMin)
        );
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
 * Generates a balanced (~50/50) Same / Different trial inside the usable zone.
 */
export function generateSameDiffTrial(
  zone: UsableZone,
  targetSemitones: number,
  recentAnswers: SameDiffAnswer[],
  recentDirections: PitchDirection[]
): SameDiffTrial {
  const answer = chooseBalancedBinary(recentAnswers, 'same', 'different');

  if (answer === 'same') {
    const freq = pickSingleSafeFrequency(zone);
    return {
      f1: freq,
      f2: freq,
      answer: 'same',
      direction: null,
      targetSemitones,
      actualSemitones: 0,
    };
  }

  const diffPair = generateTrial(zone, targetSemitones, recentDirections);
  return {
    f1: diffPair.f1,
    f2: diffPair.f2,
    answer: 'different',
    direction: diffPair.direction,
    targetSemitones,
    actualSemitones: targetSemitones,
  };
}

/**
 * 1-up / 2-down adaptive rule for Pitch discrimination:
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

/**
 * 1-up / 2-down adaptive rule for Same / Different discrimination:
 * - 2 consecutive correct answers -> decrease semitone gap by 1 rung (down to 0.5 st)
 * - 1 incorrect answer -> increase gap by 1 rung (clamped to usable zone)
 * - Best threshold updates on correct 'different' trials to reflect genuine gap discrimination
 */
export function applySameDiffAnswer(
  state: SameDiffStaircaseState,
  trial: SameDiffTrial,
  isCorrect: boolean
): SameDiffStaircaseState {
  const trials = state.trials + 1;
  const correct = state.correct + (isCorrect ? 1 : 0);
  const recentAnswers = [...state.recentAnswers.slice(-4), trial.answer];
  const recentDirections = trial.direction
    ? [...state.recentDirections.slice(-4), trial.direction]
    : state.recentDirections;

  if (isCorrect) {
    const nextBest =
      trial.answer === 'different'
        ? state.bestSemitones === null
          ? trial.targetSemitones
          : Math.min(state.bestSemitones, trial.targetSemitones)
        : state.bestSemitones;

    const nextConsecutive = state.consecutiveCorrect + 1;
    if (nextConsecutive >= 2) {
      const nextIndex = Math.min(SAME_DIFF_LADDER.length - 1, state.ladderIndex + 1);
      return {
        ...state,
        ladderIndex: nextIndex,
        consecutiveCorrect: 0,
        trials,
        correct,
        bestSemitones: nextBest,
        recentAnswers,
        recentDirections,
      };
    }

    return {
      ...state,
      consecutiveCorrect: nextConsecutive,
      trials,
      correct,
      bestSemitones: nextBest,
      recentAnswers,
      recentDirections,
    };
  }

  const easierIndex = Math.max(state.minLadderIndex, state.ladderIndex - 1);
  return {
    ...state,
    ladderIndex: easierIndex,
    consecutiveCorrect: 0,
    trials,
    correct,
    recentAnswers,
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
