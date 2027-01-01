// js/display.js — Fullscreen + Auto-Rotate Landscape (Mobile & PC)
export function isMobileLike() {
  return window.matchMedia('(pointer: coarse)').matches;
}

export function isFullscreenActive() {
  return Boolean(
    document.fullscreenElement ||
    document.webkitFullscreenElement
  );
}

export async function enterImmersiveMode({ lockLandscape = true } = {}) {
  const root = document.documentElement;
  const req = root.requestFullscreen || root.webkitRequestFullscreen;

  // 1. Masuk fullscreen dulu (syarat wajib orientation.lock di Chrome Android)
  if (req && !isFullscreenActive()) {
    try {
      await req.call(root, { navigationUI: 'hide' });
    } catch {
      // Abaikan bila browser (mis. iOS Safari) menolak
    }
  }

  // 2. Kunci posisi miring khusus mobile/tablet
  if (lockLandscape && isMobileLike() && screen.orientation?.lock) {
    try {
      await screen.orientation.lock('landscape');
    } catch {
      // Fallback: CSS .rotate-guard tetap menjaga orientasi
    }
  }
}

export async function toggleFullscreen() {
  if (isFullscreenActive()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    await exit?.call(document).catch(() => {});
    return false;
  }
  await enterImmersiveMode({ lockLandscape: true });
  return isFullscreenActive();
}

// Sinkronkan class tombol fullscreen saat user keluar pakai Esc / gesture HP
export function bindFullscreenState(onChange = () => {}) {
  const sync = () => onChange(isFullscreenActive());
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  return sync;
}
