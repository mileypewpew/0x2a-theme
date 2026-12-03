import assert from "node:assert/strict";
import test from "node:test";
import { assessCapability } from "./capability.js";

const strong = { webgl2: true, deviceMemory: 8, hardwareConcurrency: 8 };

test("WebGL2 er påkrevd", () => {
  const result = assessCapability({ ...strong, webgl2: false });
  assert.equal(result.allow3d, false);
  assert.equal(result.hardStop, "webgl2");
});

test("programvareraster er hard stopp, og strengen kommer ikke tilbake", () => {
  for (const renderer of ["ANGLE (SwiftShader)", "llvmpipe", "Microsoft Basic Render Driver", "GDI Generic"]) {
    const result = assessCapability({ ...strong, renderer });
    assert.equal(result.allow3d, false);
    assert.equal(result.hardStop, "software");
    assert.equal("renderer" in result, false);
    assert.equal(JSON.stringify(result).includes("Swift"), false);
  }
});

test("caveat, reduced motion, saveData og 2g stopper 3D", () => {
  assert.equal(assessCapability({ ...strong, caveat: true }).hardStop, "caveat");
  assert.equal(assessCapability({ ...strong, reducedMotion: true }).hardStop, "motion");
  assert.equal(assessCapability({ ...strong, saveData: true }).hardStop, "save-data");
  assert.equal(assessCapability({ ...strong, effectiveType: "2g" }).hardStop, "network");
  assert.equal(assessCapability({ ...strong, effectiveType: "slow-2g" }).hardStop, "network");
  assert.equal(assessCapability({ ...strong, effectiveType: "4g" }).allow3d, true);
});

test("hukommelse under 4 GB er hard stopp", () => {
  assert.equal(assessCapability({ ...strong, deviceMemory: 2 }).hardStop, "memory");
});

test("få kjerner stopper bare sammen med svak eller manglende hukommelse", () => {
  assert.equal(assessCapability({ webgl2: true, hardwareConcurrency: 2 }).hardStop, "cores");
  assert.equal(assessCapability({ webgl2: true, deviceMemory: 2, hardwareConcurrency: 2 }).hardStop, "memory");
  const kept = assessCapability({ webgl2: true, deviceMemory: 8, hardwareConcurrency: 2 });
  assert.equal(kept.hardStop, null);
  assert.equal(kept.score, 2);
  assert.equal(kept.allow3d, true);
});

test("mangler både hukommelse og kjerner gir skår 0", () => {
  const result = assessCapability({ webgl2: true });
  assert.equal(result.score, 0);
  assert.equal(result.allow3d, false);
  assert.equal(result.hardStop, null);
});

test("4–7 gir ett poeng, 8 eller mer gir to", () => {
  const mid = assessCapability({ webgl2: true, deviceMemory: 4, hardwareConcurrency: 4 });
  assert.equal(mid.score, 2);
  assert.equal(mid.allow3d, true);
  const high = assessCapability(strong);
  assert.equal(high.score, 4);
  assert.equal(high.allow3d, true);
});
