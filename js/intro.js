// js/intro.js — Controller Intro Grup Chat + Scene Opening Typewriter
const SPEEDS = [1, 2.5];
const DELAY_MIN_MS = 250;
const DELAY_MAX_MS = 3000;
const TYPING_MIN_MS = 350;
const TYPING_MAX_MS = 3500;

const clamp = (val, min, max) => Math.min(Math.max(val, min), max);

// Fallback otomatis kalau delayMs / typingMs tidak ditulis di story.json
const calcFallbackDelay = (prevText = '') =>
  clamp(Math.round(680 + Array.from(String(prevText)).length * 7.5), 800, 1500);

const calcFallbackTyping = (text = '') =>
  clamp(Math.round(520 + Array.from(String(text)).length * 10), 800, 1800);

export function createIntroController(options = {}) {
  const {
    channelEl = null,
    titleEl = null,
    subtitleEl = null,
    quotaEl = null,
    dateEl = null,
    progressEl = null,
    messagesEl = null,
    speedBtn = null,
    replayBtn = null,
    onPing = () => {},
    onInteract = () => {}
  } = options;

  let speedIdx = 0;
  let speed = SPEEDS[0];
  let messages = [];
  let colorMap = {};
  let lastIntro = {};
  let lastCharacters = [];
  let index = 0;
  let phase = 'idle'; // 'idle' | 'gap' | 'typing' | 'done'

  let timer = null;
  let stepStartTs = 0;
  let stepBaseMs = 0;
  let stepElapsedBase = 0;
  let typingNode = null;

  function syncSpeedUi() {
    if (!speedBtn) return;
    speedBtn.textContent = `${speed}x`;
    speedBtn.classList.toggle('is-active', speed > 1);
  }

  function syncProgress() {
    if (!progressEl) return;
    const total = messages.length;
    progressEl.textContent =
      phase === 'done' ? `${total} / ${total} • Selesai` : `${Math.min(index, total)} / ${total}`;
  }

  function scrollToBottom(force = false) {
    if (!messagesEl) return;
    const dist = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight;
    if (force || dist < 120) {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function removeTyping() {
    if (typingNode) {
      typingNode.remove();
      typingNode = null;
    }
  }

  function showTyping(msg) {
    removeTyping();
    if (!messagesEl) return;

    const wrap = document.createElement('div');
    wrap.className = `typing-indicator${msg.speakerId === 'rendra' ? ' is-self' : ''}`;

    const label = document.createElement('span');
    label.style.color = colorMap[msg.speakerId] || '';
    label.textContent = `${msg.sender || 'Seseorang'} sedang mengetik`;

    const dots = document.createElement('span');
    dots.className = 'typing-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.append(
      document.createElement('i'),
      document.createElement('i'),
      document.createElement('i')
    );

    wrap.append(label, dots);
    typingNode = wrap;
    messagesEl.appendChild(wrap);
    scrollToBottom(false);
  }

  function appendMessage(msg) {
    if (!messagesEl) return;

    const bubble = document.createElement('div');
    bubble.className =
      `chat-bubble${msg.speakerId === 'rendra' ? ' is-self' : ''}${msg.flag ? ' is-flagged' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'chat-meta';

    const sender = document.createElement('span');
    sender.className = 'chat-sender';
    sender.style.color = colorMap[msg.speakerId] || '#cbd5e1';
    sender.textContent = msg.sender || '';

    const time = document.createElement('span');
    time.className = 'chat-time';
    time.textContent = msg.time || '';

    const body = document.createElement('div');
    body.textContent = msg.text || '';

    meta.append(sender, time);
    bubble.append(meta, body);
    messagesEl.appendChild(bubble);
    scrollToBottom(true);
    onPing();
  }

  function scheduleStep(baseMs) {
    clearTimer();
    stepBaseMs = Math.max(40, baseMs);
    stepElapsedBase = 0;
    stepStartTs = performance.now();
    timer = setTimeout(onStepComplete, stepBaseMs / speed);
  }

  function onStepComplete() {
    timer = null;
    if (index >= messages.length) {
      removeTyping();
      phase = 'done';
      syncProgress();
      return;
    }

    const msg = messages[index];
    if (phase === 'gap') {
      phase = 'typing';
      showTyping(msg);
      const typingMs =
        typeof msg.typingMs === 'number'
          ? clamp(msg.typingMs, TYPING_MIN_MS, TYPING_MAX_MS)
          : calcFallbackTyping(msg.text);
      scheduleStep(typingMs);
      return;
    }

    if (phase === 'typing') {
      const prevText = msg.text || '';
      removeTyping();
      appendMessage(msg);
      index += 1;
      syncProgress();

      if (index >= messages.length) {
        phase = 'done';
        syncProgress();
        return;
      }

      phase = 'gap';
      const nextMsg = messages[index];
      const delayMs =
        typeof nextMsg.delayMs === 'number'
          ? clamp(nextMsg.delayMs, DELAY_MIN_MS, DELAY_MAX_MS)
          : calcFallbackDelay(prevText);
      scheduleStep(delayMs);
    }
  }

  function toggleSpeed() {
    onInteract();
    if (timer !== null) {
      const now = performance.now();
      stepElapsedBase += (now - stepStartTs) * speed;
      stepStartTs = now;
    }

    speedIdx = (speedIdx + 1) % SPEEDS.length;
    speed = SPEEDS[speedIdx];
    syncSpeedUi();

    if (timer !== null) {
      const remainingBase = Math.max(0, stepBaseMs - stepElapsedBase);
      clearTimer();
      timer = setTimeout(onStepComplete, remainingBase / speed);
    }
  }

  function stop() {
    clearTimer();
    removeTyping();
    phase = 'idle';
  }

  function start(intro = {}, characters = []) {
    stop();
    lastIntro = intro || {};
    lastCharacters = Array.isArray(characters) ? characters : [];

    if (channelEl) channelEl.textContent = lastIntro.channel || '';
    if (titleEl) titleEl.textContent = lastIntro.chatTitle || '';
    if (subtitleEl) subtitleEl.textContent = lastIntro.chatSubtitle || '';
    if (quotaEl) quotaEl.textContent = lastIntro.quotaLabel || '';
    if (dateEl) dateEl.textContent = lastIntro.dateLabel || '';

    colorMap = {};
    lastCharacters.forEach((c) => {
      colorMap[c.id] = c.color;
    });

    messages = Array.isArray(lastIntro.messages) ? lastIntro.messages : [];
    index = 0;

    if (messagesEl) messagesEl.innerHTML = '';
    syncSpeedUi();

    if (messages.length === 0) {
      phase = 'done';
      syncProgress();
      return;
    }

    phase = 'gap';
    syncProgress();
    const firstDelay =
      typeof messages[0].delayMs === 'number'
        ? clamp(messages[0].delayMs, DELAY_MIN_MS, DELAY_MAX_MS)
        : calcFallbackDelay('');
    scheduleStep(firstDelay);
  }

  function replay() {
    onInteract();
    start(lastIntro, lastCharacters);
  }

  speedBtn?.addEventListener('click', toggleSpeed);
  replayBtn?.addEventListener('click', replay);
  syncSpeedUi();

  return { start, replay, stop, toggleSpeed };
}

// --- Controller Scene Opening Iconic (efek mesin ketik, manual lanjut) ---
export function createOpeningController(options = {}) {
  const { eyebrowEl = null, linesEl = null, nextBtn = null } = options;

  let timer = null;
  let lineNodes = [];
  let lines = [];
  let lineChars = [];
  let lineIdx = 0;
  let charIdx = 0;
  let charMs = 52;
  let linePauseMs = 720;
  let allRevealed = false;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function clearCursors() {
    lineNodes.forEach((node) => node.classList.remove('is-typing'));
  }

  function markReady() {
    clearCursors();
    allRevealed = true;
    nextBtn?.classList.add('is-ready');
  }

  function getCharDelay(ch) {
    if (ch === ',' || ch === ';' || ch === ':') return charMs + 160;
    if (ch === '.' || ch === '!' || ch === '?' || ch === '…') return charMs + 260;
    return charMs;
  }

  function scheduleTick(delayMs) {
    clearTimer();
    timer = setTimeout(tick, delayMs);
  }

  function tick() {
    timer = null;
    if (document.hidden) {
      scheduleTick(120);
      return;
    }
    if (lineIdx >= lineNodes.length) {
      markReady();
      return;
    }

    const node = lineNodes[lineIdx];
    const chars = lineChars[lineIdx];
    if (charIdx === 0) {
      clearCursors();
      node.classList.add('is-shown', 'is-typing');
    }

    charIdx += 1;
    node.textContent = chars.slice(0, charIdx).join('');

    if (charIdx < chars.length) {
      scheduleTick(getCharDelay(chars[charIdx - 1]));
      return;
    }

    node.classList.remove('is-typing');
    lineIdx += 1;
    charIdx = 0;

    if (lineIdx < lineNodes.length) {
      scheduleTick(linePauseMs);
    } else {
      markReady();
    }
  }

  function resolveLines(intro = {}) {
    if (Array.isArray(intro.opening?.lines) && intro.opening.lines.length > 0) {
      return intro.opening.lines.map((l) => String(l));
    }
    const raw = String(intro.hook || '').trim();
    if (!raw) {
      return ['Di Lawu, jangan mengeluh.', 'Jangan mengucap sumpah.'];
    }
    return raw.split(/(?<=[.!?])\s+/).filter(Boolean);
  }

  function start(intro = {}) {
    stop();
    const cfg = intro.opening || {};
    charMs = typeof cfg.charMs === 'number' ? clamp(cfg.charMs, 25, 140) : 52;
    linePauseMs = typeof cfg.linePauseMs === 'number' ? clamp(cfg.linePauseMs, 200, 2000) : 720;

    if (eyebrowEl) {
      eyebrowEl.textContent = cfg.eyebrow || intro.channel || 'CH 04 • 142.850 MHz';
    }
    if (nextBtn) {
      nextBtn.textContent = cfg.cta || 'Buka Grup Chat';
      nextBtn.classList.remove('is-ready');
    }

    lines = resolveLines(intro);
    lineChars = lines.map((txt) => Array.from(txt));
    lineNodes = [];
    lineIdx = 0;
    charIdx = 0;
    allRevealed = false;

    if (linesEl) {
      linesEl.innerHTML = '';
      lines.forEach(() => {
        const p = document.createElement('p');
        p.className = 'opening-line';
        linesEl.appendChild(p);
        lineNodes.push(p);
      });
    }

    if (lineNodes.length === 0) {
      markReady();
      return;
    }
    scheduleTick(280);
  }

  function revealAll() {
    clearTimer();
    lineNodes.forEach((node, i) => {
      node.textContent = lines[i] || '';
      node.classList.add('is-shown');
      node.classList.remove('is-typing');
    });
    lineIdx = lineNodes.length;
    charIdx = 0;
    markReady();
  }

  function stop() {
    clearTimer();
    clearCursors();
  }

  return {
    start,
    revealAll,
    stop,
    isAllRevealed: () => allRevealed
  };
}