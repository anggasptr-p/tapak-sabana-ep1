// js/main.js — Bootstrap Tapak Sabana Ep. 1 (Patched)
import { enterImmersiveMode, toggleFullscreen, bindFullscreenState } from './display.js';
import { createInputController } from './input.js';
import { createSceneRenderer } from './renderer.js';

const SAVE_KEY = 'tapak_sabana_ep1_save_v1';
const ENDINGS_KEY = 'tapak_sabana_ep1_endings_v1';
const TOTAL_ENDINGS = 4;

const $ = (id) => document.getElementById(id);

let story = null;
let state = {};
let currentNodeId = null;
let dialogLog = [];
let muted = false;
let flashlightState = false;

let fullText = '';
let typedLen = 0;
let typeTimer = null;
let introTimers = [];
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
    // Abaikan jika storage penuh / diblokir mode privat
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

function toggleMute() {
  muted = !muted;
  $('btn-mute').classList.toggle('is-active', muted);
  $('btn-mute').textContent = muted ? 'OFF' : 'SFX';
  // Hook audio.setMuted(muted) di sini saat js/audio.js sudah dipasang
}

function showScreen(name) {
  $('screen-lobby').classList.toggle('is-active', name === 'lobby');
  $('screen-intro').classList.toggle('is-active', name === 'intro');
  $('game-hud').hidden = name !== 'game';
  input.setBlocked(name !== 'game' || pauseOpen || logOpen);
}

const renderer = createSceneRenderer($('scene-canvas'), {
  assetBase: './assets/',
  maxDpr: 1.25
});

const input = createInputController({
  dragArea: $('scene-canvas'),
  buttons: {
    walk: $('btn-walk'),
    lookBack: $('btn-look-back'),
    flashlight: $('btn-flashlight'),
    advance: $('btn-advance')
  },
  onAdvance: () => handleAdvance(),
  onToggleFlashlight: (val) => {
    flashlightState = Boolean(val);
    persistSave();
    // Hook audio.playClick() di sini saat js/audio.js sudah dipasang
  },
  onChoice: (idx) => {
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

function clearTypewriter() {
  if (typeTimer !== null) {
    clearInterval(typeTimer);
    typeTimer = null;
  }
}

function clearInsert() {
  const fig = $('insert-overlay');
  const img = $('insert-img');
  const cap = $('insert-caption');
  img.onload = null;
  img.onerror = null;
  img.hidden = false;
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

    const keySpan = document.createElement('span');
    keySpan.className = 'choice-key';
    keySpan.textContent = String(idx + 1);

    const labelSpan = document.createElement('span');
    labelSpan.textContent = ch.label;

    btn.appendChild(keySpan);
    btn.appendChild(labelSpan);
    btn.addEventListener('click', () => pickChoice(ch));
    panel.appendChild(btn);
  });
}

function returnToLobby() {
  clearIntroTimers();
  clearTypewriter();
  clearInsert();
  setPauseOpen(false);
  setLogOpen(false);
  currentNodeId = null;
  setFlashlight(false);
  input.setChoiceOpen(false);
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

  $('hud-location').textContent = node.location || node.chapter || '';
  $('dialogue-speaker').textContent = node.speaker || '';

  const ht = $('hud-ht');
  ht.classList.toggle('is-ht-active', Boolean(scene.htActive));
  ht.classList.toggle('is-ht-green', scene.htGlow === 'green');

  const mentalPct = Math.max(0, Math.min(100, state.tekanan_mental_tim || 0));
  $('mental-fill').style.width = `${mentalPct}%`;

  updateInsert(scene);

  dialogLog.push({
    speaker: node.speaker || '',
    location: node.location || node.chapter || '',
    text: node.text || ''
  });

  if (node.ending && state.pilihan_akhir) {
    const prev = loadJSON(ENDINGS_KEY, []);
    const unlocked = new Set(Array.isArray(prev) ? prev : []);
    unlocked.add(state.pilihan_akhir);
    saveJSON(ENDINGS_KEY, Array.from(unlocked));
    removeSave();
  } else {
    persistSave();
  }

  clearTypewriter();
  fullText = node.text || '';
  typedLen = 0;
  $('dialogue-box').scrollTop = 0;
  $('dialogue-text').textContent = '';
  $('choice-panel').classList.add('is-hidden');
  input.setChoiceOpen(false);
  $('dialogue-next-cue').textContent = '...';

  typeTimer = setInterval(() => {
    if (document.hidden || pauseOpen || logOpen) return;
    typedLen += 2;
    if (typedLen >= fullText.length) {
      $('dialogue-text').textContent = fullText;
      clearTypewriter();
      renderChoices(node);
    } else {
      $('dialogue-text').textContent = fullText.slice(0, typedLen);
    }
  }, 18);
}

function handleAdvance() {
  const node = story?.nodes?.[currentNodeId];
  if (!node) return;
  if (typedLen < fullText.length) {
    clearTypewriter();
    typedLen = fullText.length;
    $('dialogue-text').textContent = fullText;
    renderChoices(node);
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

function clearIntroTimers() {
  introTimers.forEach(clearTimeout);
  introTimers = [];
}

function startIntroChat() {
  clearIntroTimers();
  const intro = story.intro;
  $('intro-channel').textContent = intro.channel || '';
  $('intro-title').textContent = intro.chatTitle || '';
  $('intro-subtitle').textContent = intro.chatSubtitle || '';
  $('intro-quota').textContent = intro.quotaLabel || '';
  $('intro-hook').textContent = intro.hook || '';
  $('intro-date').textContent = intro.dateLabel || '';

  const wrap = $('intro-messages');
  wrap.innerHTML = '';

  const colorMap = {};
  (story.characters || []).forEach((c) => {
    colorMap[c.id] = c.color;
  });

  let delay = 200;
  (intro.messages || []).forEach((m) => {
    const t = setTimeout(() => {
      const bubble = document.createElement('div');
      bubble.className = `chat-bubble${m.speakerId === 'rendra' ? ' is-self' : ''}${m.flag ? ' is-flagged' : ''}`;
      bubble.innerHTML =
        `<div class="chat-meta">` +
        `<span class="chat-sender" style="color:${colorMap[m.speakerId] || '#cbd5e1'}">${escapeHtml(m.sender)}</span>` +
        `<span class="chat-time">${escapeHtml(m.time)}</span>` +
        `</div>` +
        `<div>${escapeHtml(m.text)}</div>`;
      wrap.appendChild(bubble);
      wrap.scrollTop = wrap.scrollHeight;
    }, delay);
    introTimers.push(t);
    delay += Math.min((m.delayMs || 300) + (m.typingMs || 500) * 0.65, 950);
  });
}

function beginNewGame() {
  if (!story) return;
  clearIntroTimers();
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

  $('btn-start').addEventListener('click', async () => {
    if (!story) return;
    await enterImmersiveMode({ lockLandscape: true }).catch(() => {});
    showScreen('intro');
    startIntroChat();
  });

  $('btn-continue').addEventListener('click', async () => {
    const saved = getValidSave();
    if (!saved) {
      syncContinueButton();
      return;
    }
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

  $('btn-intro-next').addEventListener('click', beginNewGame);
  $('btn-intro-skip').addEventListener('click', beginNewGame);

  $('dialogue-box').addEventListener('click', () => {
    const sel = window.getSelection ? window.getSelection() : null;
    if (sel && sel.toString().length > 0) return;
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
  renderer.start(() => input.getState());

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
