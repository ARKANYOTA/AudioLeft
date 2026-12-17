import { useCallback, useEffect, useMemo, useState } from 'react';
import { audioEngine } from './audio/engine';
import { CalibrationView } from './components/CalibrationView';
import { ScannerView } from './components/ScannerView';
import { HistorySheet, VolumeSheet } from './components/Sheets';
import { TrainingView } from './components/TrainingView';
import {
  appendSessionRecord,
  loadPersistedState,
  savePersistedState,
  upsertFrequencyStatus,
} from './storage/persistence';
import { computeUsableZone } from './training/staircase';
import type {
  AppTab,
  FrequencyHz,
  FrequencyStatus,
  PersistedState,
  SessionRecord,
} from './types';

const TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'calibration', label: 'Calibrage' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'training', label: 'Entraînement' },
];

export function App() {
  const [state, setState] = useState<PersistedState>(() => loadPersistedState());
  const [activeTab, setActiveTab] = useState<AppTab>('calibration');
  const [trainingActive, setTrainingActive] = useState(false);
  const [volumeSheetOpen, setVolumeSheetOpen] = useState(false);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);

  // Sync persisted gain to audio engine on mount and persist any state change
  useEffect(() => {
    audioEngine.setGain(state.gain);
    savePersistedState(state);
  }, [state]);

  const usableZone = useMemo(
    () => computeUsableZone(state.profile, state.includeWeak),
    [state.profile, state.includeWeak]
  );

  const handleTabChange = (nextTab: AppTab) => {
    if (nextTab === activeTab) return;
    audioEngine.stopAll();
    setTrainingActive(false);
    setActiveTab(nextTab);
  };

  const handleGainChange = useCallback((gain: number) => {
    setState((prev) => ({ ...prev, gain }));
  }, []);

  const handleUpdateFreqStatus = useCallback(
    (freq: FrequencyHz, status: FrequencyStatus) => {
      setState((prev) => ({
        ...prev,
        profile: upsertFrequencyStatus(prev.profile, freq, status),
      }));
    },
    []
  );

  const handleResetProfile = useCallback(() => {
    setState((prev) => ({ ...prev, profile: [] }));
  }, []);

  const handleToggleIncludeWeak = useCallback((includeWeak: boolean) => {
    setState((prev) => ({ ...prev, includeWeak }));
  }, []);

  const handleSaveSession = useCallback((record: SessionRecord) => {
    setState((prev) => ({
      ...prev,
      sessions: appendSessionRecord(prev.sessions, record),
    }));
  }, []);

  return (
    <div className="min-h-[100dvh] w-full bg-black text-white flex flex-col items-center">
      <div className="w-full max-w-md min-h-[100dvh] flex flex-col px-4 safe-top safe-bottom">
        {/* Minimal header + iOS Segmented Control (hidden during active exercise for focus) */}
        {!trainingActive && (
          <header className="pb-4 space-y-3 shrink-0">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#0A84FF]/20 text-[#0A84FF] text-[12px] font-bold">
                  G
                </span>
                <h1 className="text-[20px] font-bold tracking-tight text-white">
                  AudioLeft
                </h1>
              </div>
              <span className="text-[12px] font-medium text-white/45 px-2.5 py-1 rounded-full bg-[#1C1C1E] border border-white/10">
                Gauche seul
              </span>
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
              onUpdateStatus={handleUpdateFreqStatus}
              onResetProfile={handleResetProfile}
              onGoTraining={() => handleTabChange('training')}
            />
          )}

          {activeTab === 'training' && (
            <TrainingView
              profile={state.profile}
              includeWeak={state.includeWeak}
              onToggleIncludeWeak={handleToggleIncludeWeak}
              sessions={state.sessions}
              onSaveSession={handleSaveSession}
              onGoScanner={() => handleTabChange('scanner')}
              onOpenVolume={() => setVolumeSheetOpen(true)}
              onOpenHistory={() => setHistorySheetOpen(true)}
              onSessionActiveChange={setTrainingActive}
            />
          )}
        </main>
      </div>

      <VolumeSheet
        open={volumeSheetOpen}
        gain={state.gain}
        onGainChange={handleGainChange}
        onClose={() => setVolumeSheetOpen(false)}
      />

      <HistorySheet
        open={historySheetOpen}
        sessions={state.sessions}
        onClose={() => setHistorySheetOpen(false)}
      />
    </div>
  );
}

export default App;
