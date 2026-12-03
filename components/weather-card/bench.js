const rapport = document.querySelector("#rapport");
const button = document.querySelector("#maal");

function gzipSize(buffer) {
  const stream = new Blob([buffer]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

async function fileSize(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  const raw = await res.arrayBuffer();
  const gzip = await gzipSize(raw);
  return { url, raw: raw.byteLength, gzip: gzip.byteLength };
}

function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index];
}

function mean(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function kb(bytes) {
  return `${(bytes / 1000).toFixed(1)} kB (${bytes} byte)`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForScene() {
  const start = performance.now();
  while (performance.now() - start < 8000) {
    const cards = [...document.querySelectorAll("wim-weather-card")];
    const ready = cards.length > 0 && cards.every((card) => {
      const scene = card.dataset.scene;
      return scene === "svg" || scene === "off" || card.dataset.painted === "1";
    });
    if (ready) return;
    await wait(50);
  }
}

function timingLines() {
  const paints = performance.getEntriesByType("paint");
  const fcp = paints.find((entry) => entry.name === "first-contentful-paint");
  const text = performance.getEntriesByName("wim-weather-text")[0];
  const scene = performance.getEntriesByName("wim-weather-scene")[0];
  const solid = performance.getEntriesByName("wim-weather-3d")[0];
  const lines = [];
  lines.push(`Første visning av tekst (FCP): ${fcp ? `${fcp.startTime.toFixed(0)} ms` : "ikke målt"}`);
  lines.push(`JS har sett teksten: ${text ? `${text.startTime.toFixed(0)} ms` : "ikke målt"}`);
  lines.push(`Første scene: ${scene ? `${scene.startTime.toFixed(0)} ms` : "ikke målt (SVG eller av)"}`);
  lines.push(`Første 3D-ramme: ${solid ? `${solid.startTime.toFixed(0)} ms` : "ikke målt (shader eller SVG)"}`);
  return lines;
}

async function sampleFrames() {
  const debug = globalThis.__wimWeatherDebug;
  const before = debug.frameTimes.length;
  const gpuBefore = debug.gpuTimes.length;
  await wait(3500);
  await wait(800);
  const frames = debug.frameTimes.slice(before);
  const js = debug.jsTimes.slice(before);
  const gpu = debug.gpuTimes.slice(gpuBefore);
  const frameMean = mean(frames);
  const jsMean = mean(js);
  const gpuMean = mean(gpu);
  return { frames, frameMean, jsMean, gpu, gpuMean, p95: percentile(frames, 0.95) };
}

async function measure() {
  button.disabled = true;
  rapport.textContent = "Måler …";
  await waitForScene();
  await wait(600);
  const debug = globalThis.__wimWeatherDebug;
  const files = await Promise.all([
    fileSize("vendor/three@0.187.0/three.module.min.js"),
    fileSize("wim-weather-card.js"),
    fileSize("weather-data.js"),
    fileSize("scene-rig.js"),
    fileSize("capability.js"),
    fileSize("wim-weather-card.css"),
  ]);
  const cardBytes = files.slice(1).reduce((sum, file) => sum + file.raw, 0);
  const cardGzip = files.slice(1).reduce((sum, file) => sum + file.gzip, 0);
  const sample = await sampleFrames();
  const resources = performance.getEntriesByType("resource").filter((entry) => entry.name.includes("three.module"));
  const lines = [
    "Tallene under er fra denne nettleseren. En virtuell maskin er ikke en vanlig laptop.",
    "Gzip her er CompressionStream, ikke gzip -9. README har gzip -9.",
    "",
    `Three.js r${debug.revision || "?"}. import() startet ${debug.threeLoads} gang(er). Ressursoppføringer for fila: ${resources.length} (nettleseren kan føre samme import både som script og fetch).`,
    `Three.js rå / gzip: ${kb(files[0].raw)} / ${kb(files[0].gzip)}`,
    `Kortkode rå / gzip (js + css, sum): ${kb(cardBytes)} / ${kb(cardGzip)}`,
    ...files.slice(1).map((file) => `  ${file.url}: gzip ${kb(file.gzip)}`),
    "",
    ...timingLines(),
    "",
    `Kort i dokumentet: ${debug.cards}. WebGL-kort: ${debug.webglCards}. Synlige nå: ${debug.visible}.`,
    `Lag: ${debug.tier || "ukjent"}. Kapasitetsskår: ${debug.score}. Stopp: ${debug.hardStop || "ingen"}. Nedgradert i økten: ${debug.downgraded ? "ja" : "nei"}. Sol brukt: ${debug.sun ? "ja" : "nei"}.`,
    `Renderer i live: ${debug.rendererAlive ? "ja, én" : "nei"}. Tegnebuffer: ${debug.buffer.join(" × ") || "–"}. draw calls sist: ${debug.drawCalls}. dpr: ${debug.dpr}.`,
    sample.frames.length
      ? `FPS snitt: ${(1000 / sample.frameMean).toFixed(1)}. Frametime snitt: ${sample.frameMean.toFixed(2)} ms. p95: ${sample.p95.toFixed(2)} ms. Rammer: ${sample.frames.length}.`
      : "FPS: ingen rammer i vinduet (kanskje SVG-fallback, eller kortene er pauset).",
    sample.jsMean != null
      ? `JS i renderløkken, snitt: ${sample.jsMean.toFixed(2)} ms/ramme (${((sample.jsMean / sample.frameMean) * 100).toFixed(0)} % av frametiden). Dette er ikke hele CPU-en.`
      : "JS-tid: ikke målt.",
    sample.gpuMean != null
      ? `GPU-tid per kortrender (EXT_disjoint_timer_query_webgl2), snitt: ${sample.gpuMean.toFixed(2)} ms. Utvalg: ${sample.gpu.length}.`
      : debug.gpuTimer
        ? `GPU-tid: utvidelsen finnes, men ingen ferdig tid i vinduet (forkastet ${debug.gpuDisjoint}, nullsvar ${debug.gpuZero}).`
        : "GPU-tid: EXT_disjoint_timer_query_webgl2 er ikke tilgjengelig i denne nettleseren.",
    "",
    "Kort utenfor skjermen tegnes ikke i løkken. Det nederste kortet ligger under en lang avstand og skal ikke telle som synlig før du blar dit.",
  ];
  rapport.textContent = lines.join("\n");
  button.disabled = false;
  return { debug, sample, files, resources: resources.length };
}

button.addEventListener("click", () => {
  measure().catch((error) => {
    rapport.textContent = `Målingen feilet: ${error.message}`;
    button.disabled = false;
  });
});

measure().catch((error) => {
  rapport.textContent = `Målingen feilet: ${error.message}`;
  button.disabled = false;
});
