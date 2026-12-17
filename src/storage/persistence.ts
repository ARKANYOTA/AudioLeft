import {
  FREQUENCY_GRID,
  type FrequencyEntry,
  type FrequencyHz,
  type FrequencyStatus,
  type PersistedState,
  type SessionRecord,
} from '../types';

const STORAGE_KEY = 'audioleft_state_v1';
const MAX_SESSIONS = 50;

const VALID_FREQS = new Set<number>(FREQUENCY_GRID);
const VALID_STATUSES = new Set<string>(['audible', 'faible', 'inaudible']);

export const DEFAULT_STATE: PersistedState = {
  gain: 0.5,
  profile: [],
  includeWeak: false,
  sessions: [],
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

function sanitizeSessions(raw: unknown): SessionRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: SessionRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<SessionRecord>;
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
      valid.push({
        id: rec.id,
        date: rec.date,
        trials: Math.round(rec.trials),
        correct: Math.round(rec.correct),
        accuracyPct: Math.min(100, Math.max(0, Math.round(rec.accuracyPct))),
        bestSemitones: rec.bestSemitones,
        bestPercent: rec.bestPercent,
      });
    }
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

    return {
      gain,
      profile: sanitizeProfile(obj.profile),
      includeWeak: typeof obj.includeWeak === 'boolean' ? obj.includeWeak : false,
      sessions: sanitizeSessions(obj.sessions),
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
      includeWeak: Boolean(state.includeWeak),
      sessions: sanitizeSessions(state.sessions),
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

export function appendSessionRecord(
  sessions: SessionRecord[],
  record: SessionRecord
): SessionRecord[] {
  return [record, ...sessions].slice(0, MAX_SESSIONS);
}
