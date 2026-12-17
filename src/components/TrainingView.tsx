import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio/engine';
import type {
  FrequencyEntry,
  PitchDirection,
  PlaybackPhase,
  SessionRecord,
} from '../types';
import {
  SEMITONE_LADDER,
  applyTrialAnswer,
  computeUsableZone,
  createInitialStaircase,
  formatHz,
  formatPercent,
  formatSemitones,
  generateTrial,
  semitonesToPercent,
  type PitchTrial,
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

interface TrainingViewProps {
  profile: FrequencyEntry[];
  includeWeak: boolean;
  onToggleIncludeWeak: (value: boolean) => void;
  sessions: SessionRecord[];
  onSaveSession: (record: SessionRecord) => void;
  onGoScanner: () => void;
  onOpenVolume: () => void;
  onOpenHistory: () => void;
  onSessionActiveChange: (active: boolean) => void;
}

type SessionMode = 'ready' | 'active' | 'summary';

interface FeedbackState {
  isCorrect: boolean;
  userChoice: PitchDirection;
  trial: PitchTrial;
  steppedDown: boolean;
}

export function TrainingView({
  profile,
  includeWeak,
  onToggleIncludeWeak,
  sessions,
  onSaveSession,
  onGoScanner,
  onOpenVolume,
  onOpenHistory,
  onSessionActiveChange,
}: TrainingViewProps) {
  const zone = useMemo(
    () => computeUsableZone(profile, includeWeak),
    [profile, includeWeak]
  );

  const weakCount = useMemo(
    () => profile.filter((e) => e.status === 'faible').length,
    [profile]
  );

  const bestEverRecord = useMemo(() => {
    if (sessions.length === 0) return null;
    return sessions.reduce(
      (best, cur) => (cur.bestSemitones < best.bestSemitones ? cur : best),
      sessions[0]
    );
  }, [sessions]);

  const [mode, setMode] = useState<SessionMode>('ready');
  const [staircase, setStaircase] = useState<StaircaseState>(() =>
    createInitialStaircase(zone)
  );
  const [trial, setTrial] = useState<PitchTrial | null>(null);
  const [phase, setPhase] = useState<PlaybackPhase>('idle');
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [lastSummary, setLastSummary] = useState<SessionRecord | null>(null);

  const nextTrialTimerRef = useRef<number | null>(null);

  const clearNextTimer = useCallback(() => {
    if (nextTrialTimerRef.current !== null) {
      window.clearTimeout(nextTrialTimerRef.current);
      nextTrialTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    onSessionActiveChange(mode === 'active');
  }, [mode, onSessionActiveChange]);

  useEffect(() => {
    return () => {
      clearNextTimer();
      audioEngine.stopAll();
      onSessionActiveChange(false);
    };
  }, [clearNextTimer, onSessionActiveChange]);

  const playCurrentTrial = useCallback(async (t: PitchTrial) => {
    await audioEngine.playTonePair(t.f1, t.f2, {
      noteDurationMs: 480,
      gapMs: 400,
      onPhaseChange: (p) => setPhase(p),
    });
  }, []);

  const launchTrial = useCallback(
    (stateForTrial: StaircaseState) => {
      clearNextTimer();
      const semitones = SEMITONE_LADDER[stateForTrial.ladderIndex];
      const nextTrial = generateTrial(zone, semitones, stateForTrial.recentDirections);
      setTrial(nextTrial);
      setFeedback(null);
      void playCurrentTrial(nextTrial);
    },
    [clearNextTimer, playCurrentTrial, zone]
  );

  const handleStartSession = () => {
    if (zone.eligibleFreqs.length === 0) return;
    const initial = createInitialStaircase(zone);
    setStaircase(initial);
    setLastSummary(null);
    setMode('active');
    launchTrial(initial);
  };

  const handleAnswer = (choice: PitchDirection) => {
    if (!trial || feedback) return;

    audioEngine.stopAll();
    setPhase('idle');

    const isCorrect = choice === trial.direction;
    const prevIndex = staircase.ladderIndex;
    const nextState = applyTrialAnswer(staircase, trial, isCorrect);
    const steppedDown = nextState.ladderIndex > prevIndex;

    setStaircase(nextState);
    setFeedback({
      isCorrect,
      userChoice: choice,
      trial,
      steppedDown,
    });

    // On correct answer, auto-advance smoothly after 950 ms; on error, stay on comparative feedback
    if (isCorrect) {
      nextTrialTimerRef.current = window.setTimeout(() => {
        launchTrial(nextState);
      }, 950);
    }
  };

  const handleContinueAfterFeedback = () => {
    launchTrial(staircase);
  };

  const handleReplay = () => {
    if (!trial) return;
    void playCurrentTrial(trial);
  };

  const handleFinishSession = () => {
    clearNextTimer();
    audioEngine.stopAll();
    setPhase('idle');

    if (staircase.trials > 0) {
      const bestSt =
        staircase.bestSemitones ?? SEMITONE_LADDER[staircase.ladderIndex];
      const record: SessionRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: new Date().toISOString(),
        trials: staircase.trials,
        correct: staircase.correct,
        accuracyPct: Math.round((staircase.correct / staircase.trials) * 100),
        bestSemitones: bestSt,
        bestPercent: Number(semitonesToPercent(bestSt).toFixed(2)),
      };
      onSaveSession(record);
      setLastSummary(record);
      setMode('summary');
    } else {
      setMode('ready');
    }
  };

  // --- READY / PRE-SESSION SCREEN ---
  if (mode === 'ready') {
    const canTrain = zone.eligibleFreqs.length > 0;
    const startSt = canTrain
      ? SEMITONE_LADDER[createInitialStaircase(zone).ladderIndex]
      : null;

    return (
      <div className="flex flex-col flex-1 justify-between gap-4">
        <div className="space-y-3.5">
          <AudiogramChart profile={profile} includeWeak={includeWeak} compact />

          {/* Usable zone & options card */}
          <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[15px] font-medium text-white">
                  Inclure les fréquences « faibles »
                </p>
                <p className="text-[12px] text-white/50 tabular-nums">
                  {weakCount > 0
                    ? `${weakCount} fréquence${weakCount > 1 ? 's' : ''} marquée${weakCount > 1 ? 's' : ''} faible`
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
              <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-3 tabular-nums">
                <div className="rounded-xl bg-[#2C2C2E]/60 px-3.5 py-2.5">
                  <p className="text-[11px] uppercase tracking-wider text-white/45">
                    Écart de départ
                  </p>
                  <p className="text-[18px] font-semibold text-white mt-0.5">
                    {formatSemitones(startSt)} st
                  </p>
                  <p className="text-[12px] text-white/50">
                    {formatPercent(semitonesToPercent(startSt))}
                  </p>
                </div>

                <div className="rounded-xl bg-[#2C2C2E]/60 px-3.5 py-2.5">
                  <p className="text-[11px] uppercase tracking-wider text-white/45">
                    Meilleur écart
                  </p>
                  {bestEverRecord ? (
                    <>
                      <p className="text-[18px] font-semibold text-[#30D158] mt-0.5">
                        {formatSemitones(bestEverRecord.bestSemitones)} st
                      </p>
                      <p className="text-[12px] text-white/50">
                        {formatPercent(bestEverRecord.bestPercent)}
                      </p>
                    </>
                  ) : (
                    <p className="text-[14px] text-white/45 mt-1.5">—</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {!canTrain && (
            <div className="rounded-2xl bg-[#FF9F0A]/12 border border-[#FF9F0A]/30 p-4 space-y-2">
              <p className="text-[15px] font-semibold text-[#FF9F0A]">
                Zone fréquentielle non définie
              </p>
              <p className="text-[13px] leading-snug text-white/75">
                Effectuez d&apos;abord le scanner de fréquences afin que l&apos;entraînement
                utilise uniquement les sons audibles par votre oreille gauche.
              </p>
            </div>
          )}

          {sessions.length > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="w-full min-h-[48px] rounded-2xl bg-[#1C1C1E] border border-white/10 px-4 flex items-center justify-between text-[15px] text-white/90 select-none active:scale-[0.98] transition-transform cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <HistoryIcon className="w-5 h-5 text-[#0A84FF]" />
                <span>Historique des sessions</span>
              </span>
              <span className="flex items-center gap-1 text-[14px] text-white/50 tabular-nums">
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
              <span>Démarrer l&apos;entraînement</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoScanner}
              className="w-full min-h-[60px] rounded-2xl bg-[#0A84FF] text-white font-semibold text-[17px] flex items-center justify-center gap-2 select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
            >
              <span>Lancer le scanner</span>
              <ChevronRightIcon className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- SESSION SUMMARY SCREEN ---
  if (mode === 'summary' && lastSummary) {
    return (
      <div className="flex flex-col flex-1 justify-between gap-4">
        <div className="space-y-4 pt-2">
          <div className="rounded-2xl bg-[#1C1C1E] border border-white/10 p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#30D158]/20 text-[#30D158] mx-auto flex items-center justify-center">
              <CheckIcon className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[13px] font-medium uppercase tracking-wider text-white/50">
                Session enregistrée
              </p>
              <h2 className="text-[26px] font-bold text-white mt-1">Bien joué !</h2>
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
              <span>Voir l&apos;historique</span>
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
            onClick={() => setMode('ready')}
            className="w-full min-h-[50px] rounded-2xl bg-[#2C2C2E] border border-white/10 text-white/90 font-medium text-[15px] select-none active:scale-[0.97] transition-transform duration-100 cursor-pointer"
          >
            Retour
          </button>
        </div>
      </div>
    );
  }

  // --- ACTIVE TRAINING SCREEN (Distraction-free focus layout) ---
  const currentSemitones = trial
    ? trial.semitones
    : SEMITONE_LADDER[staircase.ladderIndex];
  const currentPct = semitonesToPercent(currentSemitones);
  const accuracyPct =
    staircase.trials > 0
      ? Math.round((staircase.correct / staircase.trials) * 100)
      : null;

  const isErrorFeedback = feedback !== null && !feedback.isCorrect;
  const isCorrectFeedback = feedback !== null && feedback.isCorrect;
  const showDirectionVisual = feedback !== null;

  const note1Up = trial?.direction === 'down'; // If going down, note 1 is higher
  const note2Up = trial?.direction === 'up'; // If going up, note 2 is higher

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
            Essai {staircase.trials + (feedback ? 0 : 1)}
            {accuracyPct !== null ? ` · ${accuracyPct} %` : ''}
          </p>
          <p className="text-[15px] font-semibold text-white">
            {formatSemitones(currentSemitones)} st{' '}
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

      {/* Central listening & comparative pitch stage */}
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
          {/* Status / Prompt headline */}
          <div className="text-center mb-6 min-h-[48px] flex flex-col justify-center">
            {isCorrectFeedback ? (
              <>
                <p className="text-[20px] font-bold text-[#30D158]">
                  Exact · {trial?.direction === 'up' ? 'Plus aigu ↑' : 'Plus grave ↓'}
                </p>
                <p className="text-[13px] text-white/65 mt-0.5 tabular-nums">
                  {feedback.steppedDown
                    ? '2 réussites · Écart réduit au prochain essai'
                    : `${formatHz(feedback.trial.f1)} → ${formatHz(feedback.trial.f2)}`}
                </p>
              </>
            ) : isErrorFeedback ? (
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
            ) : (
              <>
                <p className="text-[19px] font-semibold text-white">
                  La note 2 est-elle…
                </p>
                <p className="text-[13px] text-white/55 mt-0.5">
                  {phase === 'note1'
                    ? 'Écoute de la note 1…'
                    : phase === 'gap'
                      ? 'Pause…'
                      : phase === 'note2'
                        ? 'Écoute de la note 2…'
                        : 'Plus grave ou plus aiguë que la note 1 ?'}
                </p>
              </>
            )}
          </div>

          {/* Pitch bars / dots visual (Neutral while guessing, comparative height on feedback) */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 h-[132px] px-2">
            {/* Note 1 Column */}
            <div className="flex flex-col items-center h-full justify-between">
              <div className="relative flex-1 w-full flex items-center justify-center">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-[18px] tabular-nums transition-all duration-200 ios-ease ${
                    phase === 'note1'
                      ? 'bg-[#0A84FF] text-white scale-110 shadow-[0_0_24px_rgba(10,132,255,0.65)]'
                      : showDirectionVisual
                        ? 'bg-[#2C2C2E] text-white border border-white/15'
                        : 'bg-[#2C2C2E] text-white/75 border border-white/10'
                  }`}
                  style={{
                    transform: showDirectionVisual
                      ? `translateY(${note1Up ? '-22px' : '22px'})${phase === 'note1' ? ' scale(1.1)' : ''}`
                      : phase === 'note1'
                        ? 'scale(1.1)'
                        : undefined,
                  }}
                >
                  1
                </div>
              </div>
              <span className="text-[12px] text-white/55 tabular-nums">
                {showDirectionVisual && trial ? formatHz(trial.f1) : 'Note 1'}
              </span>
            </div>

            {/* Center direction connector */}
            <div className="flex flex-col items-center justify-center w-10">
              {showDirectionVisual && trial ? (
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 ${
                    isCorrectFeedback
                      ? 'bg-[#30D158]/20 text-[#30D158]'
                      : phase === 'note2' || phase === 'gap'
                        ? 'bg-[#0A84FF] text-white scale-110'
                        : 'bg-[#FF453A]/20 text-[#FF453A]'
                  }`}
                >
                  {trial.direction === 'up' ? (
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

            {/* Note 2 Column */}
            <div className="flex flex-col items-center h-full justify-between">
              <div className="relative flex-1 w-full flex items-center justify-center">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-[18px] tabular-nums transition-all duration-200 ios-ease ${
                    phase === 'note2'
                      ? isCorrectFeedback
                        ? 'bg-[#30D158] text-black scale-110 shadow-[0_0_24px_rgba(48,209,88,0.65)]'
                        : 'bg-[#0A84FF] text-white scale-110 shadow-[0_0_24px_rgba(10,132,255,0.65)]'
                      : showDirectionVisual
                        ? isCorrectFeedback
                          ? 'bg-[#30D158]/25 text-[#30D158] border border-[#30D158]/50'
                          : 'bg-[#0A84FF]/25 text-[#0A84FF] border border-[#0A84FF]/50'
                        : 'bg-[#2C2C2E] text-white/75 border border-white/10'
                  }`}
                  style={{
                    transform: showDirectionVisual
                      ? `translateY(${note2Up ? '-22px' : '22px'})${phase === 'note2' ? ' scale(1.1)' : ''}`
                      : phase === 'note2'
                        ? 'scale(1.1)'
                        : undefined,
                  }}
                >
                  2
                </div>
              </div>
              <span className="text-[12px] text-white/55 tabular-nums">
                {showDirectionVisual && trial ? formatHz(trial.f2) : 'Note 2'}
              </span>
            </div>
          </div>

          {/* 2-down streak indicator */}
          <div className="mt-5 flex items-center justify-center gap-2">
            <span
              className={`h-2 w-8 rounded-full transition-colors duration-200 ${
                staircase.consecutiveCorrect >= 1 ? 'bg-[#30D158]' : 'bg-white/15'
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

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleAnswer('down')}
              disabled={feedback !== null}
              className="min-h-[78px] rounded-2xl bg-[#2C2C2E] border border-white/12 text-white font-semibold text-[17px] flex flex-col items-center justify-center gap-1 select-none active:scale-[0.97] transition-transform duration-100 disabled:opacity-40 cursor-pointer"
            >
              <ArrowDownIcon className="w-6 h-6 text-[#0A84FF]" />
              <span>Plus grave</span>
            </button>

            <button
              type="button"
              onClick={() => handleAnswer('up')}
              disabled={feedback !== null}
              className="min-h-[78px] rounded-2xl bg-[#2C2C2E] border border-white/12 text-white font-semibold text-[17px] flex flex-col items-center justify-center gap-1 select-none active:scale-[0.97] transition-transform duration-100 disabled:opacity-40 cursor-pointer"
            >
              <ArrowUpIcon className="w-6 h-6 text-[#0A84FF]" />
              <span>Plus aigu</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
