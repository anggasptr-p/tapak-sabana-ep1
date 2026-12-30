let audioCtx = null;
let noiseBuffer = null;
let muted = false;

const VOICE_PROFILES = {
  dimas:  { freq: 138, type: "triangle", dur: 0.045, vol: 0.045 },
  nadia:  { freq: 292, type: "sine",     dur: 0.04,  vol: 0.04 },
  bagas:  { freq: 165, type: "triangle", dur: 0.042, vol: 0.04 },
  fajar:  { freq: 198, type: "sine",     dur: 0.04,  vol: 0.038 },
  wahyu:  { freq: 248, type: "sawtooth", dur: 0.036, vol: 0.022 },
  rendra: { freq: 118, type: "sine",     dur: 0.048, vol: 0.042 },
  ht:     { freq: 520, type: "square",   dur: 0.024, vol: 0.016 },
};

function ensureNoiseBuffer(ctx) {
  if (noiseBuffer) return noiseBuffer;
  const length = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

export function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    ensureNoiseBuffer(audioCtx);
    return true;
  } catch {
    return false;
  }
}

export function setMuted(value) {
  muted = Boolean(value);
}

export function isMuted() {
  return muted;
}

function canPlay() {
  return !muted && audioCtx && audioCtx.state === "running";
}

export function playVoiceBlip(speakerId = "rendra") {
  if (!canPlay()) return;
  const profile = VOICE_PROFILES[speakerId] || VOICE_PROFILES.rendra;
  const now = audioCtx.currentTime;
  const jitter = 0.92 + Math.random() * 0.16;

  const osc = audioCtx.createOscillator();
  const filter = audioCtx.createBiquadFilter();
  const gain = audioCtx.createGain();

  osc.type = profile.type;
  osc.frequency.setValueAtTime(profile.freq * jitter, now);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(speakerId === "ht" ? 1600 : 1100, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(profile.vol, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + profile.dur);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(now);
  osc.stop(now + profile.dur + 0.01);
}

export function playChatPing() {
  if (!canPlay()) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(740, now);
  osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.038, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.15);
}

export function playCheckTick() {
  if (!canPlay()) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(520, now);
  osc.frequency.setValueAtTime(780, now + 0.045);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.04, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.13);
}

export function playHTStaticBurst(duration = 0.2) {
  if (!canPlay()) return;
  const now = audioCtx.currentTime;
  const src = audioCtx.createBufferSource();
  src.buffer = ensureNoiseBuffer(audioCtx);

  const bandpass = audioCtx.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.setValueAtTime(1450, now);
  bandpass.Q.setValueAtTime(1.4, now);

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.045, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(bandpass);
  bandpass.connect(gain);
  gain.connect(audioCtx.destination);
  src.start(now);
  src.stop(now + duration + 0.02);
}

export function playHTBeep() {
  if (!canPlay()) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(1240, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.04, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.1);
  playHTStaticBurst(0.16);
}

export function playLowDronePulse() {
  if (!canPlay()) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(52, now);
  osc.frequency.linearRampToValueAtTime(46, now + 0.9);

  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(140, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.08, now + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 1.0);
}
