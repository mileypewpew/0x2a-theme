import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sceneBufferSize } from "./fps-gate.js";

function finite01(x) {
  if (!(x <= 1e10 && x >= -1e10)) return 0;
  return Math.min(1, Math.max(0, x));
}

/** Samme siste trinn som shaderen: klamp, kast NaN, premultipliser. */
function premultiply(rgb, shape) {
  const a = finite01(shape);
  return {
    r: finite01(rgb[0]) * a,
    g: finite01(rgb[1]) * a,
    b: finite01(rgb[2]) * a,
    a,
  };
}

test("kontekst og shader skriver premultiplisert farge", () => {
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const gl = readFileSync(new URL("./gl-quad.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  assert.match(gl, /premultipliedAlpha:\s*true/);
  assert.equal(/premultipliedAlpha:\s*false/.test(gl), false);
  assert.match(gl, /gl\.disable\(gl\.BLEND\)/);
  assert.match(gl, /gl\.clearColor\(0,\s*0,\s*0,\s*0\)/);
  assert.match(card, /float finite01\(float x\)/);
  assert.match(card, /gl_FragColor = vec4\(outCol \* shape, shape\)/);
  assert.match(card, /sceneBufferSize\(/);
  assert.match(card, /const dpr = buf\.scale/);
  assert.equal(/fwidth|dFdx|dFdy/.test(card), false);
  assert.equal(/backdrop-filter\s*:\s*url\(/i.test(card), false);
  assert.equal(/backdrop-filter\s*:\s*url\(/i.test(css), false);
});

test("kant, klar piksel og NaN har ikke rgb større enn alfa", () => {
  const rows = [
    [[0.055, 0.071, 0.118], 1, 0.055],
    [[1, 1, 1], 0.35, 0.35],
    [[1, 1, 1], 0, 0],
    [[0.05, 0.07, 0.12], 0, 0],
    [[Number.NaN, 1, 0.2], 0.5, 0],
    [[0.2, 0.3, 0.4], Number.NaN, 0],
    [[Number.POSITIVE_INFINITY, 0.4, -1], 0.8, 0],
  ];
  for (const [rgb, shape, expectR] of rows) {
    const out = premultiply(rgb, shape);
    assert.ok(out.r <= out.a + 1e-12, `r ${out.r} > a ${out.a}`);
    assert.ok(out.g <= out.a + 1e-12, `g ${out.g} > a ${out.a}`);
    assert.ok(out.b <= out.a + 1e-12, `b ${out.b} > a ${out.a}`);
    assert.ok(Math.abs(out.r - expectR) < 1e-12, out.r);
  }
  const night = premultiply([0.055, 0.071, 0.118], 1);
  assert.equal(night.a, 1);
  assert.ok(night.r < 0.1 && night.b < 0.2);
});

test("ikke-heltalls DPR gir buffer som matcher 1,25 og 1,5", () => {
  const quarter = sceneBufferSize(400, 220, 1.25);
  const half = sceneBufferSize(400, 220, 1.5);
  assert.equal(quarter.w % 4, 0);
  assert.equal(quarter.h % 4, 0);
  assert.equal(half.w % 4, 0);
  assert.equal(half.h % 4, 0);
  assert.equal(quarter.w, 500);
  assert.equal(quarter.h, 276);
  assert.equal(half.w, 600);
  assert.equal(half.h, 332);
  assert.equal(half.scale, 1.5);
  assert.ok(Math.abs(quarter.scale - 500 / 400) < 1e-12);
});
