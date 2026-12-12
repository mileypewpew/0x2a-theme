import assert from "node:assert/strict";
import test from "node:test";
import {
  EFFECT_BUDGET,
  FPS_GATE,
  animationPaused,
  createFpsGate,
  effectBudget,
  observeFrame,
  sceneBufferSize,
  pauseFpsSampling,
  resumeFpsSampling,
} from "./fps-gate.js";

test("oppvarming låser ikke", () => {
  const gate = createFpsGate();
  let hit = false;
  for (let t = 0; t < FPS_GATE.warmupMs; t += 40) hit = observeFrame(gate, t, 40) || hit;
  assert.equal(hit, false);
  assert.equal(gate.locked, false);
});

test("tregt snitt etter oppvarming låser, og blir låst", () => {
  const gate = createFpsGate();
  const start = 1000;
  let hit = false;
  for (let i = 0; i < 200; i += 1) {
    hit = observeFrame(gate, start + i * 50, 50) || hit;
  }
  assert.equal(hit, true);
  assert.equal(gate.locked, true);
  assert.ok(gate.fps < FPS_GATE.minFps);
  assert.equal(observeFrame(gate, start + 8000, 16), false);
  assert.equal(gate.locked, true);
});

test("jevn 60 fps blir stående på shaderen", () => {
  const gate = createFpsGate();
  const start = 1000;
  let hit = false;
  for (let i = 0; i < 520; i += 1) {
    hit = observeFrame(gate, start + i * 16.7, 16.7) || hit;
  }
  assert.equal(hit, false);
  assert.equal(gate.locked, false);
  assert.ok(gate.fps > FPS_GATE.minFps);
});

test("ett hopp over 250 ms nullstiller vinduet og låser ikke", () => {
  const gate = createFpsGate();
  let t = 1000;
  for (let i = 0; i < 500; i += 1) {
    t += 16.7;
    observeFrame(gate, t, 16.7);
  }
  assert.equal(gate.locked, false);
  assert.ok(gate.samples.length > 8);
  t += 400;
  assert.equal(observeFrame(gate, t, 400), false);
  assert.equal(gate.samples.length, 0);
  assert.equal(gate.locked, false);
  for (let i = 0; i < 40; i += 1) {
    t += 50;
    observeFrame(gate, t, 50);
  }
  assert.equal(gate.locked, false);
});

test("spredte trege rammer blant 60 fps låser ikke", () => {
  const gate = createFpsGate();
  let t = 1000;
  let hit = false;
  for (let i = 0; i < 700; i += 1) {
    const dt = i % 20 === 0 ? 200 : 16.7;
    t += dt;
    hit = observeFrame(gate, t, dt) || hit;
  }
  assert.equal(hit, false);
  assert.equal(gate.locked, false);
  assert.ok(gate.fps > FPS_GATE.minFps);
});

test("høy oppdatering, omkring 144 Hz, låser ikke", () => {
  const gate = createFpsGate();
  const dt = 1000 / 144;
  let t = 1000;
  let hit = false;
  for (let i = 0; i < 1400; i += 1) {
    t += dt;
    hit = observeFrame(gate, t, dt) || hit;
  }
  assert.equal(hit, false);
  assert.equal(gate.locked, false);
  assert.ok(gate.fps > 120);
});

test("flak og DPR skaleres ned på smalt kort", () => {
  const wide = effectBudget(960, 1);
  assert.equal(wide.flakes, EFFECT_BUDGET.flakesWide);
  assert.equal(wide.dpr, 1);
  assert.equal(wide.narrow, false);
  const phone = effectBudget(390, 3);
  assert.equal(phone.flakes, EFFECT_BUDGET.flakesNarrow);
  assert.equal(phone.dpr, EFFECT_BUDGET.dprNarrow);
  assert.equal(phone.narrow, true);
  const retina = effectBudget(1280, 2.5);
  assert.equal(retina.flakes, EFFECT_BUDGET.flakesWide);
  assert.equal(retina.dpr, EFFECT_BUDGET.dprWide);
  const tight = effectBudget(600, 2);
  assert.equal(tight.narrow, false);
  assert.equal(tight.flakes, EFFECT_BUDGET.flakesNarrow);
  assert.equal(tight.dpr, 2);
  assert.equal(effectBudget(0, 2).flakes, EFFECT_BUDGET.flakesNarrow);
  assert.equal(animationPaused(true, true), true);
  assert.equal(animationPaused(false, false), true);
  assert.equal(animationPaused(false, true), false);
});

test("DPR 1,25 og 1,5 gir buffer i multiplum av 4", () => {
  const quarter = sceneBufferSize(360, 200, 1.25);
  assert.equal(quarter.w, 452);
  assert.equal(quarter.h, 252);
  assert.equal(quarter.w % 4, 0);
  assert.equal(quarter.h % 4, 0);
  assert.ok(Math.abs(quarter.scale - 452 / 360) < 1e-12);
  const half = sceneBufferSize(360, 200, 1.5);
  assert.equal(half.w, 540);
  assert.equal(half.h, 300);
  assert.equal(half.scale, 1.5);
  const odd = sceneBufferSize(333, 181, 1.5);
  assert.equal(odd.w, 500);
  assert.equal(odd.h, 272);
  assert.equal(odd.w % 4, 0);
  assert.ok(odd.scale > 1.45 && odd.scale < 1.55);
  assert.equal(sceneBufferSize(0, 200, 1.5).w, 0);
  assert.equal(sceneBufferSize(360, 200, Number.NaN).scale, 1);
});

test("pause mates ikke inn, og vinduet starter på nytt", () => {
  const gate = createFpsGate();
  let t = 1000;
  for (let i = 0; i < 80; i += 1) {
    t += 50;
    observeFrame(gate, t, 50);
  }
  assert.equal(gate.locked, false);
  pauseFpsSampling(gate);
  assert.equal(gate.samples.length, 0);
  for (let i = 0; i < 30; i += 1) {
    t += 50;
    assert.equal(observeFrame(gate, t, 50), false);
  }
  assert.equal(gate.locked, false);
  assert.equal(gate.samples.length, 0);
  resumeFpsSampling(gate);
  let hit = false;
  for (let i = 0; i < 120; i += 1) {
    t += 50;
    hit = observeFrame(gate, t, 50) || hit;
  }
  assert.equal(hit, true);
  assert.equal(gate.locked, true);
});
