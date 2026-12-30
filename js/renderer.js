let canvas;
let ctx;
let width = 0;
let height = 0;
let fogOffset = 0;

export function initRenderer(canvasEl) {
  canvas = canvasEl;
  ctx = canvas.getContext("2d");
  resize();
  window.addEventListener("resize", resize);
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function renderFrame(dt, elapsed) {
  if (!ctx) return;

  fogOffset = (fogOffset + dt * 18) % (width || 1);

  // Langit malam berkabut
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#0b1015");
  sky.addColorStop(0.55, "#1f2a33");
  sky.addColorStop(1, "#0d1216");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Sorot lampu senter samar dari sisi belakang (POV Rendra)
  const beamX = width * 0.5 + Math.sin(elapsed * 0.45) * width * 0.08;
  const beamY = height * 0.52;
  const beam = ctx.createRadialGradient(beamX, beamY, 10, beamX, beamY, Math.max(width, height) * 0.55);
  beam.addColorStop(0, "rgba(232, 237, 242, 0.16)");
  beam.addColorStop(0.5, "rgba(78, 94, 109, 0.07)");
  beam.addColorStop(1, "rgba(12, 16, 20, 0)");
  ctx.fillStyle = beam;
  ctx.fillRect(0, 0, width, height);

  // Siluet tanah & 6 punggung barisan (uji komposisi Tapak Sabana)
  const groundY = height * 0.78;
  ctx.fillStyle = "#080b0e";
  ctx.fillRect(0, groundY, width, height - groundY);

  const spacing = Math.min(48, width / 10);
  const startX = width * 0.5 - spacing * 2.5;
  for (let i = 0; i < 6; i++) {
    const x = startX + i * spacing;
    const bob = Math.sin(elapsed * 2.2 + i * 0.7) * 2;
    const silhouetteH = 44 + (i === 5 ? 6 : 0);
    ctx.fillStyle = i === 4 ? "rgba(12, 16, 20, 0.92)" : "#050709";
    ctx.fillRect(x - 8, groundY - silhouetteH + bob, 16, silhouetteH - 12);
    ctx.beginPath();
    ctx.arc(x, groundY - silhouetteH - 8 + bob, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lapisan kabut tipis bergerak
  ctx.fillStyle = "rgba(160, 178, 194, 0.06)";
  for (let i = -1; i < 3; i++) {
    const x = i * (width * 0.6) + fogOffset;
    const y = groundY - 25 + Math.sin(elapsed * 0.6 + i) * 14;
    ctx.beginPath();
    ctx.ellipse(x, y, width * 0.42, 46, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}
