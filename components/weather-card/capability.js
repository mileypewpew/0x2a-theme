/**
 * Grov kapasitetsvurdering før 3D. Heuristikk, ikke en måling.
 * Tersklene er navngitte konstanter.
 * Rendererstrengen brukes bare mot en lokal stopliste og returneres aldri.
 */

export const CAPABILITY = {
  memoryHardStopGb: 4,
  coresHardStop: 4,
  minScore: 2,
  warmupMs: 2500,
  windowMs: 4000,
  minFps: 30,
  loadTimeoutMs: 3000,
  maxDpr: 2,
  weakDpr: 1.5,
};

const SOFTWARE = [
  /swiftshader/i,
  /llvmpipe/i,
  /microsoft basic render/i,
  /gdi generic/i,
];

function deny(hardStop) {
  return { allow3d: false, score: 0, hardStop };
}

function isSoftware(renderer) {
  if (typeof renderer !== "string" || renderer === "") return false;
  return SOFTWARE.some((pattern) => pattern.test(renderer));
}

/**
 * @param {{
 *   webgl2?: boolean,
 *   caveat?: boolean,
 *   reducedMotion?: boolean,
 *   saveData?: boolean,
 *   effectiveType?: string,
 *   deviceMemory?: number,
 *   hardwareConcurrency?: number,
 *   renderer?: string,
 * }} input
 * renderer brukes bare internt. Den ligger ikke i returverdien.
 */
export function assessCapability(input) {
  if (!input.webgl2) return deny("webgl2");
  if (input.caveat) return deny("caveat");
  if (input.reducedMotion) return deny("motion");
  if (input.saveData) return deny("save-data");
  const net = String(input.effectiveType || "");
  if (net === "2g" || net === "slow-2g") return deny("network");
  if (isSoftware(input.renderer)) return deny("software");

  const mem = input.deviceMemory;
  const cores = input.hardwareConcurrency;
  const memKnown = typeof mem === "number" && Number.isFinite(mem);
  const coresKnown = typeof cores === "number" && Number.isFinite(cores);
  if (memKnown && mem < CAPABILITY.memoryHardStopGb) return deny("memory");
  if (coresKnown && cores < CAPABILITY.coresHardStop && (!memKnown || mem < CAPABILITY.memoryHardStopGb)) {
    return deny("cores");
  }

  let score = 0;
  if (memKnown && mem >= 8) score += 2;
  else if (memKnown && mem >= 4) score += 1;
  if (coresKnown && cores >= 8) score += 2;
  else if (coresKnown && cores >= 4) score += 1;
  return {
    allow3d: score >= CAPABILITY.minScore,
    score,
    hardStop: null,
  };
}

export function pixelRatioCap(score, cssWidth) {
  const weak = score < 3 || cssWidth < 420;
  return weak ? CAPABILITY.weakDpr : CAPABILITY.maxDpr;
}
