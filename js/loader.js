export const DEFAULT_MANIFEST = [
  {
    id: "audio",
    label: "HT & Audio",
    items: [], // Nanti isi { id, type: "audio", url: "./assets/..." }
  },
  {
    id: "world",
    label: "Peta Cetho",
    items: [], // Nanti isi sprite pohon, batu, lumpur
  },
  {
    id: "data",
    label: "Data Medis & Naskah",
    items: [{ id: "story", type: "json", url: "./data/story.json" }],
  },
  {
    id: "characters",
    label: "Emergency Blanket",
    items: [], // Nanti isi siluet 5 pendaki
  },
];

async function fetchItem(item) {
  if (item.type === "json") {
    const res = await fetch(item.url);
    if (!res.ok) throw new Error(`HTTP ${res.status} (${item.url})`);
    return res.json();
  }
  if (item.type === "audio") {
    const res = await fetch(item.url);
    if (!res.ok) throw new Error(`HTTP ${res.status} (${item.url})`);
    return res.arrayBuffer();
  }
  if (item.type === "image") {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Gagal muat gambar (${item.url})`));
      img.src = item.url;
    });
  }
  throw new Error(`Tipe aset tidak dikenal: ${item.type}`);
}

export function createLoader(manifest = DEFAULT_MANIFEST) {
  const assets = {};
  const completedIds = new Set();
  const groupState = manifest.map((g) => ({
    id: g.id,
    label: g.label,
    total: g.items.length,
    loaded: 0,
    status: "pending", // pending | loading | ready | error
  }));

  let errors = [];
  let done = false;
  let running = false;
  let activeListener = null;

  function snapshot() {
    let ratioSum = 0;
    for (const g of groupState) {
      if (g.status === "ready") ratioSum += 1;
      else if (g.total > 0) ratioSum += g.loaded / g.total;
    }
    const percent = Math.round((ratioSum / Math.max(1, groupState.length)) * 100);
    return {
      percent,
      groups: groupState.map((g) => ({ ...g })),
      errors: [...errors],
      done,
      ok: done && errors.length === 0,
      story: assets.story || null,
      assets,
    };
  }

  function emit() {
    if (activeListener) activeListener(snapshot());
  }

  async function run() {
    if (running) return snapshot();
    running = true;
    done = false;
    errors = [];

    for (const gs of groupState) {
      if (gs.status !== "ready") gs.status = "loading";
    }
    emit();

    await Promise.all(
      manifest.map(async (group, idx) => {
        const gs = groupState[idx];
        if (group.items.length === 0) {
          gs.status = "ready";
          emit();
          return;
        }

        let groupHasError = false;
        let loadedCount = 0;

        await Promise.all(
          group.items.map(async (item) => {
            if (completedIds.has(item.id)) {
              loadedCount += 1;
              return;
            }
            try {
              assets[item.id] = await fetchItem(item);
              completedIds.add(item.id);
              loadedCount += 1;
            } catch (err) {
              groupHasError = true;
              errors.push(err.message);
            }
          })
        );

        gs.loaded = loadedCount;
        gs.status = groupHasError ? "error" : "ready";
        emit();
      })
    );

    done = true;
    running = false;
    const snap = snapshot();
    emit();
    return snap;
  }

  return {
    start(onUpdate) {
      if (onUpdate) activeListener = onUpdate;
      return run();
    },
    retry(onUpdate) {
      if (onUpdate) activeListener = onUpdate;
      return run();
    },
    getSnapshot: snapshot,
  };
}
