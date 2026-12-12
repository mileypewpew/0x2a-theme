import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const NUM = /^[+-]?(?:\d+\.\d+|\d+\.|\.\d+|\d+)(?:[eE][+-]?\d+)?$/;

function extractFragment(source) {
  const marker = "const FRAGMENT = `";
  const start = source.indexOf(marker);
  if (start < 0) throw new Error("fant ikke FRAGMENT");
  const from = start + marker.length;
  let i = from;
  while (i < source.length) {
    if (source[i] === "\\") {
      i += 2;
      continue;
    }
    if (source[i] === "`") break;
    i += 1;
  }
  if (source[i] !== "`") throw new Error("FRAGMENT er ikke lukket");
  const startLine = source.slice(0, start).split("\n").length;
  return { text: source.slice(from, i), startLine };
}

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, (line) => " ".repeat(line.length));
}

function splitArgs(args) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < args.length; i += 1) {
    const ch = args[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(args.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(args.slice(from));
  return parts;
}

function unwrap(expr) {
  let text = expr.trim();
  for (;;) {
    if (!text.startsWith("(") || !text.endsWith(")")) break;
    const inner = text.slice(1, -1);
    let depth = 0;
    let ok = true;
    for (let i = 0; i < inner.length; i += 1) {
      if (inner[i] === "(") depth += 1;
      else if (inner[i] === ")") {
        depth -= 1;
        if (depth < 0) {
          ok = false;
          break;
        }
      }
    }
    if (!ok || depth !== 0) break;
    text = inner.trim();
  }
  return text;
}

function numeric(expr) {
  const text = unwrap(expr);
  return NUM.test(text) ? Number(text) : null;
}

function scaled(expr) {
  const text = unwrap(expr);
  const left = text.match(/^([+-]?(?:\d+\.\d+|\d+\.|\.\d+|\d+))\s*\*\s*([A-Za-z_]\w*)$/);
  if (left) return { coeff: Number(left[1]), name: left[2] };
  const right = text.match(/^([A-Za-z_]\w*)\s*\*\s*([+-]?(?:\d+\.\d+|\d+\.|\.\d+|\d+))$/);
  if (right) return { coeff: Number(right[2]), name: right[1] };
  return null;
}

/** `rad + 0.008` er +0.008, `rad - 0.003` er −0.003. Samme navn og større første ledd er fallende. */
function offset(expr) {
  const text = unwrap(expr);
  const plus = text.match(/^([A-Za-z_]\w*)\s*\+\s*([+-]?(?:\d+\.\d+|\d+\.|\.\d+|\d+))$/);
  if (plus) return { name: plus[1], delta: Number(plus[2]) };
  const minus = text.match(/^([A-Za-z_]\w*)\s*-\s*([+-]?(?:\d+\.\d+|\d+\.|\.\d+|\d+))$/);
  if (minus) return { name: minus[1], delta: -Number(minus[2]) };
  return null;
}

function fileLine(fragment, index) {
  const before = fragment.text.slice(0, index);
  return fragment.startLine + (before.match(/\n/g) || []).length;
}

/** Kall der edge0 > edge1, som tall, som `navn + …, navn − …`, eller som px-skala. */
export function reversedSmoothsteps(source, fragmentMeta) {
  const clean = stripComments(source);
  const found = [];
  const re = /smoothstep\s*\(/g;
  let match = re.exec(clean);
  while (match) {
    const open = match.index + match[0].length - 1;
    let depth = 0;
    let end = open;
    for (; end < clean.length; end += 1) {
      if (clean[end] === "(") depth += 1;
      else if (clean[end] === ")") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const args = splitArgs(clean.slice(open + 1, end));
    const line = fragmentMeta ? fileLine(fragmentMeta, match.index) : 0;
    const raw = source.slice(match.index, end + 1).replace(/\s+/g, " ");
    if (args.length < 2) {
      found.push({ line, raw, reason: "for få argumenter" });
    } else {
      const edge0 = args[0];
      const edge1 = args[1];
      const n0 = numeric(edge0);
      const n1 = numeric(edge1);
      if (n0 != null && n1 != null && n0 > n1) {
        found.push({ line, raw, reason: `tall ${n0} > ${n1}` });
      }
      const s0 = scaled(edge0);
      const s1 = scaled(edge1);
      if (s0 && s1 && s0.name === s1.name && s0.coeff > s1.coeff) {
        found.push({ line, raw, reason: `${s0.name}-skala ${s0.coeff} > ${s1.coeff}` });
      }
      const o0 = offset(edge0);
      const o1 = offset(edge1);
      if (o0 && o1 && o0.name === o1.name && o0.delta > o1.delta) {
        found.push({ line, raw, reason: `${o0.name} ${o0.delta} > ${o1.delta}` });
      }
    }
    re.lastIndex = end + 1;
    match = re.exec(clean);
  }
  return found;
}

function hermite(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

test("fragmentet har ingen smoothstep med synkende kanter", () => {
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const fragment = extractFragment(card);
  assert.match(fragment.text, /void main\s*\(/);
  const bad = reversedSmoothsteps(fragment.text, fragment);
  assert.deepEqual(
    bad.map((item) => `${item.line}: ${item.reason}: ${item.raw}`),
    [],
  );
});

test("kjenner igjen fallende tall, rad-uttrykk og px-skala", () => {
  const sample = `
    smoothstep(1.0, 0.22, length(q));
    smoothstep(rad + 0.008, rad - 0.003, d);
    smoothstep(11.0 * px, 7.0 * px, edgeDist);
    smoothstep(0.22, 1.0, length(q));
    smoothstep(rad - 0.003, rad + 0.008, d);
    smoothstep(7.0 * px, 11.0 * px, edgeDist);
    smoothstep(-0.32, -0.05, b.y);
    smoothstep(edge, edge + 0.2, field);
  `;
  const bad = reversedSmoothsteps(sample, null);
  assert.equal(bad.length, 3);
  assert.match(bad[0].reason, /tall/);
  assert.match(bad[1].reason, /rad/);
  assert.match(bad[2].reason, /px-skala/);
});

test("1 minus smoothstep er den speilvendte Hermite-kurven", () => {
  const pairs = [
    [1, 0.22],
    [0.028, 0],
    [1.05, 0.42],
    [1.05, 0.4],
    [1.05, 0.38],
    [0.11, 0.07],
    [0.095, 0.075],
    [0.08, 0.055],
    [0.086 + 0.008, 0.086 - 0.003],
    [0.045, 0],
    [0.03, 0],
    [0.42, 0.05],
    [0.08, 0.035],
    [0.19, 0.145],
  ];
  for (const [high, low] of pairs) {
    for (let i = 0; i <= 24; i += 1) {
      const x = low - 0.02 + ((high - low + 0.04) * i) / 24;
      const direct = hermite(high, low, x);
      const swapped = 1 - hermite(low, high, x);
      assert.ok(Math.abs(direct - swapped) < 1e-12, `${high} ${low} ${x}`);
    }
  }
});
