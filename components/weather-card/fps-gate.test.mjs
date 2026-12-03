import assert from "node:assert/strict";
import test from "node:test";
import { FPS_GATE, createFpsGate, observeFrame } from "./fps-gate.js";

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
