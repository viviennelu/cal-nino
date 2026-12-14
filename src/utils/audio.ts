import { CardSoundConfig, SoundProfileId } from '../types/simulation';
import { unlockSharedVideoElement } from './sharedVideo';

let sharedAudioCtx: AudioContext | null = null;
let mediaElementUnlocked = false;
const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks the shared Web Audio context and HTML media autoplay on a direct user gesture
 * (e.g. Start Simulation, Resume, Participant Display, Unmute, or Preview Sound).
 */
export async function unlockAudioContext(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  // Unlock the single persistent <video> element inside the same user gesture (critical for iPadOS/iOS Safari)
  unlockSharedVideoElement();

  if (!mediaElementUnlocked) {
    try {
      const primer = new Audio(SILENT_WAV_DATA_URL);
      primer.volume = 0.01;
      primer.muted = false;
      const playPromise = primer.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            mediaElementUnlocked = true;
            primer.pause();
          })
          .catch(() => {});
      }
    } catch {
      // Ignore primer errors
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }

  // Play a 1-sample silent buffer to firmly unlock iOS/Safari Web Audio output
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore buffer errors
  }

  return ctx.state === 'running';
}

function playTone(
  ctx: AudioContext,
  masterGain: GainNode,
  opts: {
    freq: number;
    startOffset: number;
    duration: number;
    type?: OscillatorType;
    peak?: number;
    attack?: number;
    release?: number;
    detune?: number;
  }
) {
  const now = ctx.currentTime + opts.startOffset;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.detune) {
    osc.detune.setValueAtTime(opts.detune, now);
  }

  const peak = opts.peak ?? 0.3;
  const attack = Math.min(opts.attack ?? 0.02, opts.duration * 0.3);
  const release = Math.min(opts.release ?? 0.08, opts.duration * 0.5);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peak, now + attack);
  env.gain.setValueAtTime(peak, Math.max(now + attack, now + opts.duration - release));
  env.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  osc.connect(env);
  env.connect(masterGain);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

function playBuiltInProfile(
  profile: Exclude<SoundProfileId, 'custom'>,
  volume: number
): number | null {
  const ctx = getAudioContext();
  if (!ctx) return null;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const master = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = profile === 'objective_chime' || profile === 'subtle_pulse' ? 3200 : 2100;

  const clampedVol = Math.max(0, Math.min(1, volume));
  master.gain.setValueAtTime(clampedVol * 0.55, ctx.currentTime);
  filter.connect(master);
  master.connect(ctx.destination);

  // Route tones through the gentle lowpass filter so alerts stay professional and non-harsh
  const dest = filter as unknown as GainNode;

  switch (profile) {
    case 'weather_warning': {
      // Restrained dual-tone emergency-style alert pulse (~1.05s)
      playTone(ctx, dest, { freq: 520, startOffset: 0, duration: 0.42, type: 'triangle', peak: 0.45 });
      playTone(ctx, dest, { freq: 650, startOffset: 0, duration: 0.42, type: 'sine', peak: 0.3 });
      playTone(ctx, dest, { freq: 520, startOffset: 0.54, duration: 0.48, type: 'triangle', peak: 0.48 });
      playTone(ctx, dest, { freq: 650, startOffset: 0.54, duration: 0.48, type: 'sine', peak: 0.32 });
      return 1080;
    }
    case 'critical_alert': {
      // Urgent three-pulse harmonic tone (~1.0s)
      for (const offset of [0, 0.36, 0.72]) {
        playTone(ctx, dest, { freq: 660, startOffset: offset, duration: 0.24, type: 'triangle', peak: 0.5 });
        playTone(ctx, dest, { freq: 880, startOffset: offset, duration: 0.24, type: 'sine', peak: 0.32 });
      }
      return 1020;
    }
    case 'breaking_news': {
      // Brief restrained broadcast-style three-note sting (~0.85s)
      playTone(ctx, dest, { freq: 392, startOffset: 0, duration: 0.19, type: 'triangle', peak: 0.45 });
      playTone(ctx, dest, { freq: 523.25, startOffset: 0.16, duration: 0.21, type: 'triangle', peak: 0.48 });
      playTone(ctx, dest, { freq: 659.25, startOffset: 0.33, duration: 0.48, type: 'triangle', peak: 0.52, release: 0.28 });
      playTone(ctx, dest, { freq: 329.63, startOffset: 0.33, duration: 0.48, type: 'sine', peak: 0.25, release: 0.28 });
      return 870;
    }
    case 'objective_chime': {
      // Short, subtle task chime (~0.5s)
      playTone(ctx, dest, { freq: 587.33, startOffset: 0, duration: 0.16, type: 'sine', peak: 0.36 });
      playTone(ctx, dest, { freq: 880, startOffset: 0.12, duration: 0.38, type: 'sine', peak: 0.28, release: 0.26 });
      return 550;
    }
    case 'subtle_pulse': {
      // Soft single informational ping (~0.32s)
      playTone(ctx, dest, { freq: 523.25, startOffset: 0, duration: 0.32, type: 'sine', peak: 0.3, release: 0.22 });
      return 370;
    }
  }
}

export async function playNotificationSound(
  sound: CardSoundConfig | undefined,
  options?: { globalMute?: boolean; force?: boolean }
): Promise<'played' | 'muted' | 'disabled' | 'blocked'> {
  if (!sound || !sound.enabled) return 'disabled';
  if (options?.globalMute && !options?.force) return 'muted';

  const volume = Math.max(0, Math.min(1, sound.volume ?? 0.6));
  if (volume <= 0) return 'muted';

  if (sound.profile === 'custom' && sound.customUrl?.trim()) {
    try {
      const audio = new Audio(sound.customUrl);
      audio.volume = volume;
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const safetyTimer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        }, 10000);
        const cleanup = () => {
          window.clearTimeout(safetyTimer);
          audio.removeEventListener('ended', onEnded);
          audio.removeEventListener('error', onError);
        };
        const onEnded = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        };
        const onError = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('Audio playback failed'));
        };
        audio.addEventListener('ended', onEnded, { once: true });
        audio.addEventListener('error', onError, { once: true });
        audio.play().catch((err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        });
      });
      return 'played';
    } catch {
      return 'blocked';
    }
  }

  const profile: Exclude<SoundProfileId, 'custom'> =
    sound.profile === 'custom' ? 'subtle_pulse' : sound.profile;

  try {
    const durationMs = playBuiltInProfile(profile, volume);
    if (durationMs === null) return 'blocked';
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, durationMs);
    });
    return 'played';
  } catch {
    return 'blocked';
  }
}
