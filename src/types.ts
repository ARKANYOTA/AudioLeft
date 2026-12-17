export const FREQUENCY_GRID = [
  125, 175, 250, 350, 500, 700, 1000, 1400, 2000, 2800, 4000,
] as const;

export type FrequencyHz = (typeof FREQUENCY_GRID)[number];

export type FrequencyStatus = 'audible' | 'faible' | 'inaudible';

export interface FrequencyEntry {
  freq: FrequencyHz;
  status: FrequencyStatus;
}

export type AppVersion = 'v1' | 'v2';

export type EarSide = 'left' | 'right';

export type TimbreType = 'sine' | 'triangle' | 'piano';

export type ExerciseMode = 'same-different' | 'pitch';

export interface SessionRecord {
  id: string;
  date: string; // ISO string
  trials: number;
  correct: number;
  accuracyPct: number;
  bestSemitones: number;
  bestPercent: number;
}

export interface V2SessionRecord extends SessionRecord {
  version: 'v2';
  ear: EarSide;
  exerciseMode: ExerciseMode;
  timbre: TimbreType;
}

export interface PersistedState {
  gain: number;
  /** Shared left-ear frequency profile (used by both v1 and v2) */
  profile: FrequencyEntry[];
  /** Right-ear comparison frequency profile (used by v2) */
  profileRight: FrequencyEntry[];
  includeWeak: boolean;
  /** v1 archive session history (left ear only) */
  sessions: SessionRecord[];
  /** v2 session history (separated by ear & exercise mode) */
  v2Sessions: V2SessionRecord[];
  /** v2 preferences */
  ear: EarSide;
  timbre: TimbreType;
  exerciseMode: ExerciseMode;
}

export type AppTab = 'calibration' | 'scanner' | 'training';

export type PitchDirection = 'up' | 'down';

export type SameDiffAnswer = 'same' | 'different';

export type PlaybackPhase = 'idle' | 'note1' | 'gap' | 'note2';
