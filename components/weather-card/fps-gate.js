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
