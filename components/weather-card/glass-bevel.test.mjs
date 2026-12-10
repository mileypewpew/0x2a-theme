import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function roundRectDistance(px, py, width, height, radius) {
  const hx = width * 0.5;
  const hy = height * 0.5;
  const x = px - hx;
  const y = py - hy;
  const limit = Math.min(hx, hy);
  const r = Math.min(limit, Math.max(0, radius));
  const qx = Math.abs(x) - hx + r;
  const qy = Math.abs(y) - hy + r;
  return -(Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r);
}

const BEVEL_PX = 16;
const SHIFT_PX = 18;
const CHROMA_PX = 0.4;

/** Samme konvekse kurve som shaderen. 1 på ytterkanten, 0 der fasen slutter. */
export function bevelProfile(dist, bevelPx = BEVEL_PX) {
  const t = Math.min(1, Math.max(0, dist / bevelPx));
  const s = 1 - t;
  return s * s * (3 - 2 * s);
}

export function bevelShift(dist, glass = 1, bevelPx = BEVEL_PX, shiftPx = SHIFT_PX) {
  if (glass < 0.5) return 0;
  return bevelProfile(dist, bevelPx) * shiftPx;
}

function sdfNormal(px, py, width, height, radius) {
  const e = 1;
  const dx = roundRectDistance(px + e, py, width, height, radius) - roundRectDistance(px - e, py, width, height, radius);
  const dy = roundRectDistance(px, py + e, width, height, radius) - roundRectDistance(px, py - e, width, height, radius);
  const len = Math.hypot(dx, dy);
  return { x: dx / len, y: dy / len };
}

test("fasprofilen er størst ytterst og null der fasen slutter", () => {
  assert.equal(bevelProfile(0), 1);
  assert.ok(Math.abs(bevelProfile(BEVEL_PX)) < 1e-9);
  assert.equal(bevelProfile(BEVEL_PX + 4), 0);
  assert.ok(bevelProfile(BEVEL_PX / 2) > 0.4 && bevelProfile(BEVEL_PX / 2) < 0.6);
  assert.ok(bevelProfile(2) > bevelProfile(8));
  assert.equal(bevelShift(0, 0), 0);
  assert.equal(bevelShift(3, 0), 0);
  assert.equal(bevelShift(0, 1), SHIFT_PX);
  assert.ok(bevelShift(BEVEL_PX, 1) < 1e-9);
  const samples = [];
  for (let d = 0; d <= BEVEL_PX; d += 0.5) samples.push(d + bevelShift(d));
  assert.ok(samples[0] > samples[samples.length - 1] - 0.01);
  assert.ok(Math.abs(samples[samples.length - 1] - BEVEL_PX) < 1e-6);
  assert.ok(CHROMA_PX * 2 <= 1);
});

test("normalen peker innover og følger radiusen", () => {
  const width = 504;
  const height = 220;
  const radius = 20;
  const top = sdfNormal(width / 2, height - 2, width, height, radius);
  const left = sdfNormal(2, height / 2, width, height, radius);
  const bottom = sdfNormal(width / 2, 2, width, height, radius);
  const right = sdfNormal(width - 2, height / 2, width, height, radius);
  assert.ok(top.y < -0.9, top.y);
  assert.ok(left.x > 0.9, left.x);
  assert.ok(bottom.y > 0.9, bottom.y);
  assert.ok(right.x < -0.9, right.x);
  const onArc = radius * (1 - Math.SQRT1_2);
  const corner = sdfNormal(onArc + 2, onArc + 2, width, height, radius);
  assert.ok(corner.x > 0.6 && corner.y > 0.6, `${corner.x}, ${corner.y}`);
  const outside = roundRectDistance(0.5, 0.5, width, height, radius);
  assert.ok(outside < 0);
  const insideRim = roundRectDistance(onArc + 1.2 * Math.SQRT1_2, onArc + 1.2 * Math.SQRT1_2, width, height, radius);
  assert.ok(insideRim > 0.6 && insideRim < 2.2, insideRim);
});

test("shaderen bøyer scenen én gang og css har statisk glass", () => {
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  const gl = readFileSync(new URL("./gl-quad.js", import.meta.url), "utf8");
  assert.match(card, /uniform float uGlass/);
  assert.match(card, /vec2 nIn = sdfNormal\(frag\)/);
  assert.match(card, /float bevelPx = 16\.0 \* px/);
  assert.match(card, /float bevelProfile = bevelS \* bevelS \* \(3\.0 - 2\.0 \* bevelS\)/);
  assert.match(card, /float bevelShift = bevelProfile \* glassOn \* 18\.0 \* px/);
  assert.match(card, /vec2 samplePx = frag \+ nIn \* bevelShift/);
  assert.match(card, /vec2 uv = samplePx \/ max\(uRes, vec2\(1\.0\)\)/);
  assert.equal((card.match(/vec2 uv = samplePx/g) || []).length, 1);
  assert.match(card, /float glassRim\(float dist, float px\)/);
  assert.match(card, /float glassLip\(float dist, float px\)/);
  assert.match(card, /vec2 lightDir = normalize\(vec2\(-0\.62, 0\.78\)\)/);
  assert.match(card, /float facing = dot\(nOut, lightDir\)/);
  assert.match(card, /edgeDist - 0\.4 \* px/);
  assert.match(card, /edgeDist \+ 0\.4 \* px/);
  assert.match(card, /uGlass: refractionAllowed\(\) \? 1 : 0/);
  assert.match(card, /prefers-contrast: more/);
  assert.match(card, /prefers-reduced-transparency: reduce/);
  assert.equal(/texture2D|sampler2D/.test(card), false);
  assert.equal(/backdrop-filter/i.test(card), false);
  assert.equal(/backdrop-filter/i.test(css), false);
  assert.match(css, /--wim-bevel:\s*16px/);
  assert.match(css, /\.wim-glass::before/);
  assert.match(css, /\.wim-glass::after/);
  assert.match(css, /padding:\s*1\.5px/);
  assert.match(css, /prefers-contrast:\s*more/);
  assert.match(css, /prefers-reduced-transparency:\s*reduce/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /data-scene="webgl"\] \.wim-glass/);
  assert.match(gl, /"uGlass"/);
  assert.match(gl, /uniform1f\(loc\.uGlass/);
  assert.equal(/shadertoy/i.test(card), false);
});

function lin(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function lum(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = lin((n >> 16) & 255);
  const g = lin((n >> 8) & 255);
  const b = lin(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const hi = Math.max(lum(a), lum(b));
  const lo = Math.min(lum(a), lum(b));
  return (hi + 0.05) / (lo + 0.05);
}

test("tekst mot scrim holder AA i dag, skumring og natt", () => {
  const rows = [
    ["dag", "#191a2e", "#e8e6f4", 4.5],
    ["dag, dempet", "#575a72", "#e8e6f4", 4.5],
    ["natt", "#e8e9f3", "#161422", 4.5],
    ["natt, dempet", "#a4a8c0", "#161422", 4.5],
    ["skumring", "#e8e9f3", "#2a2540", 4.5],
    ["skumring, dempet", "#a4a8c0", "#2a2540", 4.5],
  ];
  for (const [name, fg, bg, min] of rows) {
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= min, `${name}: ${fg} på ${bg} er ${ratio.toFixed(2)}`);
  }
});
