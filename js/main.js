import { initRenderer, renderFrame } from "./renderer.js";
import { createLoader } from "./loader.js";
import { unlockAudio, playHTBeep } from "./audio.js";
import { runIntro, hasSeenIntro } from "./intro.js";

const introLayer = document.getElementById("intro-layer");
const titleScreen = document.getElementById("title-screen");
const storyScreen = document.getElementById("story-screen");
const gameTitle = document.getElementById("game-title");
const gameSubtitle = document.getElementById("game-subtitle");
const startBtn = document.getElementById("start-btn");
const replayIntroBtn = document.getElementById("replay-intro-btn");
const statusText = document.getElementById("status-text");

const nodeLocation = document.getElementById("node-location");
const stateBadge = document.getElementById("state-badge");
const speakerName = document.getElementById("speaker-name");
const dialogueText = document.getElementById("dialogue-text");
const choicesContainer = document.getElementById("choices-container");

let story = null;
let state = null;
let lastTime = 0;
let elapsed = 0;

function loop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
  lastTime = timestamp;
  elapsed += dt;
  renderFrame(dt, elapsed);
  requestAnimationFrame(loop);
}

function applyEffects(effects = {}) {
  if (typeof effects.wahyu_ditolak === "boolean") state.wahyu_ditolak = effects.wahyu_ditolak;
  if (typeof effects.jejak_ke_6_tercatat === "boolean") state.jejak_ke_6_tercatat = effects.jejak_ke_6_tercatat;
  if (typeof effects.tekanan_mental_delta === "number") {
    state.tekanan_mental_tim = Math.max(0, Math.min(100, state.tekanan_mental_tim + effects.tekanan_mental_delta));
  }
  if (effects.pilihan_akhir !== undefined) state.pilihan_akhir = effects.pilihan_akhir;
}

function showNode(nodeId) {
  if (!nodeId || !story.nodes[nodeId]) {
    storyScreen.classList.add("hidden");
    titleScreen.classList.remove("hidden");
    return;
  }
  const node = story.nodes[nodeId];
  titleScreen.classList.add("hidden");
  storyScreen.classList.remove("hidden");

  nodeLocation.textContent = node.location || "Gunung Lawu";
  stateBadge.textContent = `Mental: ${state.tekanan_mental_tim}`;
  speakerName.textContent = node.speaker || "";
  dialogueText.textContent = node.text || "";
  choicesContainer.replaceChildren();

  for (const choice of node.choices || []) {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    btn.textContent = choice.label;
    btn.addEventListener("click", () => {
      playHTBeep();
      applyEffects(choice.effects);
      showNode(choice.next);
    });
    choicesContainer.appendChild(btn);
  }
}

function mountTitle(snap) {
  if (!snap || !snap.ok || !snap.story) {
    titleScreen.classList.remove("hidden");
    gameSubtitle.textContent = "Gagal memuat data/story.json.";
    statusText.textContent = `Error: ${(snap && snap.errors[0]) || "Tidak diketahui"}`;
    return;
  }

  story = snap.story;
  state = { ...story.initial_state };
  gameTitle.textContent = story.meta.title;
  gameSubtitle.textContent = story.meta.subtitle;
  statusText.textContent = `OK • ${story.meta.episode} • ${Object.keys(story.nodes).length} node uji • Canvas 2D`;
  startBtn.disabled = false;
  titleScreen.classList.remove("hidden");
}

function launchIntro(loader) {
  titleScreen.classList.add("hidden");
  storyScreen.classList.add("hidden");
  runIntro({
    container: introLayer,
    loader,
    onComplete: (snap) => mountTitle(snap),
  });
}

async function boot() {
  initRenderer(document.getElementById("game-canvas"));
  requestAnimationFrame(loop);

  const loader = createLoader();

  startBtn.addEventListener("click", () => {
    unlockAudio();
    playHTBeep();
    if (!story) return;
    state = { ...story.initial_state };
    showNode(story.start_node);
  });

  replayIntroBtn.addEventListener("click", () => {
    launchIntro(createLoader());
  });

  if (hasSeenIntro()) {
    const snap = await loader.start();
    mountTitle(snap);
  } else {
    launchIntro(loader);
  }
}

boot();