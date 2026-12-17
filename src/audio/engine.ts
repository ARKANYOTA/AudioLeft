import type { PlaybackPhase } from '../types';

/**
 * Safe peak gain scaling to protect hearing aid input from digital clipping
 * even when the user increases the internal slider toward 1.0.
 */
const SAFETY_HEADROOM = 0.72;
const RAMP_SECONDS = 0.016; // 16 ms linear attack/release envelope (anti-click / anti-larsen)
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
  osc: OscillatorNode;
  gain: GainNode;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Strictly monaural (left channel only, StereoPannerNode pan = -1) Web Audio engine
 * tailored for iOS Safari + hearing aid rehabilitation.
 */
class LeftAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private leftPanner: StereoPannerNode | null = null;
  private userGain: number = DEFAULT_GAIN;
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
      const leftPanner = ctx.createStereoPanner();

      // Strict stereo isolation: left channel only (-1)
      leftPanner.channelCount = 2;
      leftPanner.channelCountMode = 'explicit';
      leftPanner.pan.value = -1;
      leftPanner.pan.setValueAtTime(-1, ctx.currentTime);

      masterGain.gain.setValueAtTime(this.effectiveGain(), ctx.currentTime);

      // Signal graph: voice -> masterGain -> leftPanner (pan = -1) -> destination
      masterGain.connect(leftPanner);
      leftPanner.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.leftPanner = leftPanner;
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    // Play a 1-sample silent buffer routed through leftPanner to reliably prime iOS hardware audio
    if (!this.unlocked && this.leftPanner) {
      try {
        const buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.leftPanner);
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
   * Schedules a single pure sine tone with mandatory 16 ms linear attack and release ramps.
   * Always routes through masterGain -> leftPanner (pan = -1) -> destination.
   */
  private scheduleSine(
    freqHz: number,
    startTime: number,
    durationSec: number,
    amplitude = 1.0
  ): ActiveVoice | null {
    if (!this.ctx || !this.masterGain || !this.leftPanner) {
      return null;
    }

    // Enforce left pan invariant on every scheduled tone
    if (this.leftPanner.pan.value !== -1) {
      this.leftPanner.pan.setValueAtTime(-1, startTime);
    }

    const safeDuration = Math.max(durationSec, RAMP_SECONDS * 2 + 0.02);
    const endTime = startTime + safeDuration;
    const peakGain = clamp(amplitude, 0.01, 1.0);

    const osc = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz, startTime);

    // Smooth anti-click envelope (16 ms linear attack & release)
    noteGain.gain.setValueAtTime(0, startTime);
    noteGain.gain.linearRampToValueAtTime(peakGain, startTime + RAMP_SECONDS);
    noteGain.gain.setValueAtTime(peakGain, endTime - RAMP_SECONDS);
    noteGain.gain.linearRampToValueAtTime(0, endTime);

    osc.connect(noteGain);
    noteGain.connect(this.masterGain);

    const voice: ActiveVoice = { osc, gain: noteGain };
    this.activeVoices.add(voice);

    osc.onended = () => {
      this.activeVoices.delete(voice);
      try {
        osc.disconnect();
        noteGain.disconnect();
      } catch {
        // Already disconnected
      }
    };

    osc.start(startTime);
    osc.stop(endTime + 0.01);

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
        voice.osc.stop(now + RAMP_SECONDS + 0.01);
      } catch {
        // Voice may already have stopped
      }
    }
  }

  /**
   * Plays a gentle pulsed 500 Hz sine wave loop in the left ear for calibration.
   */
  public async startCalibrationLoop(onPulse?: (pulsing: boolean) => void): Promise<boolean> {
    const ok = await this.unlock();
    if (!ok || !this.ctx) return false;

    this.stopAll();
    this.calibrationActive = true;

    const pulseDurationSec = 0.42;
    const cycleMs = 900;

    const triggerPulse = () => {
      if (!this.calibrationActive || !this.ctx) return;
      const now = this.ctx.currentTime + 0.01;
      this.scheduleSine(500, now, pulseDurationSec, 0.9);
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
   * Plays a single pure tone at the given frequency (used by the Frequency Scanner).
   */
  public async playTone(
    freqHz: number,
    options?: {
      durationMs?: number;
      amplitude?: number;
      onEnded?: () => void;
    }
  ): Promise<boolean> {
    const ok = await this.unlock();
    if (!ok || !this.ctx) return false;

    this.stopAll();

    const durationMs = options?.durationMs ?? 650;
    const amplitude = options?.amplitude ?? 0.95;
    const startTime = this.ctx.currentTime + 0.015;

    this.scheduleSine(freqHz, startTime, durationMs / 1000, amplitude);

    if (options?.onEnded) {
      this.scheduleTimer(() => {
        options.onEnded?.();
      }, durationMs + 30);
    }

    return true;
  }

  /**
   * Plays a pair of tones (f1 -> 400 ms pause -> f2) for pitch discrimination training.
   */
  public async playTonePair(
    f1: number,
    f2: number,
    options?: {
      noteDurationMs?: number;
      gapMs?: number;
      onPhaseChange?: (phase: PlaybackPhase) => void;
    }
  ): Promise<boolean> {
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

    this.scheduleSine(f1, t1, noteSec, 0.95);
    this.scheduleSine(f2, t2, noteSec, 0.95);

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

export const audioEngine = new LeftAudioEngine();
