import meowHappyUrl from "../assets/sounds/meow-happy.ogg";
import meowSoftUrl from "../assets/sounds/meow-soft.ogg";
import catPurrUrl from "../assets/sounds/cat-purr.ogg";

export type CatSoundKind = "remind" | "happy" | "drag" | "sit";

let lastPlayedAt = 0;
let activeAudio: HTMLAudioElement | null = null;
let purrAudio: HTMLAudioElement | null = null;
let masterVolume = 0.8;

const SOUND_PRESETS: Record<
  CatSoundKind,
  { src: string; volume: number; rate: number }
> = {
  // meow-soft.ogg is naturally louder than meow-happy.ogg, so its base gain is scaled down to match
  remind: { src: meowSoftUrl, volume: 0.28, rate: 1.0 },
  happy: { src: meowHappyUrl, volume: 0.6, rate: 1.06 },
  drag: { src: meowHappyUrl, volume: 0.5, rate: 1.2 },
  sit: { src: meowSoftUrl, volume: 0.2, rate: 1.05 },
};

const PURR_BASE_VOLUME = 0.25;

export function setCatMasterVolume(percent: number): void {
  const clamped = Math.max(0, Math.min(100, percent));
  masterVolume = clamped / 100;
  if (purrAudio) {
    purrAudio.volume = Math.min(1, PURR_BASE_VOLUME * masterVolume);
  }
}

/**
 * Plays real recorded cat meow audio samples (CC0) with mood-specific pitch & volume.
 */
export async function playCatSound(kind: CatSoundKind): Promise<void> {
  if (masterVolume <= 0) return;
  const nowMs = Date.now();
  if (nowMs - lastPlayedAt < 400) return;
  lastPlayedAt = nowMs;

  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    }
    const preset = SOUND_PRESETS[kind];
    const audio = new Audio(preset.src);
    audio.volume = Math.min(1, preset.volume * masterVolume);
    audio.playbackRate = preset.rate;
    activeAudio = audio;
    await audio.play();
  } catch {
    // Ignore autoplay or audio device errors
  }
}

export async function startPurrSound(): Promise<void> {
  if (masterVolume <= 0) return;
  try {
    if (!purrAudio) {
      purrAudio = new Audio(catPurrUrl);
      purrAudio.loop = true;
    }
    purrAudio.volume = Math.min(1, PURR_BASE_VOLUME * masterVolume);
    if (purrAudio.paused) {
      purrAudio.currentTime = 0;
      await purrAudio.play();
    }
  } catch {
    // Ignore autoplay or audio device errors
  }
}

export function stopPurrSound(): void {
  if (purrAudio) {
    purrAudio.pause();
    purrAudio.currentTime = 0;
  }
}
