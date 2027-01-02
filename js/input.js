// js/input.js
export function createInputController(options = {}) {
  const {
    onAdvance = () => {},
    onToggleFlashlight = () => {},
    onChoice = () => {},
    onPause = () => {},
    onMute = () => {},
    onLog = () => {},
    dragArea = null,
    buttons = {} // { walk, lookBack, flashlight, advance }
  } = options;

  const keys = new Set();
  const holds = { walk: false, lookBack: false };
  const btnPointers = { walk: new Set(), lookBack: new Set() };

  let isBlocked = false;
  let isChoiceOpen = false;
  let flashlightOn = false;
  let dragPeekX = 0; // -1 .. 1
  let mousePeekX = 0;
  let dragId = null;
  let dragStartX = 0;

  // Mode awal deteksi pointer kasar (HP/tablet) vs halus (mouse PC)
  const setInputMode = (mode) => {
    if (document.body.dataset.input !== mode) {
      document.body.dataset.input = mode;
    }
  };
  setInputMode(window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'kb');

  const haptic = (ms = 12) => {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  };

  // --- Public state getter yang dibaca js/renderer.js setiap frame ---
  function getState() {
    if (isBlocked) {
      return {
        walk: false,
        lookBack: false,
        peekX: 0,
        flashlight: flashlightOn,
        isChoiceOpen
      };
    }

    const kbWalk = keys.has('KeyW') || keys.has('ArrowUp');
    const kbLookBack = keys.has('KeyS') || keys.has('ArrowDown');
    const kbLeft = keys.has('KeyA') || keys.has('ArrowLeft');
    const kbRight = keys.has('KeyD') || keys.has('ArrowRight');

    const rawLookBack = (kbLookBack || holds.lookBack) && !isChoiceOpen;
    const rawWalk = (kbWalk || holds.walk) && !rawLookBack && !isChoiceOpen;

    let peekX = (kbRight ? 1 : 0) - (kbLeft ? 1 : 0);
    if (peekX === 0) peekX = dragPeekX !== 0 ? dragPeekX : mousePeekX;

    return {
      walk: rawWalk,
      lookBack: rawLookBack,
      peekX: Math.max(-1, Math.min(1, peekX)),
      flashlight: flashlightOn,
      isChoiceOpen
    };
  }

  function resetAll() {
    keys.clear();
    holds.walk = false;
    holds.lookBack = false;
    btnPointers.walk.clear();
    btnPointers.lookBack.clear();
    dragPeekX = 0;
    mousePeekX = 0;
    dragId = null;
    buttons.walk?.classList.remove('is-active');
    buttons.lookBack?.classList.remove('is-active');
    buttons.advance?.classList.remove('is-active');
    buttons.flashlight?.classList.toggle('is-active', flashlightOn);
  }

  // --- Binding Keyboard (PC) ---
  const PREVENT_SCROLL = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'
  ]);

  function onKeyDown(e) {
    if (e.target?.closest?.('input, textarea, select')) return;

    setInputMode('kb');

    // Tetap aktif saat blocked biar Esc/P, L, dan M bisa tutup modal / toggle mute
    if (
      e.code === 'KeyM' ||
      e.code === 'KeyL' ||
      e.code === 'Escape' ||
      e.code === 'KeyP'
    ) {
      if (e.repeat) return;
      if (e.code === 'KeyM') return onMute();
      if (e.code === 'KeyL') return onLog();
      return onPause();
    }

    if (isBlocked) return;

    if (PREVENT_SCROLL.has(e.code)) e.preventDefault();
    keys.add(e.code);

    // Abaikan repeat OS buat aksi diskrit (toggle / pilihan)
    if (e.repeat) return;

    if (e.code === 'KeyF') {
      flashlightOn = !flashlightOn;
      buttons.flashlight?.classList.toggle('is-active', flashlightOn);
      onToggleFlashlight(flashlightOn);
      return;
    }

    if (isChoiceOpen) {
      const m = e.code.match(/^(?:Digit|Numpad)([1-4])$/);
      if (m) onChoice(Number(m[1]) - 1);
      return;
    }

    // Hindari double-trigger kalau fokus lagi nangkring di elemen <button>
    if (
      (e.code === 'Space' || e.code === 'Enter') &&
      !e.target?.closest?.('button, a')
    ) {
      onAdvance();
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  // --- Binding Tombol Tahan (Mobile Touch) ---
  function bindHoldButton(el, key) {
    if (!el) return;
    const set = btnPointers[key];

    const sync = () => {
      holds[key] = set.size > 0;
      el.classList.toggle('is-active', holds[key]);
    };

    el.addEventListener('pointerdown', (e) => {
      if (isBlocked) return;
      e.preventDefault();
      if (e.pointerType === 'touch') setInputMode('touch');
      el.setPointerCapture?.(e.pointerId);
      set.add(e.pointerId);
      if (set.size === 1) haptic(key === 'lookBack' ? 18 : 10);
      sync();
    });

    const release = (e) => {
      if (set.delete(e.pointerId)) sync();
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  bindHoldButton(buttons.walk, 'walk');
  bindHoldButton(buttons.lookBack, 'lookBack');

  buttons.flashlight?.addEventListener('pointerdown', (e) => {
    if (isBlocked) return;
    e.preventDefault();
    if (e.pointerType === 'touch') setInputMode('touch');
    flashlightOn = !flashlightOn;
    buttons.flashlight.classList.toggle('is-active', flashlightOn);
    haptic(10);
    onToggleFlashlight(flashlightOn);
  });

  buttons.advance?.addEventListener('pointerdown', (e) => {
    if (isBlocked) return;
    e.preventDefault();
    if (e.pointerType === 'touch') setInputMode('touch');
    if (!isChoiceOpen) onAdvance();
  });

  // --- Intip Kiri-Kanan via Drag Tengah (Touch) & Parallax Mouse (PC) ---
  if (dragArea) {
    dragArea.addEventListener('pointerdown', (e) => {
      if (isBlocked) return;
      if (e.pointerType === 'touch') {
        setInputMode('touch');
        dragId = e.pointerId;
        dragStartX = e.clientX;
      }
    });

    dragArea.addEventListener('pointermove', (e) => {
      if (isBlocked) return;
      if (e.pointerType === 'touch' && e.pointerId === dragId) {
        const dx = e.clientX - dragStartX;
        dragPeekX = Math.max(-1, Math.min(1, dx / 90));
      } else if (e.pointerType === 'mouse' && document.body.dataset.input === 'kb') {
        mousePeekX = (e.clientX / window.innerWidth - 0.5) * 2;
      }
    });

    const endDrag = (e) => {
      if (e.pointerId === dragId) {
        dragId = null;
        dragPeekX = 0;
      }
    };
    dragArea.addEventListener('pointerup', endDrag);
    dragArea.addEventListener('pointercancel', endDrag);
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', resetAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetAll();
  });

  return {
    getState,
    setBlocked(val) {
      isBlocked = Boolean(val);
      if (isBlocked) resetAll();
    },
    setChoiceOpen(val) {
      isChoiceOpen = Boolean(val);
      if (isChoiceOpen) resetAll();
    },
    setFlashlight(val) {
      flashlightOn = Boolean(val);
      buttons.flashlight?.classList.toggle('is-active', flashlightOn);
    },
    resetAll
  };
}