/**
 * Etter oppvarming: rullende snitt under minFps i vinduet låser reserven.
 * Låsen slippes ikke i samme økt. Pauser skal ikke mates inn.
 */

export const FPS_GATE = {
  warmupMs: 2500,
  windowMs: 4000,
  minFps: 30,
};

export function createFpsGate() {
  return { locked: false, firstAt: 0, samples: [], fps: null };
}

/** @returns {boolean} sann den rammen låsen slår inn */
export function observeFrame(gate, now, dt) {
  if (gate.locked) return false;
  if (!gate.firstAt) gate.firstAt = now;
  if (now - gate.firstAt < FPS_GATE.warmupMs) return false;
  if (!(dt > 0 && dt < 250)) return false;
  gate.samples.push({ t: now, dt });
  const cutoff = now - FPS_GATE.windowMs;
  gate.samples = gate.samples.filter((sample) => sample.t >= cutoff);
  if (gate.samples.length < 8) return false;
  const span = gate.samples.at(-1).t - gate.samples[0].t;
  if (span < FPS_GATE.windowMs - 120) return false;
  const avg = gate.samples.reduce((sum, sample) => sum + sample.dt, 0) / gate.samples.length;
  gate.fps = 1000 / avg;
  if (gate.fps < FPS_GATE.minFps) {
    gate.locked = true;
    return true;
  }
  return false;
}
