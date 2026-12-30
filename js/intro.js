import {
  unlockAudio,
  setMuted,
  playHTBeep,
  playHTStaticBurst,
  playVoiceBlip,
  playChatPing,
  playCheckTick,
  playLowDronePulse,
} from "./audio.js";

const INTRO_SEEN_KEY = "ts_intro_seen";

// Pusat pengaturan tempo (ubah angka di sini kalau mau lebih santai/cepat)
const HOOK_TIMING = {
  charMs: 62,        // jeda per huruf kalimat hook Lawu
  commaPauseMs: 300, // napas pendek habis koma
  dotPauseMs: 550,   // napas dingin habis titik
  holdHookMs: 2400,  // waktu baca diam setelah kalimat selesai
  holdBrandMs: 2200, // waktu tahan judul TAPAK SABANA + siluet 5 orang
};

const CHAT_TIMING = {
  firstBubbleExtraMs: 550, // waktu adaptasi mata dari layar gelap ke UI WA
  baseReadMs: 1150,        // jeda baca dasar tiap bubble
  msPerChar: 46,           // tambahan ~46ms per huruf biar kalimat panjang aman kebaca
  minReadMs: 2400,         // batas bawah jeda antar bubble pendek
  maxReadMs: 6200,         // batas atas biar bubble panjang gak kelamaan bengong
  minTypingMs: 950,        // indikator "mengetik..." minimal
  maxTypingMs: 1650,       // indikator "mengetik..." maksimal
  endBeatMs: 900,          // napas singkat di pesan terakhir sebelum tombol siap
};

const FALLBACK_INTRO = {
  channel: "CH 04 • 142.850 MHz • CETHO",
  hook: "Di Lawu, jangan mengeluh. Jangan mengucap sumpah.",
  quotaLabel: "KUOTA: 6 / 6",
  chatTitle: "Tapak Sabana • Lawu",
  chatSubtitle: "Dimas, Nadia, Bagas, Fajar, Wahyu, Anda",
  dateLabel: "HARI INI",
  unreadCount: 3,
  messages: [
    {
      speakerId: "dimas",
      sender: "Bang Dimas",
      time: "22:36",
      typingMs: 1000,
      delayMs: 0,
      text: "Fix ya. Kuota maksimal 6 orang, 2 eks-Mapala di depan sama belakang. Pantang misah.",
    },
    {
      speakerId: "wahyu",
      sender: "Wahyu",
      time: "22:39",
      typingMs: 1150,
      delayMs: 3600,
      text: "di atas sinyalnya kenceng ga bang? mau upload story nih",
      flag: true,
    },
    {
      speakerId: "rendra",
      sender: "Kamu",
      time: "22:40",
      typingMs: 1100,
      delayMs: 2600,
      text: "Bawa jaket tebel sama sepatu jalur dulu, Yu. Besok gua cek tas lo di basecamp.",
    },
  ],
};

const SENDER_COLORS = {
  dimas: "#53bdeb",
  nadia: "#e09f6d",
  bagas: "#a5b4fc",
  fajar: "#73b082",
  wahyu: "#ef6c6c",
  rendra: "#00a884",
};

export function hasSeenIntro() {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markIntroSeen() {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    // Abaikan jika browser memblokir storage
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeSvgIcon(pathData, viewBox = "0 0 24 24", className = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathData);
  path.setAttribute("fill", "currentColor");
  svg.appendChild(path);
  return svg;
}

function makeDoubleCheck() {
  const wrap = el("span", "wa-ticks");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 18 12");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "10");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", "M1.5 6.2 5 9.7 11.2 2.5M6.8 9.2 8.2 10.6 15.6 2.5");
  p.setAttribute("fill", "none");
  p.setAttribute("stroke", "currentColor");
  p.setAttribute("stroke-width", "1.6");
  p.setAttribute("stroke-linecap", "round");
  p.setAttribute("stroke-linejoin", "round");
  svg.appendChild(p);
  wrap.appendChild(svg);
  return wrap;
}

function makeIosStatusBar(timeText) {
  const bar = el("div", "ios-statusbar");
  bar.appendChild(el("span", "ios-time", timeText));

  const right = el("div", "ios-sys-icons");
  // Sinyal bar (ringan, pure CSS)
  const sig = el("span", "ios-signal");
  sig.append(el("i"), el("i"), el("i"), el("i"));
  // Ikon Wi-Fi SVG tipis
  const wifi = makeSvgIcon(
    "M12 18.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Zm-4.2-3a6 6 0 0 1 8.4 0l1.4-1.4a8 8 0 0 0-11.2 0l1.4 1.4Zm-3.1-3.1a10.4 10.4 0 0 1 14.6 0l1.4-1.4a12.4 12.4 0 0 0-17.4 0l1.4 1.4Z",
    "0 0 24 24",
    "ios-wifi"
  );
  // Baterai iOS
  const batt = el("span", "ios-batt");
  batt.appendChild(el("span", "ios-batt-fill"));

  right.append(sig, wifi, batt);
  bar.appendChild(right);
  return bar;
}

// Pecah 2 kalimat jadi 2 baris rapi di layar potret
function formatHookLines(text) {
  return String(text || "").replace(/\.\s+/g, ".\n");
}

// Hitung waktu baca realistis dari pesan yang BARU tampil (kebal dari delayMs kekecilan di story.json)
function hitungDurasiBaca(msg, isFirstBubble) {
  if (!msg) return 0;
  const extra = isFirstBubble ? CHAT_TIMING.firstBubbleExtraMs : 0;
  if (typeof msg.readMs === "number" && msg.readMs > 0) {
    return msg.readMs + extra;
  }
  const len = (msg.text || "").trim().length;
  const estimasi = CHAT_TIMING.baseReadMs + len * CHAT_TIMING.msPerChar;
  const clamped = Math.min(
    CHAT_TIMING.maxReadMs,
    Math.max(CHAT_TIMING.minReadMs, estimasi)
  );
  return clamped + extra;
}

export function runIntro({ container, loader, onComplete }) {
  const timers = new Set();
  let disposed = false;
  let stage = 0; // 0: audio trigger | 1: HT cold open | 2: iPhone WA screen-rec
  let lastSnap = loader.getSnapshot();
  let introData = { ...FALLBACK_INTRO };
  let speedMultiplier = 1; // 1 = normal santai kebaca | 0.4 = 2.5x cepat
  let playedReadyTick = false;

  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
    return id;
  };

  const clearTimers = () => {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  };

  function syncIntroData(snap) {
    if (snap && snap.story && snap.story.intro) {
      introData = { ...FALLBACK_INTRO, ...snap.story.intro };
    }
  }

  function finish(snap) {
    if (disposed) return;
    disposed = true;
    clearTimers();
    markIntroSeen();
    container.classList.add("intro-fade-out");
    setTimeout(() => {
      container.classList.add("hidden");
      container.classList.remove("intro-fade-out", "is-stage-ht", "is-stage-wa");
      container.replaceChildren();
      onComplete(snap || lastSnap);
    }, 240);
  }

  // Referensi elemen UI yang bereaksi ke progres loader
  let signalFill = null;
  let signalPct = null;
  let loaderStatusEl = null;
  let startTripBtn = null;
  let retryBtn = null;
  let chatDone = false;

  function updateStartState() {
    if (!startTripBtn) return;
    const ready = chatDone && lastSnap.ok;
    startTripBtn.disabled = chatDone && !lastSnap.ok;
    startTripBtn.classList.toggle("is-ready", ready);

    if (retryBtn) {
      retryBtn.classList.toggle("hidden", lastSnap.errors.length === 0);
    }

    if (loaderStatusEl) {
      if (lastSnap.errors.length > 0) {
        loaderStatusEl.textContent = `Gagal muat data (${lastSnap.errors[0]})`;
      } else if (!lastSnap.done) {
        loaderStatusEl.textContent = `Menyiapkan jalur Cetho... ${lastSnap.percent}%`;
      } else if (!chatDone) {
        loaderStatusEl.textContent = "Ketuk layar chat untuk percepat";
      } else {
        loaderStatusEl.textContent = "Perlengkapan & jalur siap • 100%";
      }
    }

    if (lastSnap.ok && !playedReadyTick && stage >= 2) {
      playedReadyTick = true;
      playCheckTick();
    }

    if (!lastSnap.done) {
      startTripBtn.textContent = `Memuat... ${lastSnap.percent}%`;
    } else if (!lastSnap.ok) {
      startTripBtn.textContent = "Koneksi bermasalah";
    } else if (!chatDone) {
      startTripBtn.textContent = "Lewati Chat";
    } else {
      startTripBtn.textContent = "Mulai Pendakian";
    }
  }

  function onLoaderUpdate(snap) {
    if (disposed) return;
    lastSnap = snap;
    syncIntroData(snap);
    if (signalFill) signalFill.style.width = `${snap.percent}%`;
    if (signalPct) signalPct.textContent = `${snap.percent}%`;
    updateStartState();
  }

  // === LAPIS 0: Trigger Audio Simpel ===
  function showStage0() {
    stage = 0;
    container.classList.remove("hidden", "is-stage-ht", "is-stage-wa");
    container.replaceChildren();

    const wrap = el("div", "intro-stage intro-tap");
    wrap.append(
      el("p", "intro-tag", "PASANG EARPHONE"),
      el("h2", "intro-tap-title", "TAPAK SABANA"),
      el("p", "intro-sub", "Ketuk di mana saja untuk memulai")
    );

    const muteBtn = el("button", "intro-link-btn", "Tanpa suara");
    muteBtn.type = "button";

    const begin = (muteChoice) => {
      setMuted(muteChoice);
      if (!muteChoice) {
        unlockAudio();
        playHTBeep();
      }
      loader.start(onLoaderUpdate);
      showStage1();
    };

    wrap.addEventListener("click", () => begin(false));
    muteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      begin(true);
    });

    wrap.appendChild(muteBtn);
    container.appendChild(wrap);
  }

  // === LAPIS 1: Cold Open Lawu (Tanpa Border, Gelap Pekat, Serif Mistis) ===
  function showStage1() {
    stage = 1;
    clearTimers();
    container.classList.add("is-stage-ht");
    container.classList.remove("is-stage-wa");
    container.replaceChildren();

    const wrap = el("div", "intro-stage intro-ht");
    const topBar = el("div", "intro-topbar");
    topBar.appendChild(el("span", "intro-channel", introData.channel));

    const skipBtn = el("button", "intro-skip-btn", "Lewati");
    skipBtn.type = "button";
    skipBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      showStage2();
    });
    topBar.appendChild(skipBtn);

    const center = el("div", "intro-ht-center");
    const hookText = el("p", "intro-hook", "");
    const titleReveal = el("div", "intro-title-reveal hidden");
    const silRow = el("div", "intro-silhouettes");
    for (let i = 0; i < 5; i++) {
      const fig = el("div", "sil-fig");
      fig.append(el("span", "sil-head"), el("span", "sil-body"));
      silRow.appendChild(fig);
    }
    titleReveal.append(
      el("p", "intro-quota", introData.quotaLabel),
      silRow,
      el("h1", "intro-brand", "TAPAK SABANA"),
      el("p", "intro-ep", "EPISODE 1 • KAKI LAWU")
    );
    center.append(hookText, titleReveal);

    const signalWrap = el("div", "intro-signal");
    const track = el("div", "signal-track");
    signalFill = el("div", "signal-fill");
    track.appendChild(signalFill);
    signalPct = el("span", "signal-pct", `${lastSnap.percent}%`);
    signalWrap.append(track, signalPct);

    wrap.append(topBar, center, signalWrap);
    container.appendChild(wrap);
    onLoaderUpdate(lastSnap);

    const line = formatHookLines(introData.hook);
    let i = 0;
    const typeNext = () => {
      if (i <= line.length) {
        hookText.textContent = line.slice(0, i);
        const ch = i > 0 ? line[i - 1] : "";
        if (ch && ch !== " " && ch !== "\n" && i % 3 === 0) {
          playVoiceBlip("ht");
        }
        let stepMs = HOOK_TIMING.charMs;
        if (ch === ",") stepMs += HOOK_TIMING.commaPauseMs;
        else if (ch === "." && i < line.length) stepMs += HOOK_TIMING.dotPauseMs;
        i += 1;
        later(typeNext, stepMs);
      } else {
        later(revealBrand, HOOK_TIMING.holdHookMs);
      }
    };

    const revealBrand = () => {
      playLowDronePulse();
      playHTStaticBurst(0.16);
      wrap.classList.add("intro-glitch");
      hookText.classList.add("hidden");
      titleReveal.classList.remove("hidden");
      later(() => wrap.classList.remove("intro-glitch"), 150);
      later(() => showStage2(), HOOK_TIMING.holdBrandMs);
    };

    typeNext();
  }

  // === LAPIS 2: Simulasi Rekaman Layar WhatsApp iPhone (Dark Mode) ===
  function showStage2() {
    stage = 2;
    clearTimers();
    container.classList.remove("is-stage-ht");
    container.classList.add("is-stage-wa");
    signalFill = null;
    signalPct = null;
    container.replaceChildren();

    const msgs = introData.messages || [];
    let msgIdx = 0;
    let lastSenderId = null;
    let isTyping = false;
    let stepTimer = null;
    chatDone = false;

    const screenWrap = el("div", "ios-wa-shell");
    const phone = el("div", "ios-wa-phone");

    // Status bar iPhone + titik REC halus
    const statusBar = makeIosStatusBar("22:41");
    const recBadge = el("span", "ios-rec-pill", "REC");
    statusBar.insertBefore(recBadge, statusBar.children[1]);

    // Header WA iOS
    const header = el("div", "wa-header");
    const backWrap = el("div", "wa-back");
    const chev = makeSvgIcon(
      "M15.4 4.6 8 12l7.4 7.4-1.4 1.4L5.2 12 14 3.2l1.4 1.4Z",
      "0 0 24 24",
      "wa-chev"
    );
    backWrap.append(chev, el("span", "wa-unread", String(introData.unreadCount || 3)));

    const avatar = el("div", "wa-avatar", "TS");
    const meta = el("div", "wa-meta");
    const titleEl = el("div", "wa-title", introData.chatTitle);
    const subEl = el("div", "wa-subtitle", introData.chatSubtitle);
    meta.append(titleEl, subEl);

    const headerActions = el("div", "wa-header-actions");
    const speedBtn = el("button", "wa-mini-pill", "1x");
    speedBtn.type = "button";
    speedBtn.setAttribute("aria-label", "Percepat rekaman chat");
    headerActions.appendChild(speedBtn);

    header.append(backWrap, avatar, meta, headerActions);

    // Body chat dengan wallpaper doodle gelap khas WA iOS
    const chatBody = el("div", "wa-body");
    chatBody.appendChild(el("div", "wa-date-pill", introData.dateLabel || "HARI INI"));
    chatBody.appendChild(
      el("div", "wa-system-note", "Pesan dan panggilan terenkripsi secara end-to-end. Grup pendakian privat.")
    );

    // Indikator mengetik (3 titik bergerak)
    const typingRow = el("div", "wa-bubble is-in is-typing hidden");
    const typingSender = el("span", "wa-sender");
    const dots = el("div", "wa-dots");
    dots.append(el("i"), el("i"), el("i"));
    typingRow.append(typingSender, dots);
    chatBody.appendChild(typingRow);

    // Bottom composer WA iOS (visual realistik)
    const composer = el("div", "wa-composer");
    composer.append(
      el("span", "wa-plus", "+"),
      el("div", "wa-input-pill", "Ketik pesan"),
      makeSvgIcon(
        "M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a1 1 0 1 0-2 0 3 3 0 0 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.1A5 5 0 0 0 17 11Z",
        "0 0 24 24",
        "wa-mic"
      )
    );

    // Strip progres & tombol berangkat super simpel di bawah frame
    const bottomDock = el("div", "wa-dock");
    loaderStatusEl = el("p", "wa-dock-status", "");
    const dockBtns = el("div", "wa-dock-btns");
    retryBtn = el("button", "intro-retry-btn hidden", "Muat Ulang");
    retryBtn.type = "button";
    retryBtn.addEventListener("click", () => {
      playHTBeep();
      loader.retry(onLoaderUpdate);
    });

    startTripBtn = el("button", "wa-cta-btn", "Lewati Chat");
    startTripBtn.type = "button";
    startTripBtn.addEventListener("click", () => {
      if (!chatDone) {
        revealAllMessages();
        return;
      }
      if (!lastSnap.ok) return;
      playHTBeep();
      finish(lastSnap);
    });
    dockBtns.append(retryBtn, startTripBtn);
    bottomDock.append(loaderStatusEl, dockBtns);

    // Home indicator iPhone
    const homeBar = el("div", "ios-homebar");

    phone.append(statusBar, header, chatBody, composer, bottomDock, homeBar);
    screenWrap.appendChild(phone);
    container.appendChild(screenWrap);

    function scrollBottom() {
      chatBody.scrollTop = chatBody.scrollHeight;
    }

    function cancelStep() {
      if (stepTimer) {
        clearTimeout(stepTimer);
        timers.delete(stepTimer);
        stepTimer = null;
      }
    }

    function renderBubble(msg, silent = false) {
      const isSelf = msg.speakerId === "rendra";
      const isFirstInStreak = lastSenderId !== msg.speakerId;
      lastSenderId = msg.speakerId;

      const bubble = el(
        "div",
        `wa-bubble ${isSelf ? "is-out" : "is-in"} ${isFirstInStreak ? "has-tail" : ""} ${msg.flag ? "is-flag" : ""}`
      );

      if (!isSelf && isFirstInStreak) {
        const sender = el("span", "wa-sender", msg.sender);
        sender.style.color = SENDER_COLORS[msg.speakerId] || "#8fa3b5";
        bubble.appendChild(sender);
      }

      const content = el("div", "wa-msg-line");
      content.appendChild(el("span", "wa-text", msg.text));

      const stamp = el("span", "wa-stamp");
      stamp.appendChild(el("span", "wa-time", msg.time || "22:41"));
      if (isSelf) stamp.appendChild(makeDoubleCheck());
      content.appendChild(stamp);

      bubble.appendChild(content);
      chatBody.insertBefore(bubble, typingRow);
      scrollBottom();

      // Update jam status bar ngikutin pesan terbaru
      const clock = statusBar.querySelector(".ios-time");
      if (clock && msg.time) clock.textContent = msg.time;

      if (!silent) {
        playChatPing();
        later(() => playVoiceBlip(msg.speakerId), 55);
      }
    }

    function finishChat() {
      isTyping = false;
      typingRow.classList.add("hidden");
      subEl.textContent = introData.chatSubtitle;
      subEl.classList.remove("is-typing-text");
      recBadge.classList.add("is-done");
      chatDone = true;
      updateStartState();
    }

    function revealAllMessages() {
      cancelStep();
      while (msgIdx < msgs.length) {
        renderBubble(msgs[msgIdx], true);
        msgIdx += 1;
      }
      finishChat();
    }

    function scheduleNext(immediate = false) {
      cancelStep();
      if (msgIdx >= msgs.length) {
        // Napas pendek setelah pesan terakhir biar gak langsung kepotong
        stepTimer = later(() => {
          stepTimer = null;
          finishChat();
        }, Math.round(CHAT_TIMING.endBeatMs * speedMultiplier));
        return;
      }

      const prevMsg = msgIdx > 0 ? msgs[msgIdx - 1] : null;
      const nextMsg = msgs[msgIdx];

      const readPrevMs = hitungDurasiBaca(prevMsg, msgIdx === 1);
      const typingDurRaw = Math.min(
        CHAT_TIMING.maxTypingMs,
        Math.max(CHAT_TIMING.minTypingMs, nextMsg.typingMs ?? 1100)
      );
      const totalCycleMs = Math.max(
        readPrevMs,
        (nextMsg.delayMs ?? 0) + (nextMsg.typingMs ?? 0)
      );
      const delayRaw = Math.max(750, totalCycleMs - typingDurRaw);

      const delay = immediate ? 30 : Math.round(delayRaw * speedMultiplier);
      const typingDur = immediate ? 180 : Math.round(typingDurRaw * speedMultiplier);

      if (!isTyping) {
        stepTimer = later(() => {
          stepTimer = null;
          if (nextMsg.speakerId === "rendra") {
            subEl.textContent = "mengetik balasan...";
            subEl.classList.add("is-typing-text");
            typingRow.classList.add("hidden");
          } else {
            subEl.textContent = `${nextMsg.sender} sedang mengetik...`;
            subEl.classList.add("is-typing-text");
            typingSender.textContent = nextMsg.sender;
            typingSender.style.color = SENDER_COLORS[nextMsg.speakerId] || "#8fa3b5";
            typingRow.classList.remove("hidden");
            scrollBottom();
          }
          isTyping = true;

          stepTimer = later(() => {
            stepTimer = null;
            typingRow.classList.add("hidden");
            subEl.textContent = introData.chatSubtitle;
            subEl.classList.remove("is-typing-text");
            isTyping = false;

            renderBubble(nextMsg, false);
            msgIdx += 1;
            scheduleNext(false);
          }, typingDur);
        }, delay);
      }
    }

    // Ketuk area chat -> langsung lompat tampilkan pesan berikutnya
    chatBody.addEventListener("click", () => {
      if (chatDone) return;
      cancelStep();
      typingRow.classList.add("hidden");
      subEl.textContent = introData.chatSubtitle;
      subEl.classList.remove("is-typing-text");
      isTyping = false;
      if (msgIdx < msgs.length) {
        renderBubble(msgs[msgIdx], false);
        msgIdx += 1;
      }
      if (msgIdx >= msgs.length) finishChat();
      else scheduleNext(false);
    });

    speedBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      speedMultiplier = speedMultiplier === 1 ? 0.4 : 1;
      speedBtn.textContent = speedMultiplier === 1 ? "1x" : "2.5x";
    });

    onLoaderUpdate(lastSnap);
    // Mulai auto-play seperti rekaman layar iPhone
    if (msgs.length > 0) {
      renderBubble(msgs[0], false);
      msgIdx = 1;
      scheduleNext(false);
    } else {
      finishChat();
    }
  }

  showStage0();
}