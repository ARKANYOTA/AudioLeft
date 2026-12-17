import type { EarSide, PlaybackPhase, TimbreType } from '../types';

/**
 * Safe peak gain scaling to protect hearing aid input from digital clipping
 * even when the user increases the internal slider toward 1.0.
 */
const SAFETY_HEADROOM = 0.72;
const RAMP_SECONDS = 0.016; // 16 ms linear attack/release envelope (anti-click / anti-larsen)
const PIANO_ATTACK_SECONDS = 0.012; // 12 ms linear attack (inside 10–20 ms anti-click spec)
const PIANO_RELEASE_SECONDS = 0.018; // 18 ms linear release
const DEFAULT_GAIN = 0.5;
const MIN_GAIN = 0.05;
const MAX_GAIN = 1.0;

interface AudioSessionLike {
  type: string;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: AudioSessionLike;
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface ActiveVoice {
  oscillators: OscillatorNode[];
  gain: GainNode;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function earToPan(ear: EarSide): -1 | 1 {
  return ear === 'right' ? 1 : -1;
}

/**
 * Strictly channel-isolated Web Audio engine tailored for iOS Safari + hearing aid rehabilitation.
 * Every signal passes through StereoPannerNode (pan = -1 for left ear, pan = 1 for right ear).
 */
class MonauralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private panner: StereoPannerNode | null = null;
  private userGain: number = DEFAULT_GAIN;
  private currentEar: EarSide = 'left';
  private currentTimbre: TimbreType = 'sine';
  private unlocked = false;

  private activeVoices = new Set<ActiveVoice>();
  private pendingTimers = new Set<number>();
  private calibrationTimer: number | null = null;
  private calibrationActive = false;

  /**
   * Configures iOS Safari AudioSession to 'playback' so Web Audio bypasses the mute switch
   * on supported iOS versions. Fails silently on browsers without navigator.audioSession.
   */
  private configureIosAudioSession(): void {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as NavigatorWithAudioSession;
    if ('audioSession' in nav && nav.audioSession) {
      try {
        nav.audioSession.type = 'playback';
      } catch {
        // Silent fallback when browser restricts audioSession mutation
      }
    }
  }

  /**
   * Must ONLY be called inside an explicit user gesture (click / tap).
   */
  public async unlock(): Promise<boolean> {
    this.configureIosAudioSession();

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
      if (!AudioCtx) {
        return false;
      }

      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      const panner = ctx.createStereoPanner();

      const panVal = earToPan(this.currentEar);
      panner.channelCount = 2;
      panner.channelCountMode = 'explicit';
      panner.pan.value = panVal;
      panner.pan.setValueAtTime(panVal, ctx.currentTime);

      masterGain.gain.setValueAtTime(this.effectiveGain(), ctx.currentTime);

      // Signal graph: voice(s) -> noteGain -> masterGain -> panner (-1 or +1) -> destination
      masterGain.connect(panner);
      panner.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.panner = panner;
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    // Play a 1-sample silent buffer routed through panner to reliably prime iOS hardware audio
    if (!this.unlocked && this.panner) {
      try {
        const buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.panner);
        src.start(0);
      } catch {
        // Non-fatal
      }
    }

    this.unlocked = this.ctx.state === 'running';
    return this.unlocked;
  }

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
  }

  public getGain(): number {
    return this.userGain;
  }

  public setGain(value: number): void {
    this.userGain = clamp(value, MIN_GAIN, MAX_GAIN);
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(this.effectiveGain(), now + RAMP_SECONDS);
    }
  }

  public getEar(): EarSide {
    return this.currentEar;
  }

  public setEar(ear: EarSide): void {
    this.currentEar = ear;
    if (this.ctx && this.panner) {
      const panVal = earToPan(ear);
      this.panner.pan.cancelScheduledValues(this.ctx.currentTime);
      this.panner.pan.value = panVal;
      this.panner.pan.setValueAtTime(panVal, this.ctx.currentTime);
    }
  }

  public getTimbre(): TimbreType {
    return this.currentTimbre;
  }

  public setTimbre(timbre: TimbreType): void {
    this.currentTimbre = timbre;
  }

  private effectiveGain(): number {
    return this.userGain * SAFETY_HEADROOM;
  }

  private scheduleTimer(fn: () => void, delayMs: number): number {
    const id = window.setTimeout(() => {
      this.pendingTimers.delete(id);
      fn();
    }, delayMs);
    this.pendingTimers.add(id);
    return id;
  }

  private clearAllTimers(): void {
    for (const id of this.pendingTimers) {
      window.clearTimeout(id);
    }
    this.pendingTimers.clear();
  }

  /**
   * Schedules a single note with the chosen timbre and mandatory 10–20 ms anti-click ramps.
   * Always routes through masterGain -> panner (pan = -1 left | +1 right) -> destination.
   */
  private scheduleVoice(
    freqHz: number,
    startTime: number,
    durationSec: number,
    amplitude = 1.0,
    timbre: TimbreType = this.currentTimbre,
    ear: EarSide = this.currentEar
  ): ActiveVoice | null {
    if (!this.ctx || !this.masterGain || !this.panner) {
      return null;
    }

    // Enforce strict stereo channel pan invariant before every scheduled note
    const expectedPan = earToPan(ear);
    if (this.panner.pan.value !== expectedPan) {
      this.panner.pan.value = expectedPan;
      this.panner.pan.setValueAtTime(expectedPan, startTime);
    }

    const safeDuration = Math.max(durationSec, RAMP_SECONDS * 2 + 0.03);
    const endTime = startTime + safeDuration;
    const peakGain = clamp(amplitude, 0.01, 1.0);

    const noteGain = this.ctx.createGain();
    noteGain.connect(this.masterGain);

    const oscillators: OscillatorNode[] = [];
    const partialGains: GainNode[] = [];

    if (timbre === 'piano') {
      // Synthetic piano: fundamental + 2 attenuated harmonics (2x, 3x) with slightly percussive envelope
      const nyquistGuard = this.ctx.sampleRate * 0.45;
      const partials: Array<{ mult: number; weight: number }> = [
        { mult: 1, weight: 0.62 },
        { mult: 2, weight: 0.26 },
        { mult: 3, weight: 0.12 },
      ];

      for (const part of partials) {
        const partialFreq = freqHz * part.mult;
        if (partialFreq >= nyquistGuard) continue;

        const osc = this.ctx.createOscillator();
        const pGain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(partialFreq, startTime);
        pGain.gain.setValueAtTime(part.weight, startTime);

        osc.connect(pGain);
        pGain.connect(noteGain);
        oscillators.push(osc);
        partialGains.push(pGain);
      }

      // Percussive yet click-free envelope: 12 ms linear attack, soft decay, 18 ms linear release
      const attackEnd = startTime + PIANO_ATTACK_SECONDS;
      const releaseStart = Math.max(attackEnd + 0.01, endTime - PIANO_RELEASE_SECONDS);
      const decayTarget = peakGain * 0.44;

      noteGain.gain.setValueAtTime(0, startTime);
      noteGain.gain.linearRampToValueAtTime(peakGain, attackEnd);
      noteGain.gain.linearRampToValueAtTime(decayTarget, releaseStart);
      noteGain.gain.linearRampToValueAtTime(0, endTime);
    } else {
      // 'sine' (Pur) or 'triangle' (Riche)
      const osc = this.ctx.createOscillator();
      osc.type = timbre;
      osc.frequency.setValueAtTime(freqHz, startTime);
      osc.connect(noteGain);
      oscillators.push(osc);

      // Gentle amplitude trim for triangle to match perceived loudness with sine
      const timbrePeak = timbre === 'triangle' ? peakGain * 0.94 : peakGain;

      // Smooth anti-click envelope (16 ms linear attack & release)
      noteGain.gain.setValueAtTime(0, startTime);
      noteGain.gain.linearRampToValueAtTime(timbrePeak, startTime + RAMP_SECONDS);
      noteGain.gain.setValueAtTime(timbrePeak, endTime - RAMP_SECONDS);
      noteGain.gain.linearRampToValueAtTime(0, endTime);
    }

    const voice: ActiveVoice = { oscillators, gain: noteGain };
    this.activeVoices.add(voice);

    let endedCount = 0;
    const totalOsc = oscillators.length;
    for (const osc of oscillators) {
      osc.onended = () => {
        endedCount += 1;
        if (endedCount >= totalOsc) {
          this.activeVoices.delete(voice);
          try {
            for (const o of oscillators) o.disconnect();
            for (const g of partialGains) g.disconnect();
            noteGain.disconnect();
          } catch {
            // Already disconnected
          }
        }
      };
      osc.start(startTime);
      osc.stop(endTime + 0.015);
    }

    return voice;
  }

  /**
   * Smoothly fades out and stops all currently active tones & pending sequences without clicks.
   */
  public stopAll(): void {
    this.stopCalibrationLoop();
    this.clearAllTimers();

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    for (const voice of Array.from(this.activeVoices)) {
      try {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
        voice.gain.gain.linearRampToValueAtTime(0, now + RAMP_SECONDS);
        for (const osc of voice.oscillators) {
          osc.stop(now + RAMP_SECONDS + 0.01);
        }
      } catch {
        // Voice may already have stopped
      }
    }
  }

  /**
   * Plays a gentle pulsed 500 Hz tone loop in the active ear using the active timbre for calibration.
   */
  public async startCalibrationLoop(
    onPulse?: (pulsing: boolean) => void,
    options?: { ear?: EarSide; timbre?: TimbreType }
  ): Promise<boolean> {
    if (options?.ear) this.setEar(options.ear);
    if (options?.timbre) this.setTimbre(options.timbre);

    const ok = await this.unlock();
    if (!ok || !this.ctx) return false;

    this.stopAll();
    this.calibrationActive = true;

    const pulseDurationSec = 0.44;
    const cycleMs = 900;

    const triggerPulse = () => {
      if (!this.calibrationActive || !this.ctx) return;
      const now = this.ctx.currentTime + 0.01;
      // Always reads currentEar & currentTimbre live so toggling during calibration works instantly
      this.scheduleVoice(500, now, pulseDurationSec, 0.9, this.currentTimbre, this.currentEar);
      onPulse?.(true);
      this.scheduleTimer(() => {
        if (this.calibrationActive) {
          onPulse?.(false);
        }
      }, pulseDurationSec * 1000);
    };

    triggerPulse();
    this.calibrationTimer = window.setInterval(triggerPulse, cycleMs);
    return true;
  }

  public stopCalibrationLoop(): void {
    this.calibrationActive = false;
    if (this.calibrationTimer !== null) {
      window.clearInterval(this.calibrationTimer);
      this.calibrationTimer = null;
    }
  }

  public isCalibrationRunning(): boolean {
    return this.calibrationActive;
  }

  /**
   * Plays a single tone at the given frequency (used by the Frequency Scanner and quick test).
   */
  public async playTone(
    freqHz: number,
    options?: {
      durationMs?: number;
      amplitude?: number;
      ear?: EarSide;
      timbre?: TimbreType;
      onEnded?: () => void;
    }
  ): Promise<boolean> {
    const ear = options?.ear ?? this.currentEar;
    const timbre = options?.timbre ?? this.currentTimbre;
    if (options?.ear) this.setEar(options.ear);

    const ok = await this.unlock();
    if (!ok || !this.ctx) return false;

    this.stopAll();

    const durationMs = options?.durationMs ?? 650;
    const amplitude = options?.amplitude ?? 0.95;
    const startTime = this.ctx.currentTime + 0.015;

    this.scheduleVoice(freqHz, startTime, durationMs / 1000, amplitude, timbre, ear);

    if (options?.onEnded) {
      this.scheduleTimer(() => {
        options.onEnded?.();
      }, durationMs + 30);
    }

    return true;
  }

  /**
   * Plays a pair of tones (f1 -> 400 ms pause -> f2) for pitch or same/different training.
   */
  public async playTonePair(
    f1: number,
    f2: number,
    options?: {
      noteDurationMs?: number;
      gapMs?: number;
      ear?: EarSide;
      timbre?: TimbreType;
      onPhaseChange?: (phase: PlaybackPhase) => void;
    }
  ): Promise<boolean> {
    const ear = options?.ear ?? this.currentEar;
    const timbre = options?.timbre ?? this.currentTimbre;
    if (options?.ear) this.setEar(options.ear);

    const ok = await this.unlock();
    if (!ok || !this.ctx) return false;

    this.stopAll();

    const noteDurationMs = options?.noteDurationMs ?? 480;
    const gapMs = options?.gapMs ?? 400;

    const noteSec = noteDurationMs / 1000;
    const gapSec = gapMs / 1000;
    const leadSec = 0.02;

    const t1 = this.ctx.currentTime + leadSec;
    const t2 = t1 + noteSec + gapSec;

    this.scheduleVoice(f1, t1, noteSec, 0.95, timbre, ear);
    this.scheduleVoice(f2, t2, noteSec, 0.95, timbre, ear);

    const onPhase = options?.onPhaseChange;
    if (onPhase) {
      onPhase('note1');
      this.scheduleTimer(() => onPhase('gap'), leadSec * 1000 + noteDurationMs);
      this.scheduleTimer(() => onPhase('note2'), leadSec * 1000 + noteDurationMs + gapMs);
      this.scheduleTimer(
        () => onPhase('idle'),
        leadSec * 1000 + noteDurationMs + gapMs + noteDurationMs + 30
      );
    }

    return true;
  }
}

export const audioEngine = new MonauralAudioEngine();
