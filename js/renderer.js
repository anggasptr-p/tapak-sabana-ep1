// js/renderer.js — 2.5D Canvas Renderer + Procedural Horror Fallback (Tapak Sabana Ep.1)

const PALETTES = {
  lobby: {
    top: '#040609',
    mid: '#141e27',
    low: '#070a0e',
    ground: '#050709',
    fog: '148, 168, 184',
    ambientDark: 0.25,
    mode: 'ridge'
  },
  kamar: {
    top: '#080b10',
    mid: '#181e27',
    low: '#0b0e12',
    ground: '#06080b',
    fog: '120, 134, 150',
    ambientDark: 0.14,
    mode: 'room'
  },
  sore_mendung: {
    top: '#182028',
    mid: '#3b4651',
    low: '#1c2329',
    ground: '#0d1014',
    fog: '175, 186, 196',
    ambientDark: 0.10,
    mode: 'forest'
  },
  sore_kabut: {
    top: '#121920',
    mid: '#2c3742',
    low: '#13191f',
    ground: '#0a0d11',
    fog: '162, 176, 188',
    ambientDark: 0.22,
    mode: 'forest'
  },
  malam_hutan: {
    top: '#06090e',
    mid: '#131e28',
    low: '#070a0e',
    ground: '#040608',
    fog: '132, 152, 170',
    ambientDark: 0.56,
    mode: 'forest'
  },
  badai_es: {
    top: '#060b12',
    mid: '#1c2a36',
    low: '#0b1015',
    ground: '#06080b',
    fog: '178, 196, 212',
    ambientDark: 0.48,
    mode: 'savana'
  },
  sunyi_pasca_badai: {
    top: '#05080c',
    mid: '#15202b',
    low: '#080b10',
    ground: '#040609',
    fog: '150, 170, 186',
    ambientDark: 0.54,
    mode: 'savana'
  }
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function charIdToAsset(charId) {
  return `chr/chr-${String(charId).replace(/_/g, '-')}.webp`;
}

export function createSceneRenderer(canvasEl, options = {}) {
  const { assetBase = './assets/', maxDpr = 1.25 } = options;
  const ctx = canvasEl ? canvasEl.getContext('2d') : null;

  const imgCache = new Map();
  const failedUrls = new Set();

  let width = 0;
  let height = 0;
  let rafId = null;
  let lastTs = 0;
  let elapsed = 0;
  let fogClock = 0;
  let walkPhase = 0;
  let peekSmooth = 0;
  let lastLookBack = false;
  let inputGetter = () => ({ walk: false, lookBack: false, peekX: 0, flashlight: false });

  let scene = {
    lightingMode: 'lobby',
    fogDensity: 0.55,
    windIntensity: 0.18,
    rainIntensity: 0,
    flashlightAllowed: false,
    characters: ['dimas', 'nadia', 'bagas', 'fajar', 'wahyu']
  };

  // Pre-seed rain streaks (zero GC allocation per frame)
  const rainDrops = Array.from({ length: 48 }, () => ({
    x: Math.random(),
    y: Math.random(),
    len: 14 + Math.random() * 18,
    spd: 0.85 + Math.random() * 0.75
  }));

  function resolveUrl(relPath) {
    if (!relPath) return null;
    if (/^(https?:)?\/\//.test(relPath) || relPath.startsWith('./') || relPath.startsWith('/')) {
      return relPath;
    }
    return `${assetBase}${relPath}`;
  }

  function loadImage(relPath) {
    const url = resolveUrl(relPath);
    if (!url || failedUrls.has(url)) return null;
    const cached = imgCache.get(url);
    if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;

    const img = new Image();
    img.decoding = 'async';
    img.onerror = () => {
      failedUrls.add(url);
      imgCache.delete(url);
    };
    img.src = url;
    imgCache.set(url, img);
    return null;
  }

  function preloadChapterAssets(story, nodeId) {
    if (!story?.nodes || !nodeId) return;
    const current = story.nodes[nodeId];
    if (!current) return;

    const queue = [current];
    (current.choices || []).forEach((ch) => {
      if (ch.next && story.nodes[ch.next]) queue.push(story.nodes[ch.next]);
    });

    queue.forEach((node) => {
      const sc = node.scene || {};
      if (sc.bg) loadImage(sc.bg);
      if (sc.bgFallback) loadImage(sc.bgFallback);
      if (sc.rear) loadImage(sc.rear);
      if (sc.fg) loadImage(sc.fg);
      if (sc.insert) loadImage(sc.insert);
      (sc.characters || []).forEach((id) => loadImage(charIdToAsset(id)));
    });
  }

  function resize() {
    if (!canvasEl || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    width = window.innerWidth;
    height = window.innerHeight;
    canvasEl.width = Math.floor(width * dpr);
    canvasEl.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawCover(img, shiftX = 0, shiftY = 0, scale = 1.06) {
    if (!img) return false;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    if (!iw || !ih) return false;

    const coverScale = Math.max(width / iw, height / ih) * scale;
    const dw = iw * coverScale;
    const dh = ih * coverScale;
    const dx = (width - dw) * 0.5 + shiftX;
    const dy = (height - dh) * 0.5 + shiftY;
    ctx.drawImage(img, dx, dy, dw, dh);
    return true;
  }

  function drawProceduralBackdrop(pal, wind, shiftX, shiftY, isRear) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, pal.top);
    grad.addColorStop(0.54, pal.mid);
    grad.addColorStop(1, pal.low);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const groundY = height * 0.77 + shiftY * 0.25;

    if (pal.mode === 'room' && !isRear) {
      // Jendela gelap kamar + bias cahaya layar redup
      const winX = width * 0.64 + shiftX * 0.25;
      const winY = height * 0.16;
      const winW = Math.min(210, width * 0.24);
      const winH = height * 0.34;
      ctx.fillStyle = '#182430';
      ctx.fillRect(winX, winY, winW, winH);
      ctx.strokeStyle = '#07090d';
      ctx.lineWidth = 5;
      ctx.strokeRect(winX, winY, winW, winH);
      ctx.beginPath();
      ctx.moveTo(winX + winW * 0.5, winY);
      ctx.lineTo(winX + winW * 0.5, winY + winH);
      ctx.moveTo(winX, winY + winH * 0.5);
      ctx.lineTo(winX + winW, winY + winH * 0.5);
      ctx.stroke();

      // Garis meja & carrier di pojok
      ctx.fillStyle = '#090c10';
      ctx.fillRect(0, groundY, width, height - groundY);
      ctx.fillRect(width * 0.78 + shiftX * 0.4, groundY - 82, 54, 82);
      return groundY;
    }

    // Siluet pegunungan belakang (Lawu / punggungan)
    ctx.fillStyle = 'rgba(7, 10, 14, 0.85)';
    ctx.beginPath();
    ctx.moveTo(-60, groundY);
    ctx.lineTo(width * 0.14 + shiftX * 0.12, height * 0.46);
    ctx.lineTo(width * 0.36 + shiftX * 0.12, height * 0.56);
    ctx.lineTo(width * 0.58 + shiftX * 0.12, height * 0.34);
    ctx.lineTo(width * 0.82 + shiftX * 0.12, height * 0.48);
    ctx.lineTo(width + 60, height * 0.58);
    ctx.lineTo(width + 60, groundY + 12);
    ctx.closePath();
    ctx.fill();

    if (pal.mode === 'ridge' && !isRear) {
      // Siluet gapura Candi Cetho halus di tengah-kanan lobby
      const cx = width * 0.68 + shiftX * 0.2;
      ctx.fillStyle = '#070a0d';
      const pillarW = Math.min(34, width * 0.032);
      const gateGap = pillarW * 1.4;
      const baseTop = groundY - Math.min(185, height * 0.32);
      for (let tier = 0; tier < 4; tier++) {
        const shrink = tier * 7;
        const th = 40;
        const ty = groundY - (tier + 1) * th;
        ctx.fillRect(cx - gateGap * 0.5 - pillarW + shrink, ty, pillarW - shrink, th + 2);
        ctx.fillRect(cx + gateGap * 0.5, ty, pillarW - shrink, th + 2);
      }
      ctx.fillRect(cx - gateGap - 38, groundY - 12, gateGap * 2 + 76, 14);
      // Bias tipis di belakang gapura
      const aura = ctx.createRadialGradient(cx, baseTop + 90, 12, cx, baseTop + 90, 180);
      aura.addColorStop(0, 'rgba(143, 45, 45, 0.10)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(cx - 180, baseTop - 80, 360, 340);
    } else if (pal.mode === 'forest' || isRear) {
      // Barisan cemara/pinus kiri-kanan jalur
      const sway = Math.sin(elapsed * (1.1 + wind * 2.2)) * (2 + wind * 14);
      const count = 10;
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const slot = Math.floor(i / 2);
        const spread = 0.08 + slot * 0.09;
        const tx = width * (0.5 + side * (spread + 0.11)) + shiftX * (0.28 + slot * 0.08);
        const tw = 10 + slot * 7;
        const topShift = sway * (0.4 + slot * 0.15);

        ctx.fillStyle = `rgba(5, 7, 10, ${0.58 + slot * 0.08})`;
        ctx.beginPath();
        ctx.moveTo(tx - tw, groundY + 6);
        ctx.lineTo(tx - tw * 0.35 + topShift, -10);
        ctx.lineTo(tx + tw * 0.35 + topShift, -10);
        ctx.lineTo(tx + tw, groundY + 6);
        ctx.closePath();
        ctx.fill();
      }
    } else if (pal.mode === 'savana') {
      // Hamparan ilalang Bulak Peperangan
      const blades = 36;
      const sway = (0.3 + wind * 1.4) * Math.sin(elapsed * (2 + wind * 4)) * 18;
      ctx.strokeStyle = 'rgba(10, 14, 18, 0.9)';
      ctx.lineWidth = 2;
      for (let i = 0; i < blades; i++) {
        const bx = (i / (blades - 1)) * (width + 40) - 20 + shiftX * 0.4;
        const bh = 24 + ((i * 37) % 44);
        ctx.beginPath();
        ctx.moveTo(bx, groundY + 10);
        ctx.quadraticCurveTo(bx + sway * 0.6, groundY - bh * 0.5, bx + sway + wind * 20, groundY - bh);
        ctx.stroke();
      }
    }

    // Tanah jalur pendakian perspektif
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, groundY, width, height - groundY);

    ctx.fillStyle = 'rgba(140, 152, 165, 0.05)';
    ctx.beginPath();
    ctx.moveTo(width * 0.44 + shiftX * 0.18, groundY);
    ctx.lineTo(width * 0.56 + shiftX * 0.18, groundY);
    ctx.lineTo(width * 0.78 + shiftX * 0.5, height);
    ctx.lineTo(width * 0.22 + shiftX * 0.5, height);
    ctx.closePath();
    ctx.fill();

    return groundY;
  }

  function drawSilhouetteFigure(x, baseY, scale, opts = {}) {
    const { isWahyu = false, isTurning = false, alpha = 1, bob = 0 } = opts;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, baseY + bob);
    ctx.scale(scale, scale);

    // Bayangan kaki
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 18, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Kaki
    ctx.fillStyle = '#07090d';
    ctx.fillRect(-10, -40, 8, 40);
    ctx.fillRect(2, -40, 8, 40);

    // Badan / jaket (Wahyu pakai biru tua sesuai naskah)
    ctx.fillStyle = isWahyu ? '#1c3554' : '#090c11';
    ctx.beginPath();
    ctx.roundRect(-16, -92, 32, 56, 7);
    ctx.fill();

    // Carrier punggung
    ctx.fillStyle = isWahyu ? '#132236' : '#05070a';
    ctx.beginPath();
    ctx.roundRect(-12, -90, 24, 38, 5);
    ctx.fill();

    // Kepala (+ efek menoleh di ending_sorot)
    ctx.fillStyle = isWahyu ? '#16202c' : '#090c11';
    ctx.beginPath();
    ctx.arc(isTurning ? 5 : 0, -106, 11, 0, Math.PI * 2);
    ctx.fill();

    if (isWahyu && isTurning) {
      // Rim light pucat di sisi pipi/bahu yang mulai memutar
      ctx.strokeStyle = 'rgba(224, 232, 242, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(6, -106, 10.5, -0.9, 1.1);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCharacters(groundY, isWalk, shiftX, shiftY, isLobby) {
    const chars = Array.isArray(scene.characters) ? scene.characters : [];
    if (chars.length === 0) return;

    const visibleSet = Array.isArray(scene.visibleCharacters)
      ? new Set(scene.visibleCharacters)
      : null;

    const total = chars.length;
    const isEndingFocus = scene.flashlightFocus === 'wahyu';
    const baseLineX = isLobby ? width * 0.68 : width * 0.52;

    chars.forEach((rawId, idx) => {
      const normalized = rawId === 'wahyu_noleh' ? 'wahyu' : rawId;
      if (visibleSet && !visibleSet.has(normalized) && !visibleSet.has(rawId)) return;

      const depth = (idx + 1) / Math.max(1, total); // 0.2 jauh -> 1.0 dekat
      const spreadX = (idx - (total - 1) * 0.5) * Math.min(46, width * 0.042);
      const px = baseLineX + spreadX * (0.65 + depth * 0.55) + shiftX * (0.28 + depth * 0.45);
      const py = groundY + (depth - 0.5) * 28 + shiftY * 0.35;
      const scale = (isLobby ? 0.52 : 0.48) + depth * (isLobby ? 0.45 : 0.72);

      const isWahyu = normalized === 'wahyu';
      const bobAmp = isWahyu && typeof scene.wahyuBob === 'number'
        ? scene.wahyuBob
        : (isWalk ? 3.2 : 0.8);
      const bob = Math.sin((isWalk ? walkPhase : elapsed * 1.4) + idx * 0.85) * bobAmp;

      let alpha = 0.38 + depth * 0.62;
      if (scene.farFade && !isWahyu) alpha *= 0.28;
      if (isLobby) alpha *= 0.72;

      const sprite = loadImage(charIdToAsset(rawId));
      if (sprite) {
        const h = 135 * scale;
        const w = (sprite.naturalWidth / Math.max(1, sprite.naturalHeight)) * h;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0.1, 1);
        ctx.drawImage(sprite, px - w * 0.5, py - h + bob, w, h);
        ctx.restore();
      } else {
        drawSilhouetteFigure(px, py, scale, {
          isWahyu,
          isTurning: rawId === 'wahyu_noleh',
          alpha: clamp(alpha, 0.12, 1),
          bob
        });
      }
    });

    if (isEndingFocus) return;
  }

  function drawFog(pal, density, shiftX) {
    if (density <= 0.01) return;
    const count = 5;
    for (let i = 0; i < count; i++) {
      const span = width + 420;
      const x = ((i * span) / count + fogClock * (14 + i * 4) + shiftX * 0.35) % span - 210;
      const y = height * (0.48 + (i % 3) * 0.13) + Math.sin(fogClock * 0.35 + i) * 14;
      const rx = width * (0.28 + (i % 2) * 0.1);
      const ry = 48 + density * 60;
      const alpha = (0.04 + density * 0.11) * (i % 2 === 0 ? 1 : 0.7);

      const g = ctx.createRadialGradient(x, y, 8, x, y, rx);
      g.addColorStop(0, `rgba(${pal.fog}, ${alpha.toFixed(3)})`);
      g.addColorStop(1, `rgba(${pal.fog}, 0)`);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawRain(rainIntensity, windIntensity, dt) {
    if (rainIntensity <= 0.01) return;
    const activeCount = Math.floor(rainDrops.length * clamp(rainIntensity, 0, 1));
    const slantX = (0.18 + windIntensity * 0.72) * 28;
    ctx.strokeStyle = `rgba(210, 224, 238, ${(0.14 + rainIntensity * 0.24).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let i = 0; i < activeCount; i++) {
      const d = rainDrops[i];
      d.y += dt * (1.2 + rainIntensity * 1.1) * d.spd;
      d.x += dt * (0.08 + windIntensity * 0.35) * d.spd;
      if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); }
      if (d.x > 1.05) { d.x = -0.05; }
      const rx = d.x * width;
      const ry = d.y * height;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - slantX, ry + d.len);
    }
    ctx.stroke();
  }

  function drawLightingOverlay(pal, inputState, isLobby) {
    const isFlashOn = isLobby || (scene.flashlightAllowed && inputState.flashlight);

    if (!isFlashOn) {
      if (pal.ambientDark > 0.02) {
        ctx.fillStyle = `rgba(3, 5, 8, ${pal.ambientDark})`;
        ctx.fillRect(0, 0, width, height);
      }
      return;
    }

    const shake = isLobby ? 0.04 : (scene.flashlightShake || 0);
    const sx = (Math.sin(elapsed * 9.3) + Math.sin(elapsed * 21.1) * 0.4) * shake * 10;
    const sy = (Math.cos(elapsed * 7.8) + Math.sin(elapsed * 17.7) * 0.4) * shake * 8;

    const focusWahyu = scene.flashlightFocus === 'wahyu';
    const bx = isLobby
      ? width * 0.66 + Math.sin(elapsed * 0.38) * width * 0.08
      : focusWahyu
        ? width * 0.61 + sx
        : width * (0.5 + peekSmooth * 0.14) + sx;
    const by = isLobby
      ? height * 0.56 + Math.cos(elapsed * 0.27) * 18
      : focusWahyu
        ? height * 0.56 + sy
        : height * 0.58 + sy;

    const flicker = scene.flashlightStepDown ? 0.9 + Math.sin(elapsed * 19) * 0.08 : 1;
    const radius = Math.max(width, height) * (focusWahyu ? 0.30 : (isLobby ? 0.44 : 0.40)) * flicker;
    const darkEdge = isLobby ? 0.38 : clamp(pal.ambientDark + 0.32, 0.45, 0.88);

    const mask = ctx.createRadialGradient(bx, by, radius * 0.08, bx, by, radius);
    mask.addColorStop(0, 'rgba(232, 236, 240, 0)');
    mask.addColorStop(0.55, `rgba(6, 9, 13, ${(darkEdge * 0.55).toFixed(3)})`);
    mask.addColorStop(1, `rgba(2, 4, 7, ${darkEdge.toFixed(3)})`);
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, width, height);

    // Cahaya putih-biru lembut di tengah sorot senter
    const beam = ctx.createRadialGradient(bx, by, 6, bx, by, radius * 0.62);
    beam.addColorStop(0, `rgba(238, 242, 245, ${(scene.flashlightStepDown ? 0.09 : 0.14).toFixed(3)})`);
    beam.addColorStop(1, 'rgba(238, 242, 245, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, width, height);
  }

  function renderFrame(ts) {
    if (!ctx) return;
    if (!lastTs) lastTs = ts;
    const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
    lastTs = ts;

    const inputState = inputGetter() || {};
    const isLobby = scene.lightingMode === 'lobby';
    const isWalk = Boolean(inputState.walk) && !isLobby;
    const isRear = Boolean(inputState.lookBack) && Boolean(scene.rear || scene.lightingMode !== 'kamar') && !isLobby;

    if (isRear !== lastLookBack) {
      lastLookBack = isRear;
      document.body.classList.toggle('is-looking-back', isRear);
    }

    elapsed += dt;
    if (!scene.fogFreeze) fogClock += dt;
    if (isWalk) walkPhase += dt * 7.2;

    const targetPeek = Number(inputState.peekX) || 0;
    peekSmooth += (targetPeek - peekSmooth) * Math.min(1, dt * 6.5);

    const walkBobY = isWalk ? Math.abs(Math.sin(walkPhase)) * 7 : 0;
    const shiftX = -peekSmooth * Math.min(48, width * 0.04);
    const shiftY = walkBobY;

    const pal = PALETTES[scene.lightingMode] || PALETTES.malam_hutan;
    const bgImg = isRear
      ? loadImage(scene.rear)
      : (loadImage(scene.bg) || loadImage(scene.bgFallback));

    let groundY = height * 0.77 + shiftY * 0.25;
    if (!drawCover(bgImg, shiftX * 0.55, shiftY * 0.55, isWalk ? 1.09 : 1.06)) {
      groundY = drawProceduralBackdrop(pal, scene.windIntensity || 0, shiftX, shiftY, isRear);
    }

    if (!isRear) {
      drawCharacters(groundY, isWalk, shiftX, shiftY, isLobby);
    }

    drawFog(pal, scene.fogDensity ?? 0.35, shiftX);

    const fgImg = isRear ? null : loadImage(scene.fg);
    if (fgImg) {
      drawCover(fgImg, shiftX * 1.15, shiftY * 0.85, 1.08);
    }

    drawRain(scene.rainIntensity || 0, scene.windIntensity || 0, dt);
    drawLightingOverlay(pal, inputState, isLobby);

    rafId = requestAnimationFrame(renderFrame);
  }

  return {
    setScene(nextScene = {}) {
      scene = { ...nextScene };
      if (scene.bg) loadImage(scene.bg);
      if (scene.bgFallback) loadImage(scene.bgFallback);
      if (scene.rear) loadImage(scene.rear);
      if (scene.fg) loadImage(scene.fg);
      (scene.characters || []).forEach((id) => loadImage(charIdToAsset(id)));
    },
    preloadChapterAssets,
    start(getInputState) {
      if (typeof getInputState === 'function') inputGetter = getInputState;
      resize();
      window.addEventListener('resize', resize);
      if (rafId === null) {
        lastTs = 0;
        rafId = requestAnimationFrame(renderFrame);
      }
    },
    stop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('resize', resize);
      document.body.classList.remove('is-looking-back');
      lastLookBack = false;
    }
  };
}