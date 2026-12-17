import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio/engine';
import type {
  EarSide,
  ExerciseMode,
  FrequencyEntry,
  PitchDirection,
  PlaybackPhase,
  SameDiffAnswer,
  TimbreType,
  V2SessionRecord,
} from '../types';
import {
  SAME_DIFF_LADDER,
  SEMITONE_LADDER,
  applySameDiffAnswer,
  applyTrialAnswer,
  computeUsableZone,
  createInitialSameDiffStaircase,
  createInitialStaircase,
  formatHz,
  formatPercent,
  formatSemitones,
  generateSameDiffTrial,
  generateTrial,
  semitonesToPercent,
  type PitchTrial,
  type SameDiffStaircaseState,
  type SameDiffTrial,
  type StaircaseState,
} from '../training/staircase';
import { AudiogramChart } from './AudiogramChart';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronRightIcon,
  HistoryIcon,
  PlayIcon,
  ReplayIcon,
  SlidersIcon,
} from './Icons';

interface TrainingV2ViewProps {
  ear: EarSide;
  timbre: TimbreType;
  exerciseMode: ExerciseMode;
  profile: FrequencyEntry[];
  includeWeak: boolean;
  sessions: V2SessionRecord[];
  onTimbreChange: (timbre: TimbreType) => void;
  onExerciseModeChange: (mode: ExerciseMode) => void;
  onToggleIncludeWeak: (value: boolean) => void;
  onSaveSession: (record: V2SessionRecord) => void;
  onGoScanner: () => void;
  onOpenVolume: () => void;
  onOpenHistory: () => void;
  onSessionActiveChange: (active: boolean) => void;
}

type SessionScreen = 'ready' | 'active' | 'summary';

interface SameDiffFeedback {
  kind: 'same-different';
  isCorrect: boolean;
  trial: SameDiffTrial;
  steppedDown: boolean;
}

interface PitchFeedback {
  kind: 'pitch';
  isCorrect: boolean;
  trial: PitchTrial;
  steppedDown: boolean;
}

type ActiveFeedback = SameDiffFeedback | PitchFeedback;

const TIMBRE_PILLS: Array<{ id: TimbreType; label: string }> = [
  { id: 'sine', label: 'Pur' },
  { id: 'triangle', label: 'Riche' },
  { id: 'piano', label: 'Piano' },
];

export function TrainingV2View({
  ear,
  timbre,
  exerciseMode,
  profile,
  includeWeak,
  sessions,
  onTimbreChange,
  onExerciseModeChange,
  onToggleIncludeWeak,
  onSaveSession,
  onGoScanner,
  onOpenVolume,
  onOpenHistory,
  onSessionActiveChange,
}: TrainingV2ViewProps) {
  const zone = useMemo(
    () => computeUsableZone(profile, includeWeak),
    [profile, includeWeak]
  );

  const weakCount = useMemo(
    () => profile.filter((e) => e.status === 'faible').length,
    [profile]
  );

  // Separate best records for current ear + mode, plus comparison with opposite ear
  const matchingSessions = useMemo(
    () => sessions.filter((s) => s.ear === ear && s.exerciseMode === exerciseMode),
    [sessions, ear, exerciseMode]
  );

  const otherEar: EarSide = ear === 'left' ? 'right' : 'left';
  const otherEarSessions = useMemo(
    () => sessions.filter((s) => s.ear === otherEar && s.exerciseMode === exerciseMode),
    [sessions, otherEar, exerciseMode]
  );

  const bestCurrent = useMemo(() => {
    if (matchingSessions.length === 0) return null;
    return matchingSessions.reduce(
      (best, cur) => (cur.bestSemitones < best.bestSemitones ? cur : best),
      matchingSessions[0]
    );
  }, [matchingSessions]);

  const bestOther = useMemo(() => {
    if (otherEarSessions.length === 0) return null;
    return otherEarSessions.reduce(
      (best, cur) => (cur.bestSemitones < best.bestSemitones ? cur : best),
      otherEarSessions[0]
    );
  }, [otherEarSessions]);

  const [screen, setScreen] = useState<SessionScreen>('ready');
  const [activeMode, setActiveMode] = useState<ExerciseMode>(exerciseMode);
  const [pitchState, setPitchState] = useState<StaircaseState>(() =>
    createInitialStaircase(zone)
  );
  const [sameDiffState, setSameDiffState] = useState<SameDiffStaircaseState>(() =>
    createInitialSameDiffStaircase(zone)
  );
  const [pitchTrial, setPitchTrial] = useState<PitchTrial | null>(null);
  const [sameDiffTrial, setSameDiffTrial] = useState<SameDiffTrial | null>(null);
  const [phase, setPhase] = useState<PlaybackPhase>('idle');
  const [feedback, setFeedback] = useState<ActiveFeedback | null>(null);
  const [lastSummary, setLastSummary] = useState<V2SessionRecord | null>(null);

  const nextTrialTimerRef = useRef<number | null>(null);

  const clearNextTimer = useCallback(() => {
    if (nextTrialTimerRef.current !== null) {
      window.clearTimeout(nextTrialTimerRef.current);
      nextTrialTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    onSessionActiveChange(screen === 'active');
  }, [screen, onSessionActiveChange]);

  useEffect(() => {
    return () => {
      clearNextTimer();
      audioEngine.stopAll();
      onSessionActiveChange(false);
    };
  }, [clearNextTimer, onSessionActiveChange]);

  const playPair = useCallback(
    async (f1: number, f2: number) => {
      await audioEngine.playTonePair(f1, f2, {
        noteDurationMs: 480,
        gapMs: 400,
        ear,
        timbre,
        onPhaseChange: (p) => setPhase(p),
      });
    },
    [ear, timbre]
  );

  const launchSameDiffTrial = useCallback(
    (stateForTrial: SameDiffStaircaseState) => {
      clearNextTimer();
      const targetSt = SAME_DIFF_LADDER[stateForTrial.ladderIndex];
      const next = generateSameDiffTrial(
        zone,
        targetSt,
        stateForTrial.recentAnswers,
        stateForTrial.recentDirections
      );
      setSameDiffTrial(next);
      setFeedback(null);
      void playPair(next.f1, next.f2);
    },
    [clearNextTimer, playPair, zone]
  );

  const launchPitchTrial = useCallback(
    (stateForTrial: StaircaseState) => {
      clearNextTimer();
      const targetSt = SEMITONE_LADDER[stateForTrial.ladderIndex];
      const next = generateTrial(zone, targetSt, stateForTrial.recentDirections);
      setPitchTrial(next);
      setFeedback(null);
      void playPair(next.f1, next.f2);
    },
    [clearNextTimer, playPair, zone]
  );

  const handleStartSession = () => {
    if (zone.eligibleFreqs.length === 0) return;
    setLastSummary(null);
    setActiveMode(exerciseMode);
    setScreen('active');

    if (exerciseMode === 'same-different') {
      const init = createInitialSameDiffStaircase(zone);
      setSameDiffState(init);
      setPitchTrial(null);
      launchSameDiffTrial(init);
    } else {
      const init = createInitialStaircase(zone);
      setPitchState(init);
      setSameDiffTrial(null);
      launchPitchTrial(init);
    }
  };

  const handleAnswerSameDiff = (choice: SameDiffAnswer) => {
    if (!sameDiffTrial || feedback) return;
    audioEngine.stopAll();
    setPhase('idle');

    const isCorrect = choice === sameDiffTrial.answer;
    const prevIdx = sameDiffState.ladderIndex;
    const nextState = applySameDiffAnswer(sameDiffState, sameDiffTrial, isCorrect);
    const steppedDown = nextState.ladderIndex > prevIdx;

    setSameDiffState(nextState);
    setFeedback({
      kind: 'same-different',
      isCorrect,
      trial: sameDiffTrial,
      steppedDown,
    });

    if (isCorrect) {
      nextTrialTimerRef.current = window.setTimeout(() => {
        launchSameDiffTrial(nextState);
      }, 1050);
    }
  };

  const handleAnswerPitch = (choice: PitchDirection) => {
    if (!pitchTrial || feedback) return;
    audioEngine.stopAll();
    setPhase('idle');

    const isCorrect = choice === pitchTrial.direction;
    const prevIdx = pitchState.ladderIndex;
    const nextState = applyTrialAnswer(pitchState, pitchTrial, isCorrect);
    const steppedDown = nextState.ladderIndex > prevIdx;

    setPitchState(nextState);
    setFeedback({
      kind: 'pitch',
      isCorrect,
      trial: pitchTrial,
      steppedDown,
    });

    if (isCorrect) {
      nextTrialTimerRef.current = window.setTimeout(() => {
        launchPitchTrial(nextState);
      }, 950);
    }
  };

  const handleContinueAfterFeedback = () => {
    if (activeMode === 'same-different') {
      launchSameDiffTrial(sameDiffState);
    } else {
      launchPitchTrial(pitchState);
    }
  };

  const handleReplay = () => {
    if (activeMode === 'same-different' && sameDiffTrial) {
      void playPair(sameDiffTrial.f1, sameDiffTrial.f2);
    } else if (activeMode === 'pitch' && pitchTrial) {
      void playPair(pitchTrial.f1, pitchTrial.f2);
    }
  };

  const handleFinishSession = () => {
    clearNextTimer();
    audioEngine.stopAll();
    setPhase('idle');

    const trialsCount =
      activeMode === 'same-different' ? sameDiffState.trials : pitchState.trials;
    const correctCount =
      activeMode === 'same-different' ? sameDiffState.correct : pitchState.correct;

    if (trialsCount > 0) {
      const bestSt =
        activeMode === 'same-different'
          ? (sameDiffState.bestSemitones ?? SAME_DIFF_LADDER[sameDiffState.ladderIndex])
          : (pitchState.bestSemitones ?? SEMITONE_LADDER[pitchState.ladderIndex]);

      const record: V2SessionRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        version: 'v2',
        ear,
        exerciseMode: activeMode,
        timbre,
        date: new Date().toISOString(),
        trials: trialsCount,
        correct: correctCount,
        accuracyPct: Math.round((correctCount / trialsCount) * 100),
        bestSemitones: bestSt,
        bestPercent: Number(semitonesToPercent(bestSt).toFixed(2)),
      };
      onSaveSession(record);
      setLastSummary(record);
      setScreen('summary');
    } else {
      setScreen('ready');
    }
  };

  const earLabel = ear === 'right' ? 'droite' : 'gauche';
  const earAccent = ear === 'right' ? 'text-[#30D158]' : 'text-[#0A84FF]';

  // --- READY / PRE-SESSION SCREEN ---
  if (screen === 'ready') {
    const canTrain = zone.eligibleFreqs.length > 0;
    const startSt = canTrain
      ? exerciseMode === 'same-different'
        ? SAME_DIFF_LADDER[createInitialSameDiffStaircase(zone).ladderIndex]
        : SEMITONE_LADDER[createInitialStaircase(zone).ladderIndex]
      : null;

    return (
      <div className="flex flex-col flex-1 justify-between gap-3.5">
        <div className="space-y-3">
          {/* Exercise mode selector (Mode A: Pareil/Différent | Mode B: Grave/Aigu) */}
          <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-3 space-y-2.5">
            <div className="grid grid-cols-2 p-1 rounded-xl bg-black/50 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => onExerciseModeChange('same-different')}
                className={`min-h-[38px] rounded-[9px] text-[13px] font-semibold transition-all select-none cursor-pointer ${
                  exerciseMode === 'same-different'
                    ? 'bg-[#0A84FF] text-white'
                    : 'text-white/55 hover:text-white/80'
                }`}
              >
                Pareil / Différent
              </button>
              <button
                type="button"
                onClick={() => onExerciseModeChange('pitch')}
                className={`min-h-[38px] rounded-[9px] text-[13px] font-semibold transition-all select-none cursor-pointer ${
                  exerciseMode === 'pitch'
                    ? 'bg-[#0A84FF] text-white'
                    : 'text-white/55 hover:text-white/80'
                }`}
              >
                Grave / Aigu
              </button>
            </div>

            <p className="text-[12px] text-white/60 px-1 leading-snug">
              {exerciseMode === 'same-different'
                ? 'Palier recommandé · Détectez si les 2 notes sont identiques (=) ou différentes (≠). Départ 12 st → 0,5 st.'
                : 'Mode directionnel · Identifiez si la note 2 est plus grave (↓) ou plus aiguë (↑). Départ 24 st → 0,25 st.'}
            </p>

            {/* Quick timbre switcher */}
            <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-white/60 pl-1">Timbre</span>
              <div className="flex items-center gap-1.5">
                {TIMBRE_PILLS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onTimbreChange(t.id);
                      audioEngine.setTimbre(t.id);
                    }}
                    className={`min-h-[32px] px-3 rounded-lg text-[12px] font-semibold transition-all select-none active:scale-95 cursor-pointer ${
                      timbre === t.id
                        ? 'bg-[#2C2C2E] text-white ring-1 ring-[#0A84FF]'
                        : 'bg-black/40 text-white/50'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <AudiogramChart profile={profile} includeWeak={includeWeak} ear={ear} compact />

          {/* Usable zone, include weak & records */}
          <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-medium text-white">
                  Inclure les fréquences « faibles »
                </p>
                <p className="text-[12px] text-white/50 tabular-nums">
                  {weakCount > 0
                    ? `${weakCount} fréquence${weakCount > 1 ? 's' : ''} faible${weakCount > 1 ? 's' : ''}`
                    : 'Aucune fréquence faible enregistrée'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeWeak}
                onClick={() => onToggleIncludeWeak(!includeWeak)}
                className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
                  includeWeak ? 'bg-[#30D158]' : 'bg-[#39393D]'
                }`}
              >
                <span
                  className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform duration-200 ${
                    includeWeak ? 'translate-x-[22px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>

            {canTrain && startSt !== null && (
              <div className="pt-2.5 border-t border-white/10 grid grid-cols-2 gap-2.5 tabular-nums">
                <div className="rounded-xl bg-[#2C2C2E]/60 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wider text-white/45">
                    Départ ({earLabel})
                  </p>
                  <p className="text-[17px] font-semibold text-white mt-0.5">
                    {formatSemitones(startSt)} st{' '}
                    <span className="text-[12px] text-white/50 font-normal">
                      ({formatPercent(semitonesToPercent(startSt))})
                    </span>
                  </p>
                </div>

                <div className="rounded-xl bg-[#2C2C2E]/60 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wider text-white/45">
                    Record ({earLabel})
                  </p>
                  {bestCurrent ? (
                    <p className={`text-[17px] font-semibold mt-0.5 ${earAccent}`}>
                      {formatSemitones(bestCurrent.bestSemitones)} st
                      {bestOther && (
                        <span className="text-[11px] text-white/45 font-normal ml-1.5">
                          vs {formatSemitones(bestOther.bestSemitones)} ({otherEar === 'right' ? 'D' : 'G'})
                        </span>
                      )}
                    </p>
                  ) : (
                    <p className="text-[14px] text-white/45 mt-1">—</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {!canTrain && (
            <div className="rounded-2xl bg-[#FF9F0A]/12 border border-[#FF9F0A]/30 p-4 space-y-1.5">
              <p className="text-[14px] font-semibold text-[#FF9F0A]">
                Profil oreille {earLabel} non défini
              </p>
              <p className="text-[13px] leading-snug text-white/75">
                Effectuez le scanner de l&apos;oreille {earLabel} afin de calibrer votre zone
                fréquentielle utile.
              </p>
            </div>
          )}

          {sessions.length > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="w-full min-h-[46px] rounded-2xl bg-[#1C1C1E] border border-white/10 px-4 flex items-center justify-between text-[14px] text-white/90 select-none active:scale-[0.98] transition-transform cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <HistoryIcon className="w-4 h-4 text-[#0A84FF]" />
                <span>Historique &amp; comparaison G/D</span>
              </span>
              <span className="flex items-center gap-1 text-[13px] text-white/50 tabular-nums">
                {sessions.length}
                <ChevronRightIcon className="w-4 h-4" />
              </span>
            </button>
          )}
        </div>

        {/* Bottom thumb zone */}
        <div className="pt-1">
          {canTrain ? (
            <button
              type="button"
              onClick={handleStartSession}
              className="w-full min-h-[60px] rounded-2xl bg-[#0A84FF] text-white font-semibold text-[17px] flex items-center justify-center gap-2.5 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
            >
              <PlayIcon className="w-5 h-5" />
              <span>
                Démarrer · {exerciseMode === 'same-different' ? 'Pareil / Diff.' : 'Grave / Aigu'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoScanner}
              className="w-full min-h-[60px] rounded-2xl bg-[#0A84FF] text-white font-semibold text-[17px] flex items-center justify-center gap-2 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
            >
              <span>Scanner l&apos;oreille {earLabel}</span>
              <ChevronRightIcon className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- SESSION SUMMARY SCREEN ---
  if (screen === 'summary' && lastSummary) {
    return (
      <div className="flex flex-col flex-1 justify-between gap-4">
        <div className="space-y-4 pt-2">
          <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#30D158]/20 text-[#30D158] mx-auto flex items-center justify-center">
              <CheckIcon className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[12px] font-medium uppercase tracking-wider text-white/50">
                Oreille {earLabel} ·{' '}
                {lastSummary.exerciseMode === 'same-different'
                  ? 'Pareil / Différent'
                  : 'Grave / Aigu'}
              </p>
              <h2 className="text-[26px] font-bold text-white mt-1">Session enregistrée</h2>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 tabular-nums">
              <div className="rounded-xl bg-[#2C2C2E]/70 p-3.5">
                <p className="text-[12px] text-white/50">Meilleur écart</p>
                <p className="text-[24px] font-bold text-[#30D158] mt-0.5">
                  {formatSemitones(lastSummary.bestSemitones)} st
                </p>
                <p className="text-[12px] text-white/55">
                  {formatPercent(lastSummary.bestPercent)}
                </p>
              </div>
              <div className="rounded-xl bg-[#2C2C2E]/70 p-3.5">
                <p className="text-[12px] text-white/50">Réussite</p>
                <p className="text-[24px] font-bold text-white mt-0.5">
                  {lastSummary.accuracyPct} %
                </p>
                <p className="text-[12px] text-white/55">
                  {lastSummary.correct} / {lastSummary.trials} essais
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenHistory}
            className="w-full min-h-[48px] rounded-2xl bg-[#1C1C1E] border border-white/10 px-4 flex items-center justify-between text-[15px] text-white/90 select-none active:scale-[0.98] transition-transform cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <HistoryIcon className="w-5 h-5 text-[#0A84FF]" />
              <span>Comparer Gauche / Droite</span>
            </span>
            <ChevronRightIcon className="w-4 h-4 text-white/50" />
          </button>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleStartSession}
            className="w-full min-h-[60px] rounded-2xl bg-[#0A84FF] text-white font-semibold text-[17px] select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            Nouvelle session
          </button>
          <button
            type="button"
            onClick={() => setScreen('ready')}
            className="w-full min-h-[50px] rounded-2xl bg-[#2C2C2E] border border-white/10 text-white/90 font-medium text-[15px] select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            Retour
          </button>
        </div>
      </div>
    );
  }

  // --- ACTIVE TRAINING SCREEN (Distraction-free focus layout) ---
  const isSameDiff = activeMode === 'same-different';
  const currentSt = isSameDiff
    ? (sameDiffTrial?.targetSemitones ?? SAME_DIFF_LADDER[sameDiffState.ladderIndex])
    : (pitchTrial?.semitones ?? SEMITONE_LADDER[pitchState.ladderIndex]);
  const currentPct = semitonesToPercent(currentSt);

  const trialsDone = isSameDiff ? sameDiffState.trials : pitchState.trials;
  const correctDone = isSameDiff ? sameDiffState.correct : pitchState.correct;
  const streakCount = isSameDiff
    ? sameDiffState.consecutiveCorrect
    : pitchState.consecutiveCorrect;
  const accuracyPct =
    trialsDone > 0 ? Math.round((correctDone / trialsDone) * 100) : null;

  const isErrorFeedback = feedback !== null && !feedback.isCorrect;
  const isCorrectFeedback = feedback !== null && feedback.isCorrect;
  const showVisualReveal = feedback !== null;

  const activeF1 = isSameDiff ? sameDiffTrial?.f1 : pitchTrial?.f1;
  const activeF2 = isSameDiff ? sameDiffTrial?.f2 : pitchTrial?.f2;
  const activeDir: PitchDirection | null = isSameDiff
    ? (sameDiffTrial?.direction ?? null)
    : (pitchTrial?.direction ?? null);
  const notesWereIdentical = isSameDiff && sameDiffTrial?.answer === 'same';

  const note1Offset = !showVisualReveal || notesWereIdentical ? 0 : activeDir === 'down' ? -22 : 22;
  const note2Offset = !showVisualReveal || notesWereIdentical ? 0 : activeDir === 'up' ? -22 : 22;

  return (
    <div className="flex flex-col flex-1 justify-between gap-4">
      {/* Ultra-minimal focus header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleFinishSession}
          className="min-h-[44px] px-3.5 rounded-full bg-[#1C1C1E] border border-white/10 text-[14px] font-medium text-white/85 active:scale-95 transition-transform select-none cursor-pointer"
        >
          Terminer
        </button>

        <div className="text-center tabular-nums">
          <p className="text-[12px] text-white/50">
            <span className={earAccent}>{ear === 'right' ? 'Droite' : 'Gauche'}</span>
            {' · '}Essai {trialsDone + (feedback ? 0 : 1)}
            {accuracyPct !== null ? ` · ${accuracyPct} %` : ''}
          </p>
          <p className="text-[15px] font-semibold text-white">
            Écart : {formatSemitones(currentSt)} st{' '}
            <span className="text-white/50 font-normal text-[13px]">
              ({formatPercent(currentPct)})
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenVolume}
          className="w-[44px] h-[44px] rounded-full bg-[#1C1C1E] border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-transform cursor-pointer"
          aria-label="Régler le volume interne"
        >
          <SlidersIcon className="w-5 h-5" />
        </button>
      </div>

      {/* Central listening & comparative feedback stage */}
      <div className="flex-1 flex flex-col justify-center">
        <div
          className={`rounded-3xl border p-6 transition-colors duration-200 ios-ease ${
            isCorrectFeedback
              ? 'bg-[#30D158]/10 border-[#30D158]/40'
              : isErrorFeedback
                ? 'bg-[#FF453A]/10 border-[#FF453A]/40'
                : 'bg-[#1C1C1E] border-white/10'
          }`}
        >
          {/* Prompt / Feedback headline */}
          <div className="text-center mb-6 min-h-[54px] flex flex-col justify-center">
            {feedback?.kind === 'same-different' ? (
              feedback.isCorrect ? (
                <>
                  <p className="text-[20px] font-bold text-[#30D158]">
                    {feedback.trial.answer === 'same'
                      ? 'Exact · Notes identiques (=)'
                      : `Exact · Différentes (≠ ${formatSemitones(feedback.trial.actualSemitones)} st)`}
                  </p>
                  <p className="text-[13px] text-white/65 mt-0.5 tabular-nums">
                    {feedback.trial.answer === 'same'
                      ? `${formatHz(feedback.trial.f1)} = ${formatHz(feedback.trial.f2)}`
                      : `${formatHz(feedback.trial.f1)} → ${formatHz(feedback.trial.f2)} (${formatPercent(semitonesToPercent(feedback.trial.actualSemitones))})`}
                    {feedback.steppedDown ? ' · Écart réduit !' : ''}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[19px] font-bold text-[#FF453A]">
                    {feedback.trial.answer === 'same'
                      ? 'Les 2 notes étaient identiques (=)'
                      : `Les notes étaient différentes (≠ ${formatSemitones(feedback.trial.actualSemitones)} st)`}
                  </p>
                  <p className="text-[13px] text-white/70 mt-0.5 tabular-nums">
                    {feedback.trial.answer === 'same'
                      ? `${formatHz(feedback.trial.f1)} = ${formatHz(feedback.trial.f2)} · Écart élargi d'un cran`
                      : `${formatHz(feedback.trial.f1)} → ${formatHz(feedback.trial.f2)} (${formatPercent(semitonesToPercent(feedback.trial.actualSemitones))}) · Écart élargi`}
                  </p>
                </>
              )
            ) : feedback?.kind === 'pitch' ? (
              feedback.isCorrect ? (
                <>
                  <p className="text-[20px] font-bold text-[#30D158]">
                    Exact · {feedback.trial.direction === 'up' ? 'Plus aigu ↑' : 'Plus grave ↓'}
                  </p>
                  <p className="text-[13px] text-white/65 mt-0.5 tabular-nums">
                    {feedback.steppedDown
                      ? '2 réussites · Écart réduit au prochain essai'
                      : `${formatHz(feedback.trial.f1)} → ${formatHz(feedback.trial.f2)}`}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[20px] font-bold text-[#FF453A]">
                    La note 2 était{' '}
                    {feedback.trial.direction === 'up' ? 'plus aiguë ↑' : 'plus grave ↓'}
                  </p>
                  <p className="text-[13px] text-white/70 mt-0.5 tabular-nums">
                    {formatHz(feedback.trial.f1)} → {formatHz(feedback.trial.f2)} · Écart élargi
                    d&apos;un cran
                  </p>
                </>
              )
            ) : (
              <>
                <p className="text-[19px] font-semibold text-white">
                  {isSameDiff ? 'Ces deux notes sont-elles…' : 'La note 2 est-elle…'}
                </p>
                <p className="text-[13px] text-white/55 mt-0.5">
                  {phase === 'note1'
                    ? 'Écoute de la note 1…'
                    : phase === 'gap'
                      ? 'Pause…'
                      : phase === 'note2'
                        ? 'Écoute de la note 2…'
                        : isSameDiff
                          ? 'Identiques (=) ou différentes (≠) ?'
                          : 'Plus grave ou plus aiguë que la note 1 ?'}
                </p>
              </>
            )}
          </div>

          {/* Comparative visual bars/dots */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 h-[132px] px-2">
            {/* Note 1 */}
            <div className="flex flex-col items-center h-full justify-between">
              <div className="relative flex-1 w-full flex items-center justify-center">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-[18px] tabular-nums transition-all duration-200 ios-ease ${
                    phase === 'note1'
                      ? 'bg-[#0A84FF] text-white shadow-[0_0_24px_rgba(10,132,255,0.65)]'
                      : showVisualReveal
                        ? 'bg-[#2C2C2E] text-white border border-white/15'
                        : 'bg-[#2C2C2E] text-white/75 border border-white/10'
                  }`}
                  style={{
                    transform: `translateY(${note1Offset}px)${phase === 'note1' ? ' scale(1.1)' : ''}`,
                  }}
                >
                  1
                </div>
              </div>
              <span className="text-[12px] text-white/55 tabular-nums">
                {showVisualReveal && activeF1 ? formatHz(activeF1) : 'Note 1'}
              </span>
            </div>

            {/* Center indicator */}
            <div className="flex flex-col items-center justify-center w-10">
              {showVisualReveal ? (
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-[18px] transition-all duration-200 ${
                    isCorrectFeedback
                      ? 'bg-[#30D158]/20 text-[#30D158]'
                      : phase === 'note2' || phase === 'gap'
                        ? 'bg-[#0A84FF] text-white scale-110'
                        : 'bg-[#FF453A]/20 text-[#FF453A]'
                  }`}
                >
                  {notesWereIdentical ? (
                    '='
                  ) : activeDir === 'up' ? (
                    <ArrowUpIcon className="w-5 h-5" />
                  ) : (
                    <ArrowDownIcon className="w-5 h-5" />
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-colors duration-150 ${
                      phase === 'gap' ? 'bg-[#0A84FF]' : 'bg-white/25'
                    }`}
                  />
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-colors duration-150 ${
                      phase === 'gap' ? 'bg-[#0A84FF]' : 'bg-white/25'
                    }`}
                  />
                </div>
              )}
            </div>

            {/* Note 2 */}
            <div className="flex flex-col items-center h-full justify-between">
              <div className="relative flex-1 w-full flex items-center justify-center">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-[18px] tabular-nums transition-all duration-200 ios-ease ${
                    phase === 'note2'
                      ? isCorrectFeedback
                        ? 'bg-[#30D158] text-black shadow-[0_0_24px_rgba(48,209,88,0.65)]'
                        : 'bg-[#0A84FF] text-white shadow-[0_0_24px_rgba(10,132,255,0.65)]'
                      : showVisualReveal
                        ? isCorrectFeedback
                          ? 'bg-[#30D158]/25 text-[#30D158] border border-[#30D158]/50'
                          : 'bg-[#0A84FF]/25 text-[#0A84FF] border border-[#0A84FF]/50'
                        : 'bg-[#2C2C2E] text-white/75 border border-white/10'
                  }`}
                  style={{
                    transform: `translateY(${note2Offset}px)${phase === 'note2' ? ' scale(1.1)' : ''}`,
                  }}
                >
                  2
                </div>
              </div>
              <span className="text-[12px] text-white/55 tabular-nums">
                {showVisualReveal && activeF2 ? formatHz(activeF2) : 'Note 2'}
              </span>
            </div>
          </div>

          {/* 2-down streak indicator */}
          <div className="mt-5 flex items-center justify-center gap-2">
            <span
              className={`h-2 w-8 rounded-full transition-colors duration-200 ${
                streakCount >= 1 ? 'bg-[#30D158]' : 'bg-white/15'
              }`}
            />
            <span
              className={`h-2 w-8 rounded-full transition-colors duration-200 ${
                feedback?.steppedDown ? 'bg-[#30D158]' : 'bg-white/15'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Bottom thumb zone */}
      {isErrorFeedback ? (
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleReplay}
            className="w-full min-h-[58px] rounded-2xl bg-[#0A84FF] text-white font-semibold text-[16px] flex items-center justify-center gap-2 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            <ReplayIcon className="w-5 h-5" />
            <span>Rejouer pour comparer</span>
          </button>

          <button
            type="button"
            onClick={handleContinueAfterFeedback}
            className="w-full min-h-[54px] rounded-2xl bg-[#2C2C2E] border border-white/10 text-white font-semibold text-[16px] flex items-center justify-center gap-1.5 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            <span>Essai suivant</span>
            <ChevronRightIcon className="w-4 h-4 text-white/60" />
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleReplay}
            disabled={isCorrectFeedback}
            className="w-full min-h-[50px] rounded-2xl bg-[#1C1C1E] border border-white/10 text-white/90 font-medium text-[15px] flex items-center justify-center gap-2 select-none active:scale-[0.97] transition-transform duration-100 disabled:opacity-40 cursor-pointer"
          >
            <ReplayIcon className="w-4 h-4 text-[#0A84FF]" />
            <span>Rejouer</span>
          </button>

          {isSameDiff ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleAnswerSameDiff('same')}
                disabled={feedback !== null}
                className="min-h-[78px] rounded-2xl bg-[#2C2C2E] border border-white/12 text-white font-semibold text-[17px] flex flex-col items-center justify-center gap-0.5 select-none active:scale-[0.97] transition-transform duration-100 disabled:opacity-40 cursor-pointer"
              >
                <span className="text-[24px] leading-none font-bold text-[#0A84FF]">=</span>
                <span>Pareil</span>
              </button>

              <button
                type="button"
                onClick={() => handleAnswerSameDiff('different')}
                disabled={feedback !== null}
                className="min-h-[78px] rounded-2xl bg-[#2C2C2E] border border-white/12 text-white font-semibold text-[17px] flex flex-col items-center justify-center gap-0.5 select-none active:scale-[0.97] transition-transform duration-100 disabled:opacity-40 cursor-pointer"
              >
                <span className="text-[24px] leading-none font-bold text-[#0A84FF]">≠</span>
                <span>Différent</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleAnswerPitch('down')}
                disabled={feedback !== null}
                className="min-h-[78px] rounded-2xl bg-[#2C2C2E] border border-white/12 text-white font-semibold text-[17px] flex flex-col items-center justify-center gap-1 select-none active:scale-[0.97] transition-transform duration-100 disabled:opacity-40 cursor-pointer"
              >
                <ArrowDownIcon className="w-6 h-6 text-[#0A84FF]" />
                <span>Plus grave</span>
              </button>

              <button
                type="button"
                onClick={() => handleAnswerPitch('up')}
                disabled={feedback !== null}
                className="min-h-[78px] rounded-2xl bg-[#2C2C2E] border border-white/12 text-white font-semibold text-[17px] flex flex-col items-center justify-center gap-1 select-none active:scale-[0.97] transition-transform duration-100 disabled:opacity-40 cursor-pointer"
              >
                <ArrowUpIcon className="w-6 h-6 text-[#0A84FF]" />
                <span>Plus aigu</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
