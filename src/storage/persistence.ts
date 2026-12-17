import {
  FREQUENCY_GRID,
  type EarSide,
  type ExerciseMode,
  type FrequencyEntry,
  type FrequencyHz,
  type FrequencyStatus,
  type PersistedState,
  type SessionRecord,
  type TimbreType,
  type V2SessionRecord,
} from '../types';

const STORAGE_KEY = 'audioleft_state_v1';
const MAX_SESSIONS = 60;

const VALID_FREQS = new Set<number>(FREQUENCY_GRID);
const VALID_STATUSES = new Set<string>(['audible', 'faible', 'inaudible']);
const VALID_EARS = new Set<string>(['left', 'right']);
const VALID_TIMBRES = new Set<string>(['sine', 'triangle', 'piano']);
const VALID_MODES = new Set<string>(['same-different', 'pitch']);

export const DEFAULT_STATE: PersistedState = {
  gain: 0.5,
  profile: [],
  profileRight: [],
  includeWeak: false,
  sessions: [],
  v2Sessions: [],
  ear: 'left',
  timbre: 'piano',
  exerciseMode: 'same-different',
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitizeProfile(raw: unknown): FrequencyEntry[] {
  if (!Array.isArray(raw)) return [];
  const dedup = new Map<FrequencyHz, FrequencyStatus>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as { freq?: unknown; status?: unknown };
    if (
      isFiniteNumber(candidate.freq) &&
      VALID_FREQS.has(candidate.freq) &&
      typeof candidate.status === 'string' &&
      VALID_STATUSES.has(candidate.status)
    ) {
      dedup.set(candidate.freq as FrequencyHz, candidate.status as FrequencyStatus);
    }
  }
  return FREQUENCY_GRID.filter((f) => dedup.has(f)).map((freq) => ({
    freq,
    status: dedup.get(freq)!,
  }));
}

function sanitizeBaseSession(raw: unknown): SessionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<SessionRecord>;
  if (
    typeof rec.id === 'string' &&
    typeof rec.date === 'string' &&
    isFiniteNumber(rec.trials) &&
    rec.trials > 0 &&
    isFiniteNumber(rec.correct) &&
    rec.correct >= 0 &&
    isFiniteNumber(rec.accuracyPct) &&
    isFiniteNumber(rec.bestSemitones) &&
    rec.bestSemitones > 0 &&
    isFiniteNumber(rec.bestPercent) &&
    rec.bestPercent >= 0
  ) {
    return {
      id: rec.id,
      date: rec.date,
      trials: Math.round(rec.trials),
      correct: Math.round(rec.correct),
      accuracyPct: Math.min(100, Math.max(0, Math.round(rec.accuracyPct))),
      bestSemitones: rec.bestSemitones,
      bestPercent: rec.bestPercent,
    };
  }
  return null;
}

function sanitizeSessions(raw: unknown): SessionRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: SessionRecord[] = [];
  for (const item of raw) {
    const clean = sanitizeBaseSession(item);
    if (clean) valid.push(clean);
  }
  return valid.slice(0, MAX_SESSIONS);
}

function sanitizeV2Sessions(raw: unknown): V2SessionRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: V2SessionRecord[] = [];
  for (const item of raw) {
    const base = sanitizeBaseSession(item);
    if (!base) continue;
    const rec = item as Partial<V2SessionRecord>;
    const ear: EarSide =
      typeof rec.ear === 'string' && VALID_EARS.has(rec.ear)
        ? (rec.ear as EarSide)
        : 'left';
    const exerciseMode: ExerciseMode =
      typeof rec.exerciseMode === 'string' && VALID_MODES.has(rec.exerciseMode)
        ? (rec.exerciseMode as ExerciseMode)
        : 'same-different';
    const timbre: TimbreType =
      typeof rec.timbre === 'string' && VALID_TIMBRES.has(rec.timbre)
        ? (rec.timbre as TimbreType)
        : 'sine';

    valid.push({
      ...base,
      version: 'v2',
      ear,
      exerciseMode,
      timbre,
    });
  }
  return valid.slice(0, MAX_SESSIONS);
}

export function loadPersistedState(): PersistedState {
  if (typeof window === 'undefined') return { ...DEFAULT_STATE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_STATE };
    }

    const obj = parsed as Partial<PersistedState>;
    const gain = isFiniteNumber(obj.gain)
      ? Math.min(1.0, Math.max(0.05, obj.gain))
      : DEFAULT_STATE.gain;

    const ear: EarSide =
      typeof obj.ear === 'string' && VALID_EARS.has(obj.ear)
        ? (obj.ear as EarSide)
        : DEFAULT_STATE.ear;

    const timbre: TimbreType =
      typeof obj.timbre === 'string' && VALID_TIMBRES.has(obj.timbre)
        ? (obj.timbre as TimbreType)
        : DEFAULT_STATE.timbre;

    const exerciseMode: ExerciseMode =
      typeof obj.exerciseMode === 'string' && VALID_MODES.has(obj.exerciseMode)
        ? (obj.exerciseMode as ExerciseMode)
        : DEFAULT_STATE.exerciseMode;

    return {
      gain,
      profile: sanitizeProfile(obj.profile),
      profileRight: sanitizeProfile(obj.profileRight),
      includeWeak: typeof obj.includeWeak === 'boolean' ? obj.includeWeak : false,
      sessions: sanitizeSessions(obj.sessions),
      v2Sessions: sanitizeV2Sessions(obj.v2Sessions),
      ear,
      timbre,
      exerciseMode,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function savePersistedState(state: PersistedState): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PersistedState = {
      gain: Math.min(1.0, Math.max(0.05, state.gain)),
      profile: sanitizeProfile(state.profile),
      profileRight: sanitizeProfile(state.profileRight),
      includeWeak: Boolean(state.includeWeak),
      sessions: sanitizeSessions(state.sessions),
      v2Sessions: sanitizeV2Sessions(state.v2Sessions),
      ear: VALID_EARS.has(state.ear) ? state.ear : 'left',
      timbre: VALID_TIMBRES.has(state.timbre) ? state.timbre : 'piano',
      exerciseMode: VALID_MODES.has(state.exerciseMode)
        ? state.exerciseMode
        : 'same-different',
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}

export function upsertFrequencyStatus(
  profile: FrequencyEntry[],
  freq: FrequencyHz,
  status: FrequencyStatus
): FrequencyEntry[] {
  const map = new Map<FrequencyHz, FrequencyStatus>(profile.map((e) => [e.freq, e.status]));
  map.set(freq, status);
  return FREQUENCY_GRID.filter((f) => map.has(f)).map((f) => ({
    freq: f,
    status: map.get(f)!,
  }));
}

export function appendSessionRecord<T extends SessionRecord>(
  sessions: T[],
  record: T
): T[] {
  return [record, ...sessions].slice(0, MAX_SESSIONS);
}
