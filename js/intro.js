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

const FALLBACK_INTRO = {
  channel: "CH 04 • 142.850 MHz • CETHO",
  hook: "Di Lawu, jangan mengeluh. Jangan mengucap sumpah.",
  quotaLabel: "KUOTA: 6 / 6",
  chatTitle: "GRUP: TAPAK SABANA • 22:41 WIB",
  messages: [
    {
      speakerId: "dimas",
      sender: "Bang Dimas",
      text: "Fix ya, kuota maksimal 6 orang. 2 eks-Mapala di depan sama belakang. Pantang misah dari barisan.",
    },
    {
      speakerId: "nadia",
      sender: "Nadia",
      text: "Siap Bang, logistik & nesting udah aman di carrier.",
    },
    {
      speakerId: "bagas",
      sender: "Bagas",
      text: "Siap. Senter kepala + baterai cadangan beres.",
    },
    {
      speakerId: "fajar",
      sender: "Fajar",
      text: "Aman, tinggal tunggu titik kumpul basecamp Cetho.",
    },
    {
      speakerId: "wahyu",
      sender: "Wahyu",
      text: "Bang, di atas nanti sinyalnya kenceng nggak? Buat upload story nih.",
    },
    {
      speakerId: "rendra",
      sender: "Bang Rendra (Kamu)",
      text: "...Bawa jaket tebel sama sepatu jalur dulu, Yu.",
    },
  ],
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

export function runIntro({ container, loader, onComplete }) {
  const timers = new Set();
  const readyChecked = new Set();
  let disposed = false;
  let stage = 0; // 0: audio trigger | 1: HT cold open | 2: chat & checklist
  let lastSnap = loader.getSnapshot();
  let chatIndex = 0;
  let chatFinished = false;
  let introData = { ...FALLBACK_INTRO };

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
      container.classList.remove("intro-fade-out");
      container.replaceChildren();
      onComplete(snap || lastSnap);
    }, 280);
  }

  // Referensi elemen yang diperbarui oleh loader
  let signalFill = null;
  let signalPct = null;
  let checklistBox = null;
  let errorRow = null;
  let startTripBtn = null;

  function updateLoaderUI(snap) {
    lastSnap = snap;
    syncIntroData(snap);

    if (signalFill) signalFill.style.width = `${snap.percent}%`;
    if (signalPct) signalPct.textContent = `${snap.percent}%`;

    if (checklistBox) {
      checklistBox.replaceChildren();
      for (const g of snap.groups) {
        if (g.status === "ready" && !readyChecked.has(g.id)) {
          readyChecked.add(g.id);
          if (stage >= 1) playCheckTick();
        }
        const row = el("div", `check-item is-${g.status}`);
        const mark = g.status === "ready" ? "[✓]" : g.status === "error" ? "[!]" : "[ ]";
        row.append(
          el("span", "check-mark", mark),
          el("span", "check-label", g.label)
        );
        checklistBox.appendChild(row);
      }
    }

    if (errorRow) {
      errorRow.replaceChildren();
      if (snap.errors.length > 0) {
        errorRow.classList.remove("hidden");
        const msg = el("span", "intro-err-msg", `Gagal muat: ${snap.errors[0]}`);
        const retryBtn = el("button", "intro-retry-btn", "Coba Muat Ulang");
        retryBtn.type = "button";
        retryBtn.addEventListener("click", () => {
          playHTBeep();
          loader.retry(onLoaderUpdate);
        });
        errorRow.append(msg, retryBtn);
      } else {
        errorRow.classList.add("hidden");
      }
    }

    updateStartTripState();
  }

  function onLoaderUpdate(snap) {
    if (disposed) return;
    updateLoaderUI(snap);
  }

  function updateStartTripState() {
    if (!startTripBtn) return;
    const ready = chatFinished && lastSnap.ok;
    startTripBtn.disabled = !ready;
    if (!lastSnap.done) {
      startTripBtn.textContent = "Menyiapkan perlengkapan...";
    } else if (!lastSnap.ok) {
      startTripBtn.textContent = "Periksa koneksi lalu muat ulang";
    } else if (!chatFinished) {
      startTripBtn.textContent = "Baca chat dulu atau tekan Lewati";
    } else {
      startTripBtn.textContent = "BERANGKAT KE BASECAMP CETHO";
    }
  }

  function showStage0() {
    stage = 0;
    container.classList.remove("hidden");
    container.replaceChildren();

    const wrap = el("div", "intro-stage intro-tap");
    wrap.append(
      el("p", "intro-tag", "[ PASANG EARPHONE ]"),
      el("h2", "intro-tap-title", "Ketuk layar untuk memulai"),
      el("p", "intro-sub", "Menyalakan transmisi HT & jalur Candi Cetho")
    );

    const muteBtn = el("button", "intro-link-btn", "Mulai tanpa suara");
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

  function showStage1() {
    stage = 1;
    clearTimers();
    container.replaceChildren();

    const wrap = el("div", "intro-stage intro-ht");
    const topBar = el("div", "intro-topbar");
    topBar.appendChild(el("span", "intro-channel", introData.channel));

    const skipBtn = el("button", "intro-skip-btn hidden", "Lewati");
    skipBtn.type = "button";
    skipBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (lastSnap.ok) finish(lastSnap);
      else showStage2(true);
    });
    topBar.appendChild(skipBtn);

    const center = el("div", "intro-ht-center");
    const hookText = el("p", "intro-hook", "");
    const titleReveal = el("div", "intro-title-reveal hidden");
    const silhouetteRow = el("div", "intro-silhouettes");
    for (let i = 0; i < 5; i++) {
      const fig = el("div", "sil-fig");
      fig.append(el("span", "sil-head"), el("span", "sil-body"));
      silhouetteRow.appendChild(fig);
    }
    titleReveal.append(
      el("p", "intro-quota", introData.quotaLabel),
      silhouetteRow,
      el("h1", "intro-brand", "TAPAK SABANA"),
      el("p", "intro-ep", "EPISODE 1 • SUMPAH DI KAKI LAWU")
    );
    center.append(hookText, titleReveal);

    const signalWrap = el("div", "intro-signal");
    const signalTrack = el("div", "signal-track");
    signalFill = el("div", "signal-fill");
    signalTrack.appendChild(signalFill);
    signalPct = el("span", "signal-pct", `${lastSnap.percent}%`);
    signalWrap.append(el("span", "signal-lbl", "SINYAL"), signalTrack, signalPct);

    wrap.append(topBar, center, signalWrap);
    container.appendChild(wrap);
    updateLoaderUI(lastSnap);

    // Tombol Lewati muncul setelah 1,2 detik
    later(() => skipBtn.classList.remove("hidden"), 1200);

    // Typewriter baris pantangan
    const line = introData.hook;
    let i = 0;
    const typeNext = () => {
      if (i <= line.length) {
        hookText.textContent = line.slice(0, i);
        if (i > 0 && i % 3 === 0 && line[i - 1] !== " ") {
          playVoiceBlip("ht");
        }
        i += 1;
        later(typeNext, 48);
      } else {
        later(triggerGlitchReveal, 800);
      }
    };

    const triggerGlitchReveal = () => {
      playLowDronePulse();
      playHTStaticBurst(0.18);
      wrap.classList.add("intro-glitch");
      hookText.classList.add("hidden");
      titleReveal.classList.remove("hidden");
      later(() => wrap.classList.remove("intro-glitch"), 160);
      later(() => showStage2(false), 1850);
    };

    typeNext();
  }

  function showStage2(revealAllImmediately) {
    stage = 2;
    clearTimers();
    signalFill = null;
    signalPct = null;
    container.replaceChildren();

    const wrap = el("div", "intro-stage intro-chat-stage");
    const card = el("div", "chat-card");

    const topBar = el("div", "intro-topbar");
    topBar.appendChild(el("span", "intro-channel", introData.chatTitle));
    const skipBtn = el("button", "intro-skip-btn", "Lewati");
    skipBtn.type = "button";
    skipBtn.addEventListener("click", () => {
      revealRemaining();
      if (lastSnap.ok) finish(lastSnap);
    });
    topBar.appendChild(skipBtn);

    const chatLog = el("div", "chat-log");
    const tapHint = el("p", "chat-hint", "Ketuk kotak chat untuk pesan berikutnya");

    checklistBox = el("div", "checklist-box");
    errorRow = el("div", "intro-error-row hidden");

    startTripBtn = el("button", "btn-primary", "Menyiapkan perlengkapan...");
    startTripBtn.type = "button";
    startTripBtn.disabled = true;
    startTripBtn.addEventListener("click", () => {
      playHTBeep();
      finish(lastSnap);
    });

    const footer = el("div", "intro-footer");
    footer.append(el("p", "checklist-title", "CHECKLIST DARURAT RENDRA"), checklistBox, errorRow, startTripBtn);

    card.append(topBar, chatLog, tapHint, footer);
    wrap.appendChild(card);
    container.appendChild(wrap);

    const renderBubble = (msg, silent = false) => {
      const bubble = el("div", `chat-bubble ${msg.speakerId === "rendra" ? "is-self" : ""} ${msg.speakerId === "wahyu" ? "is-flag" : ""}`);
      bubble.append(
        el("span", "chat-sender", msg.sender),
        el("p", "chat-text", msg.text)
      );
      chatLog.appendChild(bubble);
      chatLog.scrollTop = chatLog.scrollHeight;
      if (!silent) {
        playChatPing();
        later(() => playVoiceBlip(msg.speakerId), 60);
      }
    };

    const appendNext = (silent = false) => {
      const msgs = introData.messages || [];
      if (chatIndex < msgs.length) {
        renderBubble(msgs[chatIndex], silent);
        chatIndex += 1;
      }
      if (chatIndex >= msgs.length) {
        chatFinished = true;
        tapHint.textContent = "Semua pesan malam H-1 terbaca.";
        updateStartTripState();
      }
    };

    function revealRemaining() {
      const msgs = introData.messages || [];
      while (chatIndex < msgs.length) {
        renderBubble(msgs[chatIndex], true);
        chatIndex += 1;
      }
      chatFinished = true;
      tapHint.textContent = "Semua pesan malam H-1 terbaca.";
      updateStartTripState();
    }

    chatLog.addEventListener("click", () => {
      if (!chatFinished) appendNext(false);
    });

    updateLoaderUI(lastSnap);
    if (revealAllImmediately) {
      revealRemaining();
    } else {
      appendNext(false);
    }
  }

  showStage0();
}
