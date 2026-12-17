import { useCallback, useEffect, useMemo, useState } from 'react';
import { audioEngine } from './audio/engine';
import { CalibrationV2View } from './components/CalibrationV2View';
import { CalibrationView } from './components/CalibrationView';
import { ScannerV2View } from './components/ScannerV2View';
import { ScannerView } from './components/ScannerView';
import { HistorySheet, V2HistorySheet, VolumeSheet } from './components/Sheets';
import { TrainingV2View } from './components/TrainingV2View';
import { TrainingView } from './components/TrainingView';
import { VersionSheet } from './components/VersionSheet';
import {
  appendSessionRecord,
  loadPersistedState,
  savePersistedState,
  upsertFrequencyStatus,
} from './storage/persistence';
import { computeUsableZone } from './training/staircase';
import type {
  AppTab,
  AppVersion,
  EarSide,
  ExerciseMode,
  FrequencyHz,
  FrequencyStatus,
  PersistedState,
  SessionRecord,
  TimbreType,
  V2SessionRecord,
} from './types';

const TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'calibration', label: 'Calibrage' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'training', label: 'Entraînement' },
];

function resolveVersionFromPath(pathname: string): AppVersion {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/v1') return 'v1';
  return 'v2';
}

export function App() {
  const [version, setVersion] = useState<AppVersion>(() =>
    typeof window !== 'undefined' ? resolveVersionFromPath(window.location.pathname) : 'v2'
  );
  const [state, setState] = useState<PersistedState>(() => loadPersistedState());
  const [activeTab, setActiveTab] = useState<AppTab>('calibration');
  const [trainingActive, setTrainingActive] = useState(false);
  const [volumeSheetOpen, setVolumeSheetOpen] = useState(false);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [versionSheetOpen, setVersionSheetOpen] = useState(false);

  // Listen to browser back / forward navigation across /, /v1, /v2
  useEffect(() => {
    const onPopState = () => {
      audioEngine.stopAll();
      setTrainingActive(false);
      setVersion(resolveVersionFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep audio engine parameters & localStorage synced; enforce strict v1 invariants on /v1
  useEffect(() => {
    audioEngine.setGain(state.gain);
    if (version === 'v1') {
      audioEngine.setEar('left');
      audioEngine.setTimbre('sine');
    } else {
      audioEngine.setEar(state.ear);
      audioEngine.setTimbre(state.timbre);
    }
    savePersistedState(state);
  }, [state, version]);

  const activeEar: EarSide = version === 'v1' ? 'left' : state.ear;
  const activeTimbre: TimbreType = version === 'v1' ? 'sine' : state.timbre;
  const activeProfile = activeEar === 'right' ? state.profileRight : state.profile;

  const usableZone = useMemo(
    () => computeUsableZone(activeProfile, state.includeWeak),
    [activeProfile, state.includeWeak]
  );

  const handleSelectVersion = (nextVersion: AppVersion) => {
    if (nextVersion === version) return;
    audioEngine.stopAll();
    if (nextVersion === 'v1') {
      audioEngine.setEar('left');
      audioEngine.setTimbre('sine');
    } else {
      audioEngine.setEar(state.ear);
      audioEngine.setTimbre(state.timbre);
    }
    setTrainingActive(false);
    setHistorySheetOpen(false);
    setVolumeSheetOpen(false);
    setActiveTab('calibration');
    setVersion(nextVersion);

    const targetPath = nextVersion === 'v1' ? '/v1' : '/v2';
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({ version: nextVersion }, '', targetPath);
    }
  };

  const handleTabChange = (nextTab: AppTab) => {
    if (nextTab === activeTab) return;
    audioEngine.stopAll();
    setTrainingActive(false);
    setActiveTab(nextTab);
  };

  const handleGainChange = useCallback((gain: number) => {
    setState((prev) => ({ ...prev, gain }));
  }, []);

  const handleEarChange = useCallback((ear: EarSide) => {
    audioEngine.setEar(ear);
    setState((prev) => ({ ...prev, ear }));
  }, []);

  const handleTimbreChange = useCallback((timbre: TimbreType) => {
    audioEngine.setTimbre(timbre);
    setState((prev) => ({ ...prev, timbre }));
  }, []);

  const handleExerciseModeChange = useCallback((exerciseMode: ExerciseMode) => {
    setState((prev) => ({ ...prev, exerciseMode }));
  }, []);

  // Left ear profile is shared seamlessly between v1 and v2
  const handleUpdateLeftFreqStatus = useCallback(
    (freq: FrequencyHz, status: FrequencyStatus) => {
      setState((prev) => ({
        ...prev,
        profile: upsertFrequencyStatus(prev.profile, freq, status),
      }));
    },
    []
  );

  const handleResetLeftProfile = useCallback(() => {
    setState((prev) => ({ ...prev, profile: [] }));
  }, []);

  const handleUpdateActiveEarFreqStatus = useCallback(
    (freq: FrequencyHz, status: FrequencyStatus) => {
      setState((prev) => {
        if (prev.ear === 'right') {
          return {
            ...prev,
            profileRight: upsertFrequencyStatus(prev.profileRight, freq, status),
          };
        }
        return {
          ...prev,
          profile: upsertFrequencyStatus(prev.profile, freq, status),
        };
      });
    },
    []
  );

  const handleResetActiveEarProfile = useCallback(() => {
    setState((prev) =>
      prev.ear === 'right' ? { ...prev, profileRight: [] } : { ...prev, profile: [] }
    );
  }, []);

  const handleToggleIncludeWeak = useCallback((includeWeak: boolean) => {
    setState((prev) => ({ ...prev, includeWeak }));
  }, []);

  const handleSaveV1Session = useCallback((record: SessionRecord) => {
    setState((prev) => ({
      ...prev,
      sessions: appendSessionRecord(prev.sessions, record),
    }));
  }, []);

  const handleSaveV2Session = useCallback((record: V2SessionRecord) => {
    setState((prev) => ({
      ...prev,
      v2Sessions: appendSessionRecord(prev.v2Sessions, record),
    }));
  }, []);

  return (
    <div className="min-h-[100dvh] w-full bg-black text-white flex flex-col items-center">
      <div className="w-full max-w-md min-h-[100dvh] flex flex-col px-4 safe-top safe-bottom">
        {/* Minimal header + Version Selector + Ear toggle (hidden during active exercise for focus) */}
        {!trainingActive && (
          <header className="pb-3.5 space-y-3 shrink-0">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold ${
                    activeEar === 'right'
                      ? 'bg-[#30D158]/20 text-[#30D158]'
                      : 'bg-[#0A84FF]/20 text-[#0A84FF]'
                  }`}
                >
                  {activeEar === 'right' ? 'D' : 'G'}
                </span>
                <h1 className="text-[19px] font-bold tracking-tight text-white truncate">
                  AudioLeft
                </h1>
                <button
                  type="button"
                  onClick={() => setVersionSheetOpen(true)}
                  className="inline-flex items-center gap-1 min-h-[28px] px-2.5 rounded-full bg-[#1C1C1E] border border-white/12 text-[12px] font-semibold text-white/80 active:scale-95 transition-transform select-none cursor-pointer"
                  aria-label={`Version actuelle ${version}, ouvrir le sélecteur de version`}
                >
                  <span>{version}</span>
                  <span className="text-[10px] text-white/45" aria-hidden="true">
                    ▾
                  </span>
                </button>
              </div>

              {version === 'v1' ? (
                <span className="text-[12px] font-medium text-white/45 px-2.5 py-1 rounded-full bg-[#1C1C1E] border border-white/10 shrink-0">
                  Archive · G
                </span>
              ) : (
                <div
                  className="inline-flex p-0.5 rounded-full bg-[#1C1C1E] border border-white/10 shrink-0"
                  role="group"
                  aria-label="Sélection d'oreille"
                >
                  <button
                    type="button"
                    onClick={() => handleEarChange('left')}
                    className={`min-h-[28px] px-2.5 rounded-full text-[12px] font-semibold transition-all select-none cursor-pointer ${
                      state.ear === 'left'
                        ? 'bg-[#0A84FF] text-white'
                        : 'text-white/50'
                    }`}
                  >
                    G
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEarChange('right')}
                    className={`min-h-[28px] px-2.5 rounded-full text-[12px] font-semibold transition-all select-none cursor-pointer ${
                      state.ear === 'right'
                        ? 'bg-[#30D158] text-black'
                        : 'text-white/50'
                    }`}
                  >
                    D
                  </button>
                </div>
              )}
            </div>

            <nav
              className="grid grid-cols-3 p-1 rounded-xl bg-[#1C1C1E] border border-white/10"
              aria-label="Modules AudioLeft"
            >
              {TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    aria-current={selected ? 'page' : undefined}
                    className={`min-h-[36px] rounded-[10px] text-[13px] font-semibold transition-all duration-150 ios-ease select-none cursor-pointer ${
                      selected
                        ? 'bg-[#2C2C2E] text-white shadow-sm'
                        : 'text-white/55 hover:text-white/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </header>
        )}

        <main className="flex-1 flex flex-col">
          {version === 'v1' ? (
            <>
              {activeTab === 'calibration' && (
                <CalibrationView
                  gain={state.gain}
                  onGainChange={handleGainChange}
                  hasUsableProfile={usableZone.eligibleFreqs.length > 0}
                  onGoScanner={() => handleTabChange('scanner')}
                  onGoTraining={() => handleTabChange('training')}
                />
              )}

              {activeTab === 'scanner' && (
                <ScannerView
                  profile={state.profile}
                  includeWeak={state.includeWeak}
                  onUpdateStatus={handleUpdateLeftFreqStatus}
                  onResetProfile={handleResetLeftProfile}
                  onGoTraining={() => handleTabChange('training')}
                />
              )}

              {activeTab === 'training' && (
                <TrainingView
                  profile={state.profile}
                  includeWeak={state.includeWeak}
                  onToggleIncludeWeak={handleToggleIncludeWeak}
                  sessions={state.sessions}
                  onSaveSession={handleSaveV1Session}
                  onGoScanner={() => handleTabChange('scanner')}
                  onOpenVolume={() => setVolumeSheetOpen(true)}
                  onOpenHistory={() => setHistorySheetOpen(true)}
                  onSessionActiveChange={setTrainingActive}
                />
              )}
            </>
          ) : (
            <>
              {activeTab === 'calibration' && (
                <CalibrationV2View
                  gain={state.gain}
                  ear={state.ear}
                  timbre={state.timbre}
                  onGainChange={handleGainChange}
                  onEarChange={handleEarChange}
                  onTimbreChange={handleTimbreChange}
                  hasUsableProfile={usableZone.eligibleFreqs.length > 0}
                  onGoScanner={() => handleTabChange('scanner')}
                  onGoTraining={() => handleTabChange('training')}
                />
              )}

              {activeTab === 'scanner' && (
                <ScannerV2View
                  ear={state.ear}
                  profile={activeProfile}
                  includeWeak={state.includeWeak}
                  onEarChange={handleEarChange}
                  onUpdateStatus={handleUpdateActiveEarFreqStatus}
                  onResetProfile={handleResetActiveEarProfile}
                  onGoTraining={() => handleTabChange('training')}
                />
              )}

              {activeTab === 'training' && (
                <TrainingV2View
                  ear={state.ear}
                  timbre={state.timbre}
                  exerciseMode={state.exerciseMode}
                  profile={activeProfile}
                  includeWeak={state.includeWeak}
                  sessions={state.v2Sessions}
                  onTimbreChange={handleTimbreChange}
                  onExerciseModeChange={handleExerciseModeChange}
                  onToggleIncludeWeak={handleToggleIncludeWeak}
                  onSaveSession={handleSaveV2Session}
                  onGoScanner={() => handleTabChange('scanner')}
                  onOpenVolume={() => setVolumeSheetOpen(true)}
                  onOpenHistory={() => setHistorySheetOpen(true)}
                  onSessionActiveChange={setTrainingActive}
                />
              )}
            </>
          )}
        </main>
      </div>

      <VersionSheet
        open={versionSheetOpen}
        currentVersion={version}
        onSelectVersion={handleSelectVersion}
        onClose={() => setVersionSheetOpen(false)}
      />

      <VolumeSheet
        open={volumeSheetOpen}
        gain={state.gain}
        ear={activeEar}
        timbre={activeTimbre}
        onGainChange={handleGainChange}
        onClose={() => setVolumeSheetOpen(false)}
      />

      {version === 'v1' ? (
        <HistorySheet
          open={historySheetOpen}
          sessions={state.sessions}
          onClose={() => setHistorySheetOpen(false)}
        />
      ) : (
        <V2HistorySheet
          open={historySheetOpen}
          initialEar={state.ear}
          sessions={state.v2Sessions}
          onClose={() => setHistorySheetOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
