export const FREQUENCY_GRID = [
  125, 175, 250, 350, 500, 700, 1000, 1400, 2000, 2800, 4000,
] as const;

export type FrequencyHz = (typeof FREQUENCY_GRID)[number];

export type FrequencyStatus = 'audible' | 'faible' | 'inaudible';

export interface FrequencyEntry {
  freq: FrequencyHz;
  status: FrequencyStatus;
}

export interface SessionRecord {
  id: string;
  date: string; // ISO string
  trials: number;
  correct: number;
  accuracyPct: number;
  bestSemitones: number;
  bestPercent: number;
}

export interface PersistedState {
  gain: number;
  profile: FrequencyEntry[];
  includeWeak: boolean;
  sessions: SessionRecord[];
}

export type AppTab = 'calibration' | 'scanner' | 'training';

export type PitchDirection = 'up' | 'down';

export type PlaybackPhase = 'idle' | 'note1' | 'gap' | 'note2';
