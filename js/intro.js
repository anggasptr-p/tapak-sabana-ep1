// js/intro.js — Controller Intro Grup Chat + Scene Opening Iconic
const SPEEDS = [1, 2.5];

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
      const rawTyping = typeof msg.typingMs === 'number' ? msg.typingMs : 650;
      const clampedTyping = Math.min(Math.max(rawTyping, 280), 1600);
      scheduleStep(clampedTyping);
      return;
    }

    if (phase === 'typing') {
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
      const rawDelay = typeof nextMsg.delayMs === 'number' ? nextMsg.delayMs : 280;
      const clampedDelay = Math.min(Math.max(rawDelay, 140), 900);
      scheduleStep(clampedDelay);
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
    scheduleStep(220);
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

// --- Controller Scene Opening Iconic (muncul baris per baris, manual lanjut) ---
export function createOpeningController(options = {}) {
  const { eyebrowEl = null, linesEl = null, nextBtn = null } = options;

  let timer = null;
  let lineNodes = [];
  let shownCount = 0;
  let allRevealed = false;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function markReady() {
    allRevealed = true;
    nextBtn?.classList.add('is-ready');
  }

  function scheduleNext(delayMs) {
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      if (document.hidden) {
        scheduleNext(200);
        return;
      }
      if (shownCount < lineNodes.length) {
        lineNodes[shownCount].classList.add('is-shown');
        shownCount += 1;
      }
      if (shownCount < lineNodes.length) {
        scheduleNext(1150);
      } else {
        markReady();
      }
    }, delayMs);
  }

  function resolveLines(intro = {}) {
    if (Array.isArray(intro.opening?.lines) && intro.opening.lines.length > 0) {
      return intro.opening.lines;
    }
    const raw = String(intro.hook || '').trim();
    if (!raw) {
      return ['Di Lawu, jangan mengeluh.', 'Jangan mengucap sumpah.'];
    }
    return raw.split(/(?<=[.!?])\s+/).filter(Boolean);
  }

  function start(intro = {}) {
    stop();
    if (eyebrowEl) {
      eyebrowEl.textContent = intro.opening?.eyebrow || intro.channel || 'CH 04 • 142.850 MHz';
    }
    if (nextBtn) {
      nextBtn.textContent = intro.opening?.cta || 'Masuk ke Malam H-1';
      nextBtn.classList.remove('is-ready');
    }

    const lines = resolveLines(intro);
    lineNodes = [];
    shownCount = 0;
    allRevealed = false;

    if (linesEl) {
      linesEl.innerHTML = '';
      lines.forEach((txt) => {
        const p = document.createElement('p');
        p.className = 'opening-line';
        p.textContent = txt;
        linesEl.appendChild(p);
        lineNodes.push(p);
      });
    }

    if (lineNodes.length === 0) {
      markReady();
      return;
    }
    scheduleNext(220);
  }

  function revealAll() {
    clearTimer();
    lineNodes.forEach((node) => node.classList.add('is-shown'));
    shownCount = lineNodes.length;
    markReady();
  }

  function stop() {
    clearTimer();
  }

  return {
    start,
    revealAll,
    stop,
    isAllRevealed: () => allRevealed
  };
}