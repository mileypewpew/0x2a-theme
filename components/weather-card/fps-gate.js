/**
 * Etter oppvarming: vedvarende lav FPS i vinduet låser reserven.
 * Låsen slippes ikke i samme økt.
 * Skjult fane, kort utenfor skjermen og pause mates ikke inn.
 * Vinduet nullstilles etter pause og etter ett hopp på 250 ms eller mer.
 * Både snitt og median må ligge under minFps, så enkelttopper ikke låser.
 */

export const FPS_GATE = {
  warmupMs: 2500,
  windowMs: 4000,
  minFps: 30,
  gapMs: 250,
};

/** Flak og DPR. Smalt kort, eller høy DPR på et mellomstort kort, får det lave budsjettet. */
export const EFFECT_BUDGET = {
  narrowCssPx: 480,
  flakesWide: 48,
  flakesNarrow: 16,
  dprWide: 2,
  // 1,5× på smale kort. 1× ble skalert opp og gjorde flakene myke.
  // Etter snø v2, 350×200 CSS og buffer 524×300: SwiftShader 26 ms (38 fps), llvmpipe 5 ms.
  dprNarrow: 1.5,
  highDpr: 2,
  highDprWidth: 720,
};

/**
 * Tegnebuffer i enhetspiksler. Bredde og høyde kvantiseres til 4.
 * scale er faktiske bufferpiksler per CSS-piksel, også når DPR ikke er heltall
 * og avrundingen ikke treffer devicePixelRatio eksakt.
 */
export function sceneBufferSize(cssWidth, cssHeight, dpr) {
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const quant = (css) => {
    const n = Number(css);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.max(0, Math.round((n * ratio) / 4) * 4);
  };
  const w = quant(cssWidth);
  const h = quant(cssHeight);
  const width = Number(cssWidth);
  const scale = Number.isFinite(width) && width > 0 && w > 0 ? w / width : ratio;
  return { w, h, scale };
}

export function effectBudget(cssWidth, deviceRatio) {
  const width = Number(cssWidth);
  const ratio = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  const known = Number.isFinite(width) && width > 0;
  const narrow = !known || width < EFFECT_BUDGET.narrowCssPx;
  const high = ratio >= EFFECT_BUDGET.highDpr && known && width < EFFECT_BUDGET.highDprWidth;
  const dpr = Math.min(ratio, narrow ? EFFECT_BUDGET.dprNarrow : EFFECT_BUDGET.dprWide);
  const flakes = narrow || high ? EFFECT_BUDGET.flakesNarrow : EFFECT_BUDGET.flakesWide;
  return { narrow, dpr, flakes };
}

/** Skjult fane eller ingen synlige kort: løkken skal stå. */
export function animationPaused(hidden, anyVisible) {
  return Boolean(hidden) || !anyVisible;
}

export function createFpsGate() {
  return { locked: false, paused: false, firstAt: 0, samples: [], fps: null };
}

export function pauseFpsSampling(gate) {
  if (gate.locked || gate.paused) return;
  gate.paused = true;
  gate.samples = [];
  gate.fps = null;
}

export function resumeFpsSampling(gate) {
  if (!gate.paused) return;
  gate.paused = false;
  gate.samples = [];
  gate.fps = null;
}

function medianDt(samples) {
  const dts = samples.map((sample) => sample.dt).sort((a, b) => a - b);
  const mid = dts.length >> 1;
  return dts.length % 2 === 1 ? dts[mid] : (dts[mid - 1] + dts[mid]) / 2;
}

/** @returns {boolean} sann den rammen låsen slår inn */
export function observeFrame(gate, now, dt) {
  if (gate.locked || gate.paused) return false;
  if (!gate.firstAt) gate.firstAt = now;
  if (now - gate.firstAt < FPS_GATE.warmupMs) return false;
  if (!(dt > 0 && dt < FPS_GATE.gapMs)) {
    if (dt >= FPS_GATE.gapMs) {
      gate.samples = [];
      gate.fps = null;
    }
    return false;
  }
  gate.samples.push({ t: now, dt });
  const cutoff = now - FPS_GATE.windowMs;
  gate.samples = gate.samples.filter((sample) => sample.t >= cutoff);
  if (gate.samples.length < 8) return false;
  const span = gate.samples.at(-1).t - gate.samples[0].t;
  const avg = gate.samples.reduce((sum, sample) => sum + sample.dt, 0) / gate.samples.length;
  const mid = medianDt(gate.samples);
  gate.fps = 1000 / avg;
  if (span < FPS_GATE.windowMs - 120) return false;
  if (gate.fps < FPS_GATE.minFps && 1000 / mid < FPS_GATE.minFps) {
    gate.locked = true;
    return true;
  }
  return false;
}
