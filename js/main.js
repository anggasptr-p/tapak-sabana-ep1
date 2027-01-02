// js/main.js — Bootstrap Tapak Sabana Ep. 1
import { enterImmersiveMode, toggleFullscreen, bindFullscreenState } from './display.js';
import { createInputController } from './input.js';
import { createSceneRenderer } from './renderer.js';
import { createIntroController, createOpeningController } from './intro.js';
import {
  unlockAudio,
  setMuted,
  playVoiceBlip,
  playChatPing,
  playHTStaticBurst,
  playHTBeep,
  playLowDronePulse
} from './audio.js';

const SAVE_KEY = 'tapak_sabana_ep1_save_v1';
const ENDINGS_KEY = 'tapak_sabana_ep1_endings_v1';
const TOTAL_ENDINGS = 4;

const LOBBY_SCENE = {
  lightingMode: 'lobby',
  fogDensity: 0.56,
  rainIntensity: 0,
  windIntensity: 0.16,
  flashlightAllowed: true,
  characters: ['dimas', 'nadia', 'bagas', 'fajar', 'wahyu']
};

const $ = (id) => document.getElementById(id);

let story = null;
let state = {};
let currentNodeId = null;
let dialogLog = [];
let muted = false;
let flashlightState = false;

let currentBeats = [];
let beatIdx = 0;
let beatPaused = false;
let beatPauseTimer = null;

let fullText = '';
let typedLen = 0;
let typeTimer = null;
let pauseOpen = false;
let logOpen = false;

const isGameBlocked = () => $('game-hud').hidden || pauseOpen || logOpen;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Abaikan jika storage penuh / mode privat
  }
}

function removeSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Abaikan
  }
}

function getValidSave() {
  const saved = loadJSON(SAVE_KEY, null);
  if (!saved || !saved.currentNodeId || !story?.nodes?.[saved.currentNodeId]) {
    return null;
  }
  return saved;
}

function persistSave() {
  if (!currentNodeId || !story?.nodes?.[currentNodeId]) return;
  if (story.nodes[currentNodeId].ending) return;
  saveJSON(SAVE_KEY, {
    currentNodeId,
    state,
    dialogLog: dialogLog.slice(-40),
    flashlightOn: flashlightState
  });
}

function updateEndingsLabel() {
  const saved = loadJSON(ENDINGS_KEY, []);
  const count = Array.isArray(saved) ? new Set(saved).size : 0;
  $('lobby-endings').textContent = `Ending terbuka: ${count} / ${TOTAL_ENDINGS}`;
}

function syncContinueButton() {
  $('btn-continue').hidden = !getValidSave();
}

function setFlashlight(val) {
  flashlightState = Boolean(val);
  input.setFlashlight(flashlightState);
}

// Hapus "(POV)" otomatis dari node lama agar selalu jelas siapa yang bicara
function cleanSpeaker(raw = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'NARASI';
  return trimmed.replace(/\s*\(pov\)\s*/gi, '').trim() || 'NARASI';
}

function speakerToVoiceId(speaker = '') {
  const s = speaker.toLowerCase();
  if (s === 'narasi') return null;
  if (s.includes('dimas')) return 'dimas';
  if (s.includes('nadia')) return 'nadia';
  if (s.includes('bagas')) return 'bagas';
  if (s.includes('fajar')) return 'fajar';
  if (s.includes('wahyu')) return 'wahyu';
  if (s.includes('ht')) return 'ht';
  return 'rendra';
}

function getSpeakerMeta(speaker = '') {
  const lower = speaker.toLowerCase();
  if (lower === 'narasi') {
    return { kind: 'narasi', color: '#98a4b0' };
  }
  if (lower.includes('sistem') || lower.includes('ending')) {
    return { kind: 'system', color: '#d4b48c' };
  }
  if (lower.includes('ht')) {
    return { kind: 'ht', color: '#39d98a' };
  }
  const chars = Array.isArray(story?.characters) ? story.characters : [];
  const matched = chars.find(
    (c) => lower.includes(c.id.toLowerCase()) || lower.includes((c.name || '').toLowerCase())
  );
  return {
    kind: 'dialogue',
    color: matched?.color || '#d4968f'
  };
}

function normalizeBeats(node) {
  if (Array.isArray(node.beats) && node.beats.length > 0) {
    return node.beats
      .filter((b) => b && (b.text || b.speaker))
      .map((b) => ({
        speaker: cleanSpeaker(b.speaker || 'NARASI'),
        text: String(b.text || ''),
        pauseMs: typeof b.pauseMs === 'number' ? b.pauseMs : null,
        sfx: b.sfx || null,
        insert: b.insert !== undefined ? b.insert : undefined,
        insertCaption: b.insertCaption !== undefined ? b.insertCaption : undefined
      }));
  }
  return [
    {
      speaker: cleanSpeaker(node.speaker || 'NARASI'),
      text: String(node.text || ''),
      pauseMs: null,
      sfx: null
    }
  ];
}

function playSceneSfx(sfxKey) {
  if (!sfxKey || muted) return;
  switch (sfxKey) {
    case 'ht_static_short':
      playHTStaticBurst(0.22);
      break;
    case 'ht_static_loop':
      playHTStaticBurst(0.45);
      break;
    case 'ht_static_end':
      playHTStaticBurst(0.5);
      break;
    case 'ht_beep_once':
      playHTBeep();
      break;
    case 'ht_javanese_whisper':
      playHTStaticBurst(0.32);
      setTimeout(() => playLowDronePulse(), 140);
      break;
    case 'whisper_behind':
    case 'drone_cold':
    case 'heartbeat_low':
      playLowDronePulse();
      break;
    case 'heartbeat_fast':
      playLowDronePulse();
      setTimeout(() => playLowDronePulse(), 380);
      break;
    case 'wind_neck':
    case 'wind_open_rise':
    case 'storm_loop':
      playHTStaticBurst(0.42);
      break;
    case 'storm_peak':
    case 'sting_turn':
      playLowDronePulse();
      playHTStaticBurst(0.38);
      break;
    case 'storm_cut_silence':
      playHTStaticBurst(0.06);
      break;
    default:
      break;
  }
}

function toggleMute() {
  muted = !muted;
  setMuted(muted);
  $('btn-mute').classList.toggle('is-active', muted);
  $('btn-mute').textContent = muted ? 'OFF' : 'SFX';
}

function showScreen(name) {
  $('screen-lobby').classList.toggle('is-active', name === 'lobby');
  $('screen-intro').classList.toggle('is-active', name === 'intro');
  $('screen-opening').classList.toggle('is-active', name === 'opening');
  $('game-hud').hidden = name !== 'game';
  input.setBlocked(name !== 'game' || pauseOpen || logOpen);
}

const renderer = createSceneRenderer($('scene-canvas'), {
  assetBase: './assets/',
  maxDpr: 1.25
});

const introController = createIntroController({
  channelEl: $('intro-channel'),
  titleEl: $('intro-title'),
  subtitleEl: $('intro-subtitle'),
  quotaEl: $('intro-quota'),
  dateEl: $('intro-date'),
  progressEl: $('intro-progress'),
  messagesEl: $('intro-messages'),
  speedBtn: $('btn-intro-speed'),
  replayBtn: $('btn-intro-replay'),
  onPing: playChatPing,
  onInteract: unlockAudio
});

const openingController = createOpeningController({
  eyebrowEl: $('opening-eyebrow'),
  linesEl: $('opening-lines'),
  nextBtn: $('btn-opening-next')
});

const input = createInputController({
  dragArea: $('scene-canvas'),
  buttons: {
    walk: $('btn-walk'),
    lookBack: $('btn-look-back'),
    flashlight: $('btn-flashlight'),
    advance: $('btn-advance')
  },
  onAdvance: () => {
    unlockAudio();
    handleAdvance();
  },
  onToggleFlashlight: (val) => {
    unlockAudio();
    flashlightState = Boolean(val);
    playHTStaticBurst(0.06);
    persistSave();
  },
  onChoice: (idx) => {
    if (beatIdx < currentBeats.length - 1 || beatPaused) return;
    const node = story?.nodes?.[currentNodeId];
    if (node?.choices?.[idx]) pickChoice(node.choices[idx]);
  },
  onPause: () => {
    if ($('game-hud').hidden) return;
    if (logOpen) setLogOpen(false);
    else setPauseOpen(!pauseOpen);
  },
  onMute: () => toggleMute(),
  onLog: () => {
    if ($('game-hud').hidden) return;
    setLogOpen(!logOpen);
  }
});

function setPauseOpen(val) {
  pauseOpen = Boolean(val);
  $('modal-pause').classList.toggle('is-open', pauseOpen);
  input.setBlocked(isGameBlocked());
}

function setLogOpen(val) {
  logOpen = Boolean(val);
  $('modal-log').classList.toggle('is-open', logOpen);
  if (logOpen) {
    const listEl = $('log-list');
    listEl.innerHTML = dialogLog
      .map(
        (item) =>
          `<div class="log-entry"><strong>${escapeHtml(item.speaker)} — ${escapeHtml(item.location)}</strong>${escapeHtml(item.text).replace(/\n/g, '<br>')}</div>`
      )
      .join('');
    listEl.scrollTop = listEl.scrollHeight;
  }
  input.setBlocked(isGameBlocked());
}

function clearTimers() {
  if (typeTimer !== null) {
    clearInterval(typeTimer);
    typeTimer = null;
  }
  if (beatPauseTimer !== null) {
    clearTimeout(beatPauseTimer);
    beatPauseTimer = null;
  }
  beatPaused = false;
}

function clearInsert() {
  const fig = $('insert-overlay');
  const img = $('insert-img');
  const cap = $('insert-caption');
  img.onload = null;
  img.onerror = null;
  img.hidden = true;
  img.alt = '';
  img.removeAttribute('src');
  cap.textContent = '';
  fig.classList.remove('is-visible');
}

function updateInsert(scene = {}) {
  clearInsert();
  if (!scene.insert) return;

  const fig = $('insert-overlay');
  const img = $('insert-img');
  const cap = $('insert-caption');
  const caption = scene.insertCaption || '';

  cap.textContent = caption;
  img.alt = caption;
  img.onload = () => {
    img.hidden = false;
    fig.classList.add('is-visible');
  };
  img.onerror = () => {
    img.hidden = true;
    if (caption) fig.classList.add('is-visible');
    else fig.classList.remove('is-visible');
  };
  img.src = `./assets/${scene.insert}`;
}

function renderChoices(node) {
  const panel = $('choice-panel');
  const choices = node.choices || [];
  panel.innerHTML = '';
  panel.scrollTop = 0;

  if (choices.length <= 1 && !node.ending) {
    panel.classList.add('is-hidden');
    input.setChoiceOpen(false);
    $('dialogue-next-cue').textContent = 'TAP / SPACE ▼';
    return;
  }

  panel.classList.remove('is-hidden');
  input.setChoiceOpen(true);
  $('dialogue-next-cue').textContent = node.ending ? 'AKHIR ▼' : 'PILIH ▼';

  choices.forEach((ch, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-btn';
    if (currentNodeId === 'b10_05') btn.classList.add('is-ending');

    const keySpan = document.createElement('span');
    keySpan.className = 'choice-key';
    keySpan.textContent = String(idx + 1);

    const labelSpan = document.createElement('span');
    labelSpan.textContent = ch.label;

    btn.appendChild(keySpan);
    btn.appendChild(labelSpan);
    btn.addEventListener('click', () => {
      unlockAudio();
      pickChoice(ch);
    });
    panel.appendChild(btn);
  });
}

function finishBeatDisplay(node) {
  const hasMoreBeats = beatIdx < currentBeats.length - 1;
  if (hasMoreBeats) {
    $('choice-panel').classList.add('is-hidden');
    input.setChoiceOpen(false);
    $('dialogue-next-cue').textContent = `LANJUT (${beatIdx + 1}/${currentBeats.length}) ▼`;
    return;
  }
  renderChoices(node);
}

function playBeat(idx) {
  const node = story?.nodes?.[currentNodeId];
  const beat = currentBeats[idx];
  if (!node || !beat) return;

  beatIdx = idx;
  const box = $('dialogue-box');
  box.classList.remove('is-pausing');
  box.scrollTop = 0;

  const meta = getSpeakerMeta(beat.speaker);
  box.dataset.kind = meta.kind;
  box.style.setProperty('--speaker-color', meta.color);

  if (beat.sfx) playSceneSfx(beat.sfx);
  if (beat.insert !== undefined) {
    updateInsert({ insert: beat.insert, insertCaption: beat.insertCaption || '' });
  }

  $('dialogue-speaker').textContent = beat.speaker;
  $('dialogue-text').textContent = '';
  $('choice-panel').classList.add('is-hidden');
  input.setChoiceOpen(false);
  $('dialogue-next-cue').textContent = '...';

  dialogLog.push({
    speaker: beat.speaker,
    location: node.location || node.chapter || '',
    text: beat.text
  });

  fullText = beat.text;
  typedLen = 0;
  const voiceId = speakerToVoiceId(beat.speaker);

  typeTimer = setInterval(() => {
    if (document.hidden || pauseOpen || logOpen) return;
    typedLen += 2;
    if (typedLen >= fullText.length) {
      $('dialogue-text').textContent = fullText;
      clearInterval(typeTimer);
      typeTimer = null;
      finishBeatDisplay(node);
    } else {
      $('dialogue-text').textContent = fullText.slice(0, typedLen);
      const ch = fullText[typedLen - 1];
      if (voiceId && ch && !/\s/.test(ch) && typedLen % 6 === 0) {
        playVoiceBlip(voiceId);
      }
    }
  }, 18);
}

function scheduleBeat(idx, pauseMs = 0) {
  clearTimers();
  if (pauseMs <= 0) {
    playBeat(idx);
    return;
  }

  beatPaused = true;
  $('dialogue-box').classList.add('is-pausing');
  $('choice-panel').classList.add('is-hidden');
  input.setChoiceOpen(false);

  const waitAndPlay = (ms) => {
    beatPauseTimer = setTimeout(() => {
      beatPauseTimer = null;
      if (document.hidden || pauseOpen || logOpen) {
        waitAndPlay(120);
        return;
      }
      beatPaused = false;
      playBeat(idx);
    }, ms);
  };
  waitAndPlay(pauseMs);
}

function openIntro() {
  if (!story) return;
  openingController.stop();
  const phoneTitle = $('intro-phone-title');
  if (phoneTitle) phoneTitle.textContent = story.intro?.chatTitle || 'Tapak Sabana';
  showScreen('intro');
  introController.start(story.intro || {}, story.characters || []);
}

function openOpening() {
  if (!story) return;
  introController.stop();
  showScreen('opening');
  openingController.start(story.intro || {});
}

function returnToLobby() {
  introController.stop();
  openingController.stop();
  clearTimers();
  clearInsert();
  setPauseOpen(false);
  setLogOpen(false);
  currentNodeId = null;
  currentBeats = [];
  beatIdx = 0;
  setFlashlight(false);
  input.setChoiceOpen(false);
  renderer.setScene(LOBBY_SCENE);
  showScreen('lobby');
  updateEndingsLabel();
  syncContinueButton();
}

function goToNode(nodeId) {
  if (!nodeId) {
    removeSave();
    returnToLobby();
    return;
  }

  const node = story?.nodes?.[nodeId];
  if (!node) return;
  currentNodeId = nodeId;

  const scene = node.scene || {};
  renderer.setScene(scene);
  renderer.preloadChapterAssets(story, nodeId);
  if (scene.flashlightAutoOn) setFlashlight(true);
  if (scene.sfx) playSceneSfx(scene.sfx);

  $('hud-location').textContent = node.location || node.chapter || '';

  const ht = $('hud-ht');
  ht.classList.toggle('is-ht-active', Boolean(scene.htActive));
  ht.classList.toggle('is-ht-green', scene.htGlow === 'green');

  const mentalPct = Math.max(0, Math.min(100, state.tekanan_mental_tim || 0));
  $('mental-fill').style.width = `${mentalPct}%`;

  updateInsert(scene);

  if (node.ending && state.pilihan_akhir) {
    const prev = loadJSON(ENDINGS_KEY, []);
    const unlocked = new Set(Array.isArray(prev) ? prev : []);
    unlocked.add(state.pilihan_akhir);
    saveJSON(ENDINGS_KEY, Array.from(unlocked));
    removeSave();
  } else {
    persistSave();
  }

  currentBeats = normalizeBeats(node);
  scheduleBeat(0, 0);
}

function handleAdvance() {
  const node = story?.nodes?.[currentNodeId];
  if (!node || beatPaused) return;

  if (typedLen < fullText.length) {
    clearInterval(typeTimer);
    typeTimer = null;
    typedLen = fullText.length;
    $('dialogue-text').textContent = fullText;
    finishBeatDisplay(node);
    return;
  }

  if (beatIdx < currentBeats.length - 1) {
    const prevSpeaker = currentBeats[beatIdx].speaker;
    const nextBeat = currentBeats[beatIdx + 1];
    const pauseMs =
      nextBeat.pauseMs !== null ? nextBeat.pauseMs : prevSpeaker !== nextBeat.speaker ? 380 : 220;
    scheduleBeat(beatIdx + 1, pauseMs);
    return;
  }

  if (!node.ending && (node.choices || []).length === 1) {
    pickChoice(node.choices[0]);
  }
}

function pickChoice(choice) {
  const eff = choice.effects || {};
  if (typeof eff.tekanan_mental_delta === 'number') {
    state.tekanan_mental_tim = (state.tekanan_mental_tim || 0) + eff.tekanan_mental_delta;
  }
  if (eff.wahyu_ditolak !== undefined) state.wahyu_ditolak = eff.wahyu_ditolak;
  if (eff.jejak_ke_6_tercatat !== undefined) state.jejak_ke_6_tercatat = eff.jejak_ke_6_tercatat;
  if (eff.pilihan_akhir !== undefined) state.pilihan_akhir = eff.pilihan_akhir;
  goToNode(choice.next);
}

function beginNewGame() {
  if (!story) return;
  unlockAudio();
  introController.stop();
  openingController.stop();
  setPauseOpen(false);
  setLogOpen(false);
  state = { ...(story.initial_state || {}) };
  dialogLog = [];
  setFlashlight(false);
  showScreen('game');
  goToNode(story.start_node);
}

function bindUIEvents() {
  bindFullscreenState((active) => {
    $('btn-fs').classList.toggle('is-active', active);
  });

  // Urutan baru: Lobby -> Scene Opening Iconic -> Intro Chat iPhone -> Bab 0
  $('btn-start').addEventListener('click', async () => {
    if (!story) return;
    unlockAudio();
    playHTBeep();
    await enterImmersiveMode({ lockLandscape: true }).catch(() => {});
    openOpening();
  });

  $('btn-replay-intro').addEventListener('click', async () => {
    if (!story) return;
    unlockAudio();
    playHTBeep();
    await enterImmersiveMode({ lockLandscape: true }).catch(() => {});
    openOpening();
  });

  $('btn-continue').addEventListener('click', async () => {
    const saved = getValidSave();
    if (!saved) {
      syncContinueButton();
      return;
    }
    unlockAudio();
    introController.stop();
    openingController.stop();
    await enterImmersiveMode({ lockLandscape: true }).catch(() => {});
    state = { ...(story.initial_state || {}), ...(saved.state || {}) };
    dialogLog = Array.isArray(saved.dialogLog) ? saved.dialogLog : [];
    const restoreLight =
      typeof saved.flashlightOn === 'boolean'
        ? saved.flashlightOn
        : Boolean(story.nodes[saved.currentNodeId]?.scene?.flashlightAllowed);
    setFlashlight(restoreLight);
    showScreen('game');
    goToNode(saved.currentNodeId);
  });

  // Dari Intro Chat (lanjut / skip) langsung masuk gameplay (Bab 0)
  $('btn-intro-next').addEventListener('click', beginNewGame);
  $('btn-intro-skip').addEventListener('click', beginNewGame);

  // Dari Opening Iconic lanjut ke Intro Chat iPhone
  $('screen-opening').addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    unlockAudio();
    if (!openingController.isAllRevealed()) openingController.revealAll();
    else openIntro();
  });

  $('btn-opening-next').addEventListener('click', () => {
    unlockAudio();
    openIntro();
  });

  window.addEventListener('keydown', (e) => {
    if (!$('screen-opening').classList.contains('is-active') || e.repeat) return;
    const targetEl = e.target instanceof Element ? e.target : null;
    if (targetEl?.closest('button, a')) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      unlockAudio();
      if (!openingController.isAllRevealed()) openingController.revealAll();
      else openIntro();
    }
  });

  $('dialogue-box').addEventListener('click', () => {
    const sel = window.getSelection ? window.getSelection() : null;
    if (sel && sel.toString().length > 0) return;
    unlockAudio();
    handleAdvance();
  });

  $('btn-fs').addEventListener('click', () => toggleFullscreen().catch(() => {}));
  $('btn-mute').addEventListener('click', toggleMute);

  $('btn-pause').addEventListener('click', () => setPauseOpen(true));
  $('btn-pause-close').addEventListener('click', () => setPauseOpen(false));
  $('btn-resume').addEventListener('click', () => setPauseOpen(false));
  $('btn-restart').addEventListener('click', beginNewGame);
  $('btn-to-lobby').addEventListener('click', returnToLobby);
  $('modal-pause').addEventListener('click', (e) => {
    if (e.target === $('modal-pause')) setPauseOpen(false);
  });

  $('btn-log').addEventListener('click', () => setLogOpen(true));
  $('btn-log-close').addEventListener('click', () => setLogOpen(false));
  $('modal-log').addEventListener('click', (e) => {
    if (e.target === $('modal-log')) setLogOpen(false);
  });
}

async function init() {
  updateEndingsLabel();
  bindUIEvents();
  renderer.setScene(LOBBY_SCENE);
  renderer.start(() => input.getState());
  input.setBlocked(true);

  try {
    const res = await fetch('./data/story.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = await res.json();
    if (!parsed?.nodes || !parsed?.start_node || !parsed.nodes[parsed.start_node]) {
      throw new Error('Struktur story.json tidak valid');
    }
    story = parsed;
    $('btn-start').textContent = 'Mulai';
    $('btn-start').disabled = false;
    syncContinueButton();
  } catch (err) {
    console.error('[Tapak Sabana] Gagal memuat story.json:', err);
    $('btn-start').textContent = 'Gagal Muat';
    $('lobby-endings').textContent = 'Gagal memuat data/story.json — jalankan lewat HTTP server lokal.';
  }
}

init();