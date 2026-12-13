import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * Samme fortegn som sdRoundRect i shaderen: positiv inne, 0 på kanten.
 * px, py er i samme rom som gl_FragCoord (y opp). radius er ett tall
 * eller { tl, tr, br, bl } i bufferpiksler.
 */
export function roundRectDistance(px, py, width, height, radius) {
  const corners = typeof radius === "number"
    ? { tl: radius, tr: radius, br: radius, bl: radius }
    : radius;
  const hx = width * 0.5;
  const hy = height * 0.5;
  const x = px - hx;
  const y = py - hy;
  const limit = Math.min(hx, hy);
  const clamp = (value) => Math.min(limit, Math.max(0, value));
  const picked = x > 0
    ? (y > 0 ? corners.tr : corners.br)
    : (y > 0 ? corners.tl : corners.bl);
  const r = clamp(picked);
  const qx = Math.abs(x) - hx + r;
  const qy = Math.abs(y) - hy + r;
  return -(Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r);
}

function rectEdgeDistance(px, py, width, height) {
  return Math.min(px, width - px, py, height - py);
}

test("hjørne utenfor radius er utenfor, mens rett kantavstand fortsatt er liten", () => {
  const width = 330;
  const height = 180;
  const radius = 20;
  const corner = roundRectDistance(0.5, 0.5, width, height, radius);
  const straight = rectEdgeDistance(0.5, 0.5, width, height);
  assert.ok(corner < -5, `hjørnepikselen skal ligge utenfor kurven, fikk ${corner}`);
  assert.ok(straight < 1, `gammel kantavstand er ${straight}`);
  assert.ok(Math.abs(roundRectDistance(0, height / 2, width, height, radius)) < 0.02);
  assert.ok(Math.abs(roundRectDistance(8, height / 2, width, height, radius) - 8) < 0.02);
  const onArc = radius * (1 - Math.SQRT1_2);
  assert.ok(Math.abs(roundRectDistance(onArc, onArc, width, height, radius)) < 0.05);
  const inside = onArc + 10 * Math.SQRT1_2;
  const alongCurve = roundRectDistance(inside, inside, width, height, radius);
  const straightInside = rectEdgeDistance(inside, inside, width, height);
  assert.ok(Math.abs(alongCurve - 10) < 0.05, alongCurve);
  assert.ok(straightInside - alongCurve > 2, `${straightInside} mot ${alongCurve}`);
});

test("shader og css klipper scenen til brukt radius", () => {
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  const gl = readFileSync(new URL("./gl-quad.js", import.meta.url), "utf8");
  assert.match(card, /float sdRoundRect\(vec2 px, vec2 res, vec4 radius\)/);
  assert.match(card, /uniform vec4 uRadius/);
  assert.match(card, /frostRim\(uv0, uFrost, max\(uRim, 1\.0\), edgeDist\)/);
  assert.match(card, /float shape = smoothstep\(-0\.5, 0\.5, edgeDist\)/);
  assert.equal(/min\(gl_FragCoord\.xy,\s*uRes\s*-\s*gl_FragCoord\.xy\)/.test(card), false);
  assert.match(card, /inset\(0 round \$\{value\}\)/);
  assert.match(card, /uRadius: \[radii\.tr \* scale, radii\.br \* scale, radii\.tl \* scale, radii\.bl \* scale\]/);
  assert.match(card, /getContext\("2d", \{ alpha: true \}\)/);
  assert.match(css, /\.wim-scene \{[^}]*overflow:\s*hidden;[^}]*clip-path:\s*inset\(0 round var\(--wim-card-radius, var\(--radius\)\)\);/s);
  assert.match(css, /\.wim-scene canvas,\s*\.wim-svg \{[^}]*clip-path:\s*inset\(0 round var\(--wim-card-radius, var\(--radius\)\)\);/s);
  assert.match(css, /mask-composite:\s*exclude/);
  assert.match(css, /--wim-rim:\s*12px/);
  assert.match(gl, /"uRadius"/);
  assert.match(gl, /alpha: true/);
  assert.match(gl, /uniform4f\(loc\.uRadius/);
  assert.equal(/shadertoy/i.test(card), false);
});
