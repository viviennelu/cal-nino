const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let sharedVideoEl: HTMLVideoElement | null = null;
let sharedVideoHost: HTMLDivElement | null = null;
let sharedVideoUnlocked = false;
let currentOwnerId: string | null = null;
let loadedCardKey: string | null = null;

function ensureParkingHost(): HTMLDivElement {
  if (sharedVideoHost && sharedVideoHost.isConnected) {
    return sharedVideoHost;
  }
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.width = '1px';
  host.style.height = '1px';
  host.style.left = '-9999px';
  host.style.top = '-9999px';
  host.style.opacity = '0';
  host.style.pointerEvents = 'none';
  host.style.overflow = 'hidden';
  document.body.appendChild(host);
  sharedVideoHost = host;
  return host;
}

/**
 * Returns a single persistent <video> element reused across all alert/objective cards.
 * On iPadOS/iOS Safari, media autoplay permission is granted PER element, so keeping
 * and unlocking one persistent element lets later scheduled alerts autoplay with sound.
 */
export function getSharedVideoElement(): HTMLVideoElement | null {
  if (typeof document === 'undefined') return null;

  if (!sharedVideoEl) {
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.muted = false;
    video.defaultMuted = false;
    video.volume = 1;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', 'true');
    video.className = 'aspect-video w-full bg-black object-contain block';
    ensureParkingHost().appendChild(video);
    sharedVideoEl = video;
  }

  return sharedVideoEl;
}

/**
 * Unlocks the persistent <video> element directly inside a user gesture
 * (touch, click, Start Simulation, Resume, or Participant Display).
 */
export function unlockSharedVideoElement(): void {
  if (typeof document === 'undefined') return;
  if (sharedVideoUnlocked || currentOwnerId !== null) return;

  const video = getSharedVideoElement();
  if (!video) return;

  try {
    video.dataset.primer = 'true';
    video.src = SILENT_WAV_DATA_URL;
    video.muted = false;
    video.defaultMuted = false;
    video.volume = 1;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          sharedVideoUnlocked = true;
          // Only pause if a real card has not already claimed the element
          if (video.dataset.primer === 'true' && currentOwnerId === null) {
            video.pause();
            video.currentTime = 0;
          }
        })
        .catch(() => {
          // Will retry on next user touch/click gesture
        });
    }
  } catch {
    // Ignore primer errors
  }
}

export function isSharedVideoUnlocked(): boolean {
  return sharedVideoUnlocked;
}

/**
 * Attaches the persistent unlocked <video> element into a card's container element
 * and loads the requested media URL if it differs from what is currently loaded.
 */
export function claimSharedVideoElement(
  ownerId: string,
  container: HTMLElement,
  cardKey: string,
  mediaUrl: string
): HTMLVideoElement | null {
  const video = getSharedVideoElement();
  if (!video) return null;

  currentOwnerId = ownerId;

  if (video.parentElement !== container) {
    container.appendChild(video);
  }

  const wasPrimer = video.dataset.primer === 'true';
  if (wasPrimer) {
    delete video.dataset.primer;
  }

  if (wasPrimer || loadedCardKey !== cardKey) {
    loadedCardKey = cardKey;
    video.src = mediaUrl;
    video.muted = false;
    video.defaultMuted = false;
    video.volume = 1;
    video.currentTime = 0;
  }

  return video;
}

/**
 * Parks the persistent <video> element offscreen when its owning card unmounts,
 * without destroying it so iPadOS/iOS Safari preserves its unlocked playback state.
 */
export function releaseSharedVideoElement(ownerId: string): void {
  if (!sharedVideoEl) return;
  if (currentOwnerId !== ownerId) return;

  currentOwnerId = null;
  try {
    sharedVideoEl.pause();
  } catch {
    // Ignore pause errors
  }
  ensureParkingHost().appendChild(sharedVideoEl);
}

/**
 * Attempts to start unmuted playback on the shared <video> element if owned by ownerId.
 */
export function playSharedVideoUnmuted(
  ownerId: string,
  onBlocked?: () => void,
  onPlaying?: () => void
): void {
  const video = sharedVideoEl;
  if (!video || currentOwnerId !== ownerId) return;
  if (video.dataset.primer === 'true') return;

  video.muted = false;
  video.defaultMuted = false;
  video.volume = 1;

  if (video.ended) return;

  if (video.paused) {
    const playPromise = video.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          sharedVideoUnlocked = true;
          onPlaying?.();
        })
        .catch((err) => {
          if (err?.name === 'NotAllowedError') {
            onBlocked?.();
          }
        });
    }
  }
}

export function pauseSharedVideoIfOwned(ownerId: string): void {
  const video = sharedVideoEl;
  if (!video || currentOwnerId !== ownerId) return;
  try {
    video.pause();
  } catch {
    // Ignore pause errors
  }
}

export function resetSharedVideoState(): void {
  loadedCardKey = null;
  if (sharedVideoEl) {
    try {
      sharedVideoEl.pause();
      sharedVideoEl.currentTime = 0;
    } catch {
      // Ignore
    }
  }
}
