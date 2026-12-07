import assert from "node:assert/strict";
import test from "node:test";
import {
  FPS_GATE,
  createFpsGate,
  observeFrame,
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
