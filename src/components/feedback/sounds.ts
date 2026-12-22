"use client";

/**
 * Short, soft UI sounds made with the Web Audio API (no audio files, nothing
 * to license). playSound() stays silent when sounds are muted, the tab is
 * hidden, or the same sound just played.
 *
 *   notify: a soft two-note chime for a new notification
 *   done:   a subtle tick when a ticket is marked done
 */
export type SoundKind = "notify" | "done";

export const SOUND_STORAGE_KEY = "workloop:sounds";
const MIN_GAP_MS: Record<SoundKind, number> = { notify: 1500, done: 250 };

/**
 * Pure: are sounds on? A per-device choice ("on" / "off" in localStorage) wins;
 * otherwise the person's profile preference (default on).
 */
export function soundsEnabled(local: string | null | undefined, profileSounds: boolean | undefined): boolean {
  if (local === "off") return false;
  if (local === "on") return true;
  return profileSounds !== false;
}

/** Pure: should this sound play right now? */
export function shouldPlay(o: { enabled: boolean; visibility: string | undefined; lastAt: number | undefined; now: number; kind: SoundKind }): boolean {
  if (!o.enabled) return false;
  if (o.visibility !== undefined && o.visibility !== "visible") return false;
  if (o.lastAt !== undefined && o.now - o.lastAt < MIN_GAP_MS[o.kind]) return false;
  return true;
}

let profileSounds: boolean | undefined;
/** Set by the live provider from the person's saved preferences. */
export function setProfileSounds(v: boolean | undefined) {
  profileSounds = v;
}

export function getLocalSoundSetting(): "on" | "off" | null {
  try {
    const v = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return v === "on" || v === "off" ? v : null;
  } catch {
    return null;
  }
}

export function setLocalSoundSetting(on: boolean) {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
}

export function isSoundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return soundsEnabled(getLocalSoundSetting(), profileSounds);
}

/* ------------------------------------------------------------------ audio */

let ctx: AudioContext | null = null;
let primed = false;
const lastPlayed: Partial<Record<SoundKind, number>> = {};

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** Browsers start audio only after a user gesture: unlock it on the first click or key press. */
export function primeAudio() {
  if (primed || typeof window === "undefined") return;
  primed = true;
  const unlock = () => {
    if (isSoundEnabled()) audio();
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

/** One soft bell-like note: sine with a quiet octave partial and a quick exponential decay. */
function note(ac: AudioContext, out: AudioNode, freq: number, start: number, dur: number, peak: number) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  g.connect(out);
  const o1 = ac.createOscillator();
  o1.type = "sine";
  o1.frequency.setValueAtTime(freq, start);
  o1.connect(g);
  const g2 = ac.createGain();
  g2.gain.value = 0.18;
  g2.connect(g);
  const o2 = ac.createOscillator();
  o2.type = "sine";
  o2.frequency.setValueAtTime(freq * 2, start);
  o2.connect(g2);
  for (const o of [o1, o2]) {
    o.start(start);
    o.stop(start + dur + 0.05);
  }
}

function render(ac: AudioContext, kind: SoundKind) {
  const t = ac.currentTime + 0.01;
  const master = ac.createGain();
  master.gain.value = 0.9;
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 5200;
  master.connect(lp).connect(ac.destination);
  if (kind === "notify") {
    // A5 -> E6, gentle and short
    note(ac, master, 880, t, 0.45, 0.05);
    note(ac, master, 1318.5, t + 0.11, 0.6, 0.045);
  } else {
    // a soft "tick": very short high pluck with a lower body
    note(ac, master, 1568, t, 0.12, 0.04);
    note(ac, master, 784, t, 0.16, 0.025);
  }
}

export function playSound(kind: SoundKind) {
  if (typeof document === "undefined") return;
  const now = Date.now();
  if (!shouldPlay({ enabled: isSoundEnabled(), visibility: document.visibilityState, lastAt: lastPlayed[kind], now, kind })) return;
  const ac = audio();
  if (!ac || ac.state !== "running") return; // not unlocked by a gesture yet
  lastPlayed[kind] = now;
  try {
    render(ac, kind);
  } catch {
    /* audio is decoration only */
  }
}

/** Preview from the settings page (a click, so audio can start). Ignores the mute setting. */
export function previewSound(kind: SoundKind) {
  const ac = audio();
  if (!ac) return;
  const go = () => {
    try {
      render(ac, kind);
    } catch {
      /* ignore */
    }
  };
  if (ac.state === "running") go();
  else void ac.resume().then(go, () => {});
}
