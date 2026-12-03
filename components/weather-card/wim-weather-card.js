/**
 * <wim-weather-card>
 * Tekst og data ligger i lys DOM. Uten JS er kortet en vanlig lenke.
 * Three.js lastes én gang, og bare når WebGL finnes og bevegelse er tillatt.
 * Ellers brukes SVG-en i samme kort. Én delt renderer. Kort utenfor
 * skjermen og skjult fane tegnes ikke. disconnectedCallback rydder opp.
 */

import { assessCapability, CAPABILITY, pixelRatioCap } from "./capability.js";
import { createRig, updateRig } from "./scene-rig.js";
import {
  parseWeatherPayload,
  payloadFromFields,
  resolveWeather,
} from "./weather-data.js";

const THREE_URL = new URL("./vendor/three@0.187.0/three.module.min.js", import.meta.url);

const VERTEX = `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = `
  uniform float uTime;
  uniform vec2 uRes;
  uniform float uPeriod;
  uniform float uCloud;
  uniform float uPrecip;
  uniform float uLevel;
  uniform float uTemp;
  uniform float uFog;
  uniform float uThunder;
  uniform float uMotion;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.02;
      a *= 0.5;
    }
    return v;
  }

  float rain(vec2 uv, float time, float amount) {
    float speed = time * (1.1 + amount);
    float cols = mix(18.0, 34.0, amount);
    // gl_FragCoord.y er 0 i bunnen. Pluss tid flytter stripene mot lavere y, nedover i kortet.
    vec2 g = vec2(uv.x * cols + uv.y * 5.0, uv.y * 7.0 + speed);
    vec2 id = floor(g);
    vec2 f = fract(g);
    float h = hash(id);
    float show = step(mix(0.58, 0.08, amount), h);
    float streak = smoothstep(0.16, 0.02, abs(f.x - 0.3 - h * 0.28));
    streak *= smoothstep(0.0, 0.08, f.y) * smoothstep(0.62, 0.18, f.y);
    return streak * show;
  }

  float snow(vec2 uv, float time, float amount) {
    float acc = 0.0;
    for (int layer = 0; layer < 3; layer++) {
      float depth = float(layer);
      float scale = 9.0 + depth * 7.0;
      vec2 g = uv * vec2(scale, scale * 0.85);
      g.x += sin(uv.y * 8.0 + time * (0.25 + depth * 0.1) + depth) * 0.18;
      // Samme akse som regnet: pluss tid er nedover i kortet.
      g.y += time * (0.08 + depth * 0.035) * (1.0 + amount);
      vec2 id = floor(g);
      vec2 f = fract(g) - 0.5;
      float h = hash(id + depth * 3.1);
      float show = step(0.78 - amount * 0.42, h);
      float flake = smoothstep(0.22, 0.04, length(f));
      acc = max(acc, flake * show);
    }
    return acc;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / max(uRes, vec2(1.0));
    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 p = vec2(uv.x * aspect, uv.y);
    float motion = clamp(uMotion, 0.0, 1.0);
    float time = uTime * motion;

    float warm = clamp(uTemp / 24.0, 0.0, 1.0);
    float cold = clamp(-uTemp / 16.0, 0.0, 1.0);

    vec3 dayTop = mix(vec3(0.58, 0.67, 0.90), vec3(0.97, 0.70, 0.46), warm);
    dayTop = mix(dayTop, vec3(0.42, 0.64, 0.93), cold);
    vec3 dayHor = mix(vec3(0.90, 0.89, 0.96), vec3(0.99, 0.86, 0.74), warm);
    dayHor = mix(dayHor, vec3(0.76, 0.86, 0.97), cold);

    vec3 nightTop = mix(vec3(0.045, 0.055, 0.13), vec3(0.11, 0.06, 0.13), warm);
    nightTop = mix(nightTop, vec3(0.03, 0.055, 0.15), cold);
    vec3 nightHor = mix(vec3(0.10, 0.11, 0.20), vec3(0.20, 0.11, 0.16), warm);

    vec3 twiTop = vec3(0.20, 0.15, 0.36);
    vec3 twiHor = mix(vec3(0.75, 0.45, 0.44), vec3(0.40, 0.38, 0.60), cold);

    float g = smoothstep(0.0, 1.0, uv.y);
    vec3 dayCol = mix(dayHor, dayTop, g);
    vec3 nightCol = mix(nightHor, nightTop, g);
    vec3 twiCol = mix(twiHor, twiTop, g);
    float dayW = 1.0 - smoothstep(0.0, 1.0, uPeriod);
    float nightW = smoothstep(1.0, 2.0, uPeriod);
    float twiW = clamp(1.0 - dayW - nightW, 0.0, 1.0);
    vec3 col = dayCol * dayW + twiCol * twiW + nightCol * nightW;

    float cover = clamp(uCloud, 0.0, 1.0);
    float drift = time * 0.02;
    float n1 = fbm(vec2(p.x * 1.15 + drift, p.y * 2.3 + 1.5));
    float n2 = fbm(vec2(p.x * 2.1 - drift * 1.3 + n1, p.y * 3.2));
    float field = n1 * 0.62 + n2 * 0.38;
    float edge = mix(0.74, 0.26, cover);
    float clouds = smoothstep(edge, edge + 0.2, field);
    clouds *= smoothstep(0.02, 0.38, uv.y);
    vec3 cloudCol = mix(vec3(0.98, 0.98, 1.0), vec3(0.40, 0.44, 0.58), nightW);
    cloudCol = mix(cloudCol, vec3(0.62, 0.56, 0.70), twiW);
    col = mix(col, col * mix(vec3(0.78), vec3(0.62), nightW), cover * 0.45);
    col = mix(col, cloudCol, clouds * (0.35 + cover * 0.6));

    vec2 sunPos = vec2(aspect * 0.80, 0.76);
    float sd = length(p - sunPos);
    float sunVis = (1.0 - nightW) * (1.0 - smoothstep(0.42, 0.92, cover));
    sunVis *= uFog > 0.5 ? 0.35 : 1.0;
    col += vec3(1.0, 0.86, 0.48) * smoothstep(0.11, 0.07, sd) * sunVis;
    col += vec3(1.0, 0.78, 0.42) * exp(-sd * 4.2) * 0.55 * sunVis;

    vec2 moonPos = vec2(aspect * 0.80, 0.74);
    vec2 m = p - moonPos;
    float body = smoothstep(0.095, 0.075, length(m));
    float bite = smoothstep(0.08, 0.055, length(m - vec2(0.045, 0.018)));
    float crescent = clamp(body - bite, 0.0, 1.0);
    float moonVis = nightW * (1.0 - smoothstep(0.5, 1.0, cover) * 0.75);
    moonVis *= uFog > 0.5 ? 0.4 : 1.0;
    col += vec3(0.93, 0.94, 1.0) * crescent * moonVis;
    col += vec3(0.72, 0.76, 1.0) * exp(-length(m) * 9.0) * 0.4 * moonVis;

    vec2 sg = p * vec2(26.0, 20.0);
    vec2 sid = floor(sg);
    vec2 sf = fract(sg) - 0.5;
    float sh = hash(sid);
    float tw = motion > 0.5 ? 0.55 + 0.45 * sin(uTime * (1.2 + sh * 3.0) + sh * 30.0) : 0.85;
    float star = smoothstep(0.045, 0.0, length(sf)) * step(0.84, sh) * tw;
    star *= moonVis * (1.0 - clouds);
    col += vec3(0.95, 0.96, 1.0) * star;

    float rainW = 0.0;
    float snowW = 0.0;
    if (uPrecip > 0.5 && uPrecip < 1.5) rainW = 1.0;
    else if (uPrecip > 1.5 && uPrecip < 2.5) snowW = 1.0;
    else if (uPrecip > 2.5) {
      rainW = 0.65;
      snowW = 0.7;
    }
    float amount = clamp(max(uLevel, 0.35), 0.0, 1.0);
    if (rainW > 0.0) {
      float r = rain(uv, time, amount) * rainW;
      vec3 dropCol = mix(vec3(0.16, 0.24, 0.52), vec3(0.74, 0.82, 1.0), nightW);
      col = mix(col, dropCol, clamp(r * 0.88, 0.0, 1.0));
    }
    if (snowW > 0.0) {
      float s = snow(uv, time, amount) * snowW;
      col = mix(col, vec3(1.0), s);
    }

    if (uFog > 0.5) {
      float ft = time * 0.04;
      float f1 = fbm(vec2(p.x * 0.7 + ft, 2.2));
      float f2 = fbm(vec2(p.x * 1.4 - ft, p.y * 1.8 + 4.0));
      float fog = smoothstep(0.32, 0.75, f1 * 0.55 + f2 * 0.55);
      fog *= 0.45 + 0.55 * (1.0 - uv.y);
      vec3 fogCol = mix(vec3(0.91, 0.92, 0.96), vec3(0.55, 0.58, 0.68), nightW);
      col = mix(col, fogCol, fog * 0.88);
    }

    if (uThunder > 0.5) {
      vec2 b = p - vec2(aspect * 0.58, 0.58);
      float zig = abs(b.x - 0.07 * sin(b.y * 26.0));
      float bolt = smoothstep(0.03, 0.0, zig);
      bolt *= smoothstep(-0.32, -0.05, b.y) * smoothstep(0.42, 0.05, b.y);
      float flash = 0.72;
      if (motion > 0.5) {
        float cyc = fract(uTime * 0.22);
        float burst = smoothstep(0.0, 0.02, cyc) * smoothstep(0.08, 0.035, cyc);
        burst += 0.65 * smoothstep(0.11, 0.13, cyc) * smoothstep(0.19, 0.145, cyc);
        flash = 0.55 + burst;
      }
      col += vec3(0.98, 0.95, 0.72) * bolt * flash;
    }

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

const SCENE_SVG = `<svg class="wim-svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden="true">
  <g class="stars night-only">
    <circle class="star" cx="22" cy="24" r="1.3"></circle>
    <circle class="star" cx="46" cy="42" r="0.8"></circle>
    <circle class="star" cx="68" cy="18" r="1.2"></circle>
    <circle class="star" cx="96" cy="36" r="0.7"></circle>
    <circle class="star" cx="124" cy="16" r="1.1"></circle>
    <circle class="star" cx="150" cy="44" r="0.8"></circle>
    <circle class="star" cx="178" cy="20" r="1.2"></circle>
    <circle class="star" cx="206" cy="38" r="0.7"></circle>
    <circle class="star" cx="232" cy="14" r="1.0"></circle>
    <circle class="star" cx="280" cy="30" r="0.8"></circle>
    <circle class="star" cx="36" cy="64" r="0.6"></circle>
    <circle class="star" cx="164" cy="58" r="0.7"></circle>
  </g>
  <g class="sun day-only" transform="translate(250 52)">
    <circle class="sun-glow" r="36"></circle>
    <g class="sun-rays">
      <line x1="0" y1="-22" x2="0" y2="-34"></line>
      <line x1="15.56" y1="-15.56" x2="24.04" y2="-24.04"></line>
      <line x1="22" y1="0" x2="34" y2="0"></line>
      <line x1="15.56" y1="15.56" x2="24.04" y2="24.04"></line>
      <line x1="0" y1="22" x2="0" y2="34"></line>
      <line x1="-15.56" y1="15.56" x2="-24.04" y2="24.04"></line>
      <line x1="-22" y1="0" x2="-34" y2="0"></line>
      <line x1="-15.56" y1="-15.56" x2="-24.04" y2="-24.04"></line>
    </g>
    <circle class="sun-disc" r="16"></circle>
  </g>
  <g class="moon night-only">
    <circle class="moon-glow" cx="250" cy="52" r="20"></circle>
    <path class="moon-disc" d="M258 34 A18 18 0 1 1 258 70 A13 13 0 1 0 258 34 Z"></path>
  </g>
  <g class="thunder">
    <path class="bolt" d="M168 28 L148 86 L162 84 L142 132 L190 78 L172 80 L196 28 Z"></path>
  </g>
  <g class="cloud cloud-a">
    <ellipse cx="78" cy="62" rx="32" ry="16"></ellipse>
    <ellipse cx="104" cy="56" rx="24" ry="15"></ellipse>
    <ellipse cx="56" cy="64" rx="18" ry="12"></ellipse>
  </g>
  <g class="cloud cloud-b">
    <ellipse cx="196" cy="74" rx="36" ry="17"></ellipse>
    <ellipse cx="226" cy="68" rx="22" ry="14"></ellipse>
    <ellipse cx="170" cy="72" rx="18" ry="12"></ellipse>
  </g>
  <g class="cloud cloud-c">
    <ellipse cx="130" cy="46" rx="40" ry="18"></ellipse>
    <ellipse cx="168" cy="42" rx="26" ry="14"></ellipse>
    <ellipse cx="100" cy="48" rx="20" ry="12"></ellipse>
  </g>
  <g class="fog">
    <ellipse class="fog-band" cx="90" cy="110" rx="100" ry="18"></ellipse>
    <ellipse class="fog-band" cx="210" cy="130" rx="120" ry="22"></ellipse>
    <ellipse class="fog-band" cx="140" cy="156" rx="110" ry="16"></ellipse>
  </g>
  <g class="precip-rain">
    <g class="drops-light">
      <line class="drop" x1="30" y1="20" x2="24" y2="36"></line>
      <line class="drop" x1="70" y1="48" x2="64" y2="64"></line>
      <line class="drop" x1="120" y1="16" x2="114" y2="32"></line>
      <line class="drop" x1="180" y1="40" x2="174" y2="56"></line>
      <line class="drop" x1="230" y1="18" x2="224" y2="34"></line>
      <line class="drop" x1="280" y1="50" x2="274" y2="66"></line>
    </g>
    <g class="drops-mod">
      <line class="drop" x1="48" y1="34" x2="42" y2="50"></line>
      <line class="drop" x1="96" y1="12" x2="90" y2="28"></line>
      <line class="drop" x1="150" y1="44" x2="144" y2="60"></line>
      <line class="drop" x1="200" y1="22" x2="194" y2="38"></line>
      <line class="drop" x1="250" y1="58" x2="244" y2="74"></line>
      <line class="drop" x1="300" y1="28" x2="294" y2="44"></line>
    </g>
    <g class="drops-heavy">
      <line class="drop" x1="20" y1="60" x2="14" y2="76"></line>
      <line class="drop" x1="60" y1="8" x2="54" y2="24"></line>
      <line class="drop" x1="110" y1="36" x2="104" y2="52"></line>
      <line class="drop" x1="160" y1="8" x2="154" y2="24"></line>
      <line class="drop" x1="210" y1="48" x2="204" y2="64"></line>
      <line class="drop" x1="260" y1="12" x2="254" y2="28"></line>
    </g>
  </g>
  <g class="precip-snow">
    <g class="flakes-light">
      <circle class="flake" cx="36" cy="28" r="3.2"></circle>
      <circle class="flake" cx="90" cy="52" r="2.4"></circle>
      <circle class="flake" cx="150" cy="22" r="2.8"></circle>
      <circle class="flake" cx="210" cy="46" r="3.4"></circle>
      <circle class="flake" cx="270" cy="24" r="2.2"></circle>
    </g>
    <g class="flakes-mod">
      <circle class="flake" cx="54" cy="40" r="2.6"></circle>
      <circle class="flake" cx="120" cy="16" r="3"></circle>
      <circle class="flake" cx="180" cy="58" r="2.2"></circle>
      <circle class="flake" cx="240" cy="18" r="2.8"></circle>
      <circle class="flake" cx="300" cy="44" r="2.4"></circle>
    </g>
    <g class="flakes-heavy">
      <circle class="flake" cx="24" cy="16" r="2.2"></circle>
      <circle class="flake" cx="70" cy="64" r="3"></circle>
      <circle class="flake" cx="130" cy="36" r="2.5"></circle>
      <circle class="flake" cx="190" cy="12" r="2.8"></circle>
      <circle class="flake" cx="250" cy="60" r="2.2"></circle>
      <circle class="flake" cx="300" cy="30" r="3.2"></circle>
    </g>
  </g>
</svg>`;

const session = {
  downgraded: false,
  score: 0,
  hardStop: null,
  first3dAt: 0,
  frameTimes: [],
};

function glMode(mode) {
  return mode === "shader" || mode === "3d" || mode === "webgl";
}

function pageScene() {
  try {
    const value = new URLSearchParams(window.location.search).get("scene");
    if (value === "3d" || value === "shader" || value === "svg") return value;
  } catch {
    /* ingen location i noen tester */
  }
  return null;
}

function forcedScene(el) {
  const attr = el?.getAttribute("render-mode");
  if (attr === "3d" || attr === "shader" || attr === "svg") return attr;
  return pageScene();
}

function connectionInfo() {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  return {
    saveData: Boolean(conn?.saveData),
    effectiveType: typeof conn?.effectiveType === "string" ? conn.effectiveType : "",
  };
}

function readRendererString() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false });
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const value = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

function caveatBlocksWebGL2() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    const ok = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !ok;
  } catch {
    return true;
  }
}

let webgl2Ok = null;
let autoVerdict = null;

function detectWebGL2() {
  if (webgl2Ok != null) return webgl2Ok;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false });
    webgl2Ok = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl2Ok = false;
  }
  return webgl2Ok;
}

const debug = {
  revision: "",
  threeLoads: 0,
  rendererAlive: false,
  cards: 0,
  webglCards: 0,
  visible: 0,
  painted: 0,
  dpr: 1,
  drawCalls: 0,
  frameTimes: [],
  jsTimes: [],
  gpuTimes: [],
  gpuTimer: false,
  tier: "",
  score: 0,
  hardStop: null,
  downgraded: false,
  fps: null,
  sun: false,
  gpuZero: 0,
  gpuDisjoint: 0,
  buffer: [0, 0],
};
globalThis.__wimWeatherDebug = debug;

const records = new Map();
const motionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");

let threePromise = null;
let renderer = null;
let sharedRig = null;
let linearSpace = "";
let srgbSpace = "";
let material = null;
let geometry = null;
let threeScene = null;
let camera = null;
let bufferW = 0;
let bufferH = 0;
let raf = 0;
let lastNow = 0;
let io = null;
let visBound = false;
let sceneMarked = false;
let textMarked = false;
let webglOk = null;
let gpuExt = null;
let gpuGl = null;
const gpuPending = [];

function motionAllowed() {
  return !motionMedia.matches;
}

function pushSample(list, value) {
  list.push(value);
  if (list.length > 480) list.shift();
}

function markOnce(name) {
  if (performance.getEntriesByName(name).length > 0) return;
  performance.mark(name);
}

function detectWebGL() {
  if (webglOk != null) return webglOk;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false })
      || canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    webglOk = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglOk = false;
  }
  return webglOk;
}

function loadThree() {
  if (!threePromise) {
    debug.threeLoads += 1;
    const url = THREE_URL.href;
    threePromise = import(url).then((mod) => {
      debug.revision = String(mod.REVISION ?? "");
      return mod;
    }).catch((error) => {
      threePromise = null;
      throw error;
    });
  }
  return threePromise;
}

function syncCounts() {
  let webglCards = 0;
  let visible = 0;
  for (const rec of records.values()) {
    if (glMode(rec.mode)) webglCards += 1;
    if (glMode(rec.mode) && rec.visible) visible += 1;
  }
  debug.cards = records.size;
  debug.webglCards = webglCards;
  debug.visible = visible;
  debug.rendererAlive = Boolean(renderer);
}

function cloudUniform(level) {
  return [0.04, 0.34, 0.62, 0.94][level] ?? 0.7;
}

function levelUniform(level) {
  return [0, 0.45, 0.72, 1][level] ?? 0.5;
}

function periodUniform(period) {
  if (period === "night") return 2;
  if (period === "twilight") return 1;
  return 0;
}

function precipUniform(precip) {
  if (precip === "rain") return 1;
  if (precip === "snow") return 2;
  if (precip === "sleet") return 3;
  return 0;
}

function stopLoop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function kick() {
  if (raf || document.hidden) return;
  for (const rec of records.values()) {
    if (glMode(rec.mode) && (rec.visible || rec.dirty)) {
      raf = requestAnimationFrame(loop);
      return;
    }
  }
}

function pollGpu() {
  if (!gpuGl || !gpuExt || gpuPending.length === 0) return;
  const left = [];
  let disjoint = false;
  try {
    disjoint = Boolean(gpuGl.getParameter(gpuExt.GPU_DISJOINT_EXT));
  } catch {
    disjoint = true;
  }
  for (const query of gpuPending) {
    if (disjoint) {
      gpuGl.deleteQuery(query);
      debug.gpuDisjoint += 1;
      continue;
    }
    const ready = gpuGl.getQueryParameter(query, gpuGl.QUERY_RESULT_AVAILABLE);
    if (!ready) {
      left.push(query);
      continue;
    }
    const ns = gpuGl.getQueryParameter(query, gpuGl.QUERY_RESULT);
    gpuGl.deleteQuery(query);
    if (typeof ns === "number" && ns > 0) pushSample(debug.gpuTimes, ns / 1e6);
    else debug.gpuZero += 1;
  }
  gpuPending.length = 0;
  gpuPending.push(...left);
}

function wantedDpr(cssWidth) {
  const raw = window.devicePixelRatio || 1;
  return Math.min(raw, pixelRatioCap(session.score, cssWidth), CAPABILITY.maxDpr);
}

function note3dFrame(now, dt) {
  if (session.downgraded) return;
  if (!session.first3dAt) session.first3dAt = now;
  if (now - session.first3dAt < CAPABILITY.warmupMs) return;
  if (!(dt > 0 && dt < 250)) return;
  session.frameTimes.push({ t: now, dt });
  const cutoff = now - CAPABILITY.windowMs;
  session.frameTimes = session.frameTimes.filter((sample) => sample.t >= cutoff);
  if (session.frameTimes.length < 2) return;
  const span = session.frameTimes.at(-1).t - session.frameTimes[0].t;
  if (span < CAPABILITY.windowMs - 80) return;
  const avg = session.frameTimes.reduce((sum, sample) => sum + sample.dt, 0) / session.frameTimes.length;
  debug.fps = 1000 / avg;
  if (debug.fps < CAPABILITY.minFps) downgradeToShader();
}

function downgradeToShader() {
  if (session.downgraded) return;
  session.downgraded = true;
  debug.downgraded = true;
  debug.tier = "shader";
  sharedRig?.dispose();
  sharedRig = null;
  for (const rec of records.values()) {
    if (rec.mode === "3d") {
      rec.mode = "shader";
      rec.el.dataset.scene = "shader";
    }
  }
}

function paint(rec, now) {
  if (!renderer || !material || !glMode(rec.mode) || !rec.canvas || !rec.model) return false;
  const rect = rec.link.getBoundingClientRect();
  const dpr = wantedDpr(rect.width);
  debug.dpr = dpr;
  const w = Math.max(0, Math.round(rect.width * dpr / 4) * 4);
  const h = Math.max(0, Math.round(rect.height * dpr / 4) * 4);
  if (w < 8 || h < 8) return false;
  if (bufferW !== w || bufferH !== h) {
    bufferW = w;
    bufferH = h;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    debug.buffer = [w, h];
  }
  const view = rec.model.scene;
  const uniforms = material.uniforms;
  uniforms.uTime.value = now * 0.001;
  uniforms.uRes.value.set(w, h);
  uniforms.uPeriod.value = periodUniform(view.period);
  uniforms.uCloud.value = cloudUniform(view.cloudiness);
  uniforms.uPrecip.value = precipUniform(view.precip);
  uniforms.uLevel.value = levelUniform(view.precipLevel);
  uniforms.uTemp.value = rec.model.temp;
  uniforms.uFog.value = view.fog ? 1 : 0;
  uniforms.uThunder.value = view.thunder ? 1 : 0;
  uniforms.uMotion.value = motionAllowed() ? 1 : 0;
  renderer.setViewport(0, 0, w, h);
  renderer.setScissorTest(false);
  let query = null;
  if (gpuExt && gpuGl) {
    query = gpuGl.createQuery();
    gpuGl.beginQuery(gpuExt.TIME_ELAPSED_EXT, query);
  }
  renderer.outputColorSpace = linearSpace;
  renderer.autoClear = true;
  renderer.render(threeScene, camera);
  if (rec.mode === "3d" && sharedRig) {
    const rig = sharedRig;
    rig.camera.aspect = w / Math.max(h, 1);
    rig.camera.updateProjectionMatrix();
    updateRig(rig, {
      time: now * 0.001,
      precip: view.precip,
      level: view.precipLevel,
      sun: rec.model.sun,
      night: view.period === "night",
      fog: view.fog,
    });
    debug.sun = Boolean(rec.model.sun);
    renderer.outputColorSpace = srgbSpace;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(rig.scene, rig.camera);
    if (!session.first3dAt) markOnce("wim-weather-3d");
  }
  if (query) {
    gpuGl.endQuery(gpuExt.TIME_ELAPSED_EXT);
    gpuPending.push(query);
  }
  debug.drawCalls = renderer.info.render.calls;
  if (rec.canvas.width !== w || rec.canvas.height !== h) {
    rec.canvas.width = w;
    rec.canvas.height = h;
  }
  rec.ctx.drawImage(renderer.domElement, 0, 0, w, h);
  if (rec.el.dataset.painted !== "1") {
    rec.el.dataset.painted = "1";
    debug.painted += 1;
    markOnce("wim-weather-scene");
    sceneMarked = true;
  }
  return true;
}

function loop(now) {
  raf = 0;
  const dt = lastNow ? now - lastNow : 0;
  lastNow = now;
  const t0 = performance.now();
  let painted = 0;
  let visible = 0;
  for (const rec of records.values()) {
    if (!glMode(rec.mode)) continue;
    if (rec.visible) visible += 1;
    const drew3d = rec.mode === "3d" && rec.visible;
    if (rec.visible || rec.dirty) {
      if (paint(rec, now)) {
        painted += 1;
        rec.dirty = false;
        if (drew3d) note3dFrame(now, dt);
      }
    }
  }
  const js = performance.now() - t0;
  if (painted > 0 && dt > 0 && dt < 250) {
    pushSample(debug.frameTimes, dt);
    pushSample(debug.jsTimes, js);
  }
  pollGpu();
  syncCounts();
  if (visible > 0 && !document.hidden) raf = requestAnimationFrame(loop);
}

function onVisibility() {
  if (document.hidden) stopLoop();
  else kick();
}

function bindVisibility() {
  if (visBound) return;
  document.addEventListener("visibilitychange", onVisibility);
  visBound = true;
}

function unbindVisibility() {
  if (!visBound) return;
  document.removeEventListener("visibilitychange", onVisibility);
  visBound = false;
}

function disposeRenderer() {
  stopLoop();
  sharedRig?.dispose();
  sharedRig = null;
  if (gpuGl) {
    for (const query of gpuPending) gpuGl.deleteQuery(query);
  }
  gpuPending.length = 0;
  gpuExt = null;
  gpuGl = null;
  geometry?.dispose();
  material?.dispose();
  if (renderer) {
    renderer.dispose();
    const gl = renderer.getContext?.();
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    renderer.domElement?.remove();
  }
  renderer = null;
  material = null;
  geometry = null;
  threeScene = null;
  camera = null;
  bufferW = 0;
  bufferH = 0;
  debug.rendererAlive = false;
  debug.buffer = [0, 0];
  if (records.size === 0) unbindVisibility();
  syncCounts();
}

function ensureRenderer(THREE) {
  if (renderer) return true;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: true,
      failIfMajorPerformanceCaveat: false,
    });
  } catch {
    webglOk = false;
    return false;
  }
    linearSpace = THREE.LinearSRGBColorSpace;
    srgbSpace = THREE.SRGBColorSpace;
    renderer.outputColorSpace = linearSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 1);
  const gl = renderer.getContext();
  gpuGl = gl;
  gpuExt = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  debug.gpuTimer = Boolean(gpuExt);
  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    session.downgraded = true;
    debug.downgraded = true;
    debug.tier = "shader";
    for (const rec of records.values()) {
      if (rec.mode === "3d") {
        rec.mode = "shader";
        rec.el.dataset.scene = "shader";
      }
    }
    disposeRenderer();
    for (const rec of records.values()) {
      if (rec.mode === "shader") rec.dirty = true;
    }
    kick();
  });
  geometry = new THREE.PlaneGeometry(2, 2);
  material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uPeriod: { value: 0 },
      uCloud: { value: 0 },
      uPrecip: { value: 0 },
      uLevel: { value: 0 },
      uTemp: { value: 0 },
      uFog: { value: 0 },
      uThunder: { value: 0 },
      uMotion: { value: 1 },
    },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  threeScene = new THREE.Scene();
  threeScene.add(mesh);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 1;
  debug.rendererAlive = true;
  bindVisibility();
  return true;
}

function ensureIo() {
  if (io) return io;
  io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const rec = records.get(entry.target);
      if (!rec) continue;
      rec.visible = entry.isIntersecting;
    }
    syncCounts();
    kick();
  }, { root: null, rootMargin: "80px 0px", threshold: 0.01 });
  return io;
}

function pageTier() {
  const modes = [...records.values()].map((item) => item.mode);
  if (modes.includes("3d")) return "3d";
  if (modes.includes("shader") || modes.includes("webgl")) return "shader";
  if (modes.includes("pending")) return "pending";
  if (modes.includes("svg")) return "svg";
  return "off";
}

function setMode(rec, mode) {
  const keepCanvas = glMode(mode) && glMode(rec.mode) && rec.canvas?.isConnected;
  rec.mode = mode;
  rec.el.dataset.scene = mode;
  debug.tier = pageTier();
  if (!glMode(mode)) {
    rec.link.classList.remove("is-webgl");
    if (!keepCanvas) {
      rec.canvas?.remove();
      rec.canvas = null;
      rec.ctx = null;
    }
    io?.unobserve(rec.el);
    rec.ro?.disconnect();
    rec.ro = null;
    rec.visible = false;
    if (![...records.values()].some((item) => glMode(item.mode) || item.mode === "pending")) {
      disposeRenderer();
    }
  }
  syncCounts();
}

function chooseTier(el) {
  const forced = forcedScene(el);
  if (!motionAllowed() || forced === "svg") return "svg";
  if (!detectWebGL()) return "svg";
  if (forced === "shader" || session.downgraded) return "shader";
  if (!detectWebGL2()) return "shader";
  const net = connectionInfo();
  if (net.saveData || net.effectiveType === "2g" || net.effectiveType === "slow-2g") {
    session.hardStop = net.saveData ? "save-data" : "network";
    debug.hardStop = session.hardStop;
    return "shader";
  }
  if (forced === "3d") {
    session.score = Math.max(session.score, CAPABILITY.minScore);
    debug.score = session.score;
    debug.hardStop = null;
    return "3d";
  }
  if (!autoVerdict) {
    autoVerdict = assessCapability({
      webgl2: true,
      caveat: caveatBlocksWebGL2(),
      saveData: false,
      effectiveType: net.effectiveType,
      deviceMemory: navigator.deviceMemory,
      hardwareConcurrency: navigator.hardwareConcurrency,
      renderer: readRendererString(),
    });
  }
  const verdict = autoVerdict;
  session.score = verdict.score;
  session.hardStop = verdict.hardStop;
  debug.score = verdict.score;
  debug.hardStop = verdict.hardStop;
  return verdict.allow3d ? "3d" : "shader";
}

function ensureLink(el) {
  let link = el.querySelector("a.card");
  if (!link) {
    link = document.createElement("a");
    link.className = "card";
    const href = el.getAttribute("href");
    link.href = href || "https://example.org/vaer";
    el.append(link);
  }
  return link;
}

function textOf(root, selector) {
  return root.querySelector(selector)?.textContent?.trim() ?? "";
}

function ensureNodes(link) {
  let host = link.querySelector(".wim-copy");
  if (!host) {
    host = document.createElement("div");
    host.className = "wim-copy";
    const movable = [...link.childNodes].filter((node) => !(node instanceof Element && node.classList.contains("wim-scene")));
    for (const node of movable) host.append(node);
    link.append(host);
  }
  if (!host.querySelector("h3")) {
    const heading = document.createElement("h3");
    heading.textContent = "Vær";
    host.prepend(heading);
  }
  if (!host.querySelector(".wim-temp")) {
    const temp = document.createElement("p");
    temp.className = "wim-temp";
    host.querySelector("h3").insertAdjacentElement("afterend", temp);
  }
  let summary = host.querySelector(".summary");
  if (!summary) {
    summary = document.createElement("p");
    summary.className = "summary wim-condition";
    host.querySelector(".wim-temp").insertAdjacentElement("afterend", summary);
  } else {
    summary.classList.add("wim-condition");
  }
  if (!host.querySelector(".url")) {
    const url = document.createElement("span");
    url.className = "url";
    summary.insertAdjacentElement("afterend", url);
  }
  if (!host.querySelector(".wim-meta")) {
    const meta = document.createElement("p");
    meta.className = "wim-meta";
    host.querySelector(".url").insertAdjacentElement("afterend", meta);
  }
  return host;
}

function fromWimFm(src) {
  try {
    return new URL(src, document.baseURI).hostname === "wim.fm";
  } catch {
    return false;
  }
}

function applyDom(rec) {
  const { link, model, sourceUrl } = rec;
  const view = model.scene;
  link.classList.add("wim-card");
  link.dataset.period = view.period;
  link.dataset.cloudiness = String(view.cloudiness);
  link.dataset.precip = view.precip;
  link.dataset.level = String(view.precipLevel);
  link.dataset.fog = view.fog ? "true" : "false";
  link.dataset.thunder = view.thunder ? "true" : "false";
  link.dataset.status = model.stale ? "stale" : "ok";
  link.style.setProperty("--temp-hue", model.cssVars.hue);
  link.style.setProperty("--temp-mix", model.cssVars.mix);
  const host = ensureNodes(link);
  const temp = host.querySelector(".wim-temp");
  const summary = host.querySelector(".summary");
  const meta = host.querySelector(".wim-meta");
  if (temp) temp.textContent = model.tempText;
  if (summary) summary.textContent = model.condition;
  if (meta) {
    const bits = [];
    if (model.updatedText) bits.push(model.updatedText);
    if (fromWimFm(sourceUrl)) bits.push("Data fra MET Norway / Yr");
    meta.textContent = bits.join(" · ");
  }
  const title = textOf(host, "h3") || "Vær";
  const url = textOf(host, ".url");
  const parts = [title, `${model.condition}, ${model.tempText}`];
  if (model.updatedText) parts.push(model.updatedText);
  if (url) parts.push(url);
  link.setAttribute("aria-label", parts.join(". "));
}

function ensureScene(link) {
  let scene = link.querySelector(":scope > .wim-scene");
  if (!scene) {
    scene = document.createElement("div");
    scene.className = "wim-scene";
    scene.setAttribute("aria-hidden", "true");
    link.prepend(scene);
  }
  if (!scene.querySelector(".wim-svg")) scene.insertAdjacentHTML("afterbegin", SCENE_SVG);
  return scene;
}

async function loadUrl(src) {
  const res = await fetch(src, { method: "GET", credentials: "omit" });
  if (res.status === 503) return { error: "unavailable" };
  if (!res.ok) return { error: `http-${res.status}` };
  try {
    return parseWeatherPayload(await res.json());
  } catch {
    return { error: "invalid" };
  }
}

function showFallback(rec) {
  rec.model = null;
  rec.link.classList.remove("is-webgl");
  rec.link.querySelector(":scope > .wim-scene")?.remove();
  setMode(rec, "off");
}

async function enableGraphics(rec) {
  const tier = chooseTier(rec.el);
  if (tier === "svg") {
    setMode(rec, "svg");
    return;
  }
  if (glMode(rec.mode) && rec.canvas?.isConnected && rec.mode === tier) {
    rec.dirty = true;
    kick();
    return;
  }
  if (rec.enabling) return;
  rec.mode = "pending";
  rec.el.dataset.scene = "pending";
  const started = performance.now();
  rec.enabling = (async () => {
    let THREE;
    try {
      THREE = await loadThree();
    } catch {
      setMode(rec, "svg");
      return;
    }
    if (!rec.el.isConnected) return;
    const next = chooseTier(rec.el);
    if (next === "svg" || !detectWebGL()) {
      setMode(rec, "svg");
      return;
    }
    if (performance.now() - started > CAPABILITY.loadTimeoutMs && next === "3d") {
      session.hardStop = "timeout";
      debug.hardStop = "timeout";
    }
    const use3d = next === "3d" && debug.hardStop !== "timeout" && !session.downgraded;
    if (!ensureRenderer(THREE)) {
      setMode(rec, "svg");
      return;
    }
    if (use3d && !sharedRig) {
      try {
        sharedRig = createRig(THREE);
      } catch {
        sharedRig = null;
      }
    }
    const mode = use3d && sharedRig ? "3d" : "shader";
    if (!rec.canvas?.isConnected) {
      const scene = ensureScene(rec.link);
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      scene.append(canvas);
      rec.canvas = canvas;
      rec.ctx = canvas.getContext("2d", { alpha: false });
    }
    rec.mode = mode;
    rec.el.dataset.scene = mode;
    debug.tier = mode;
    rec.link.classList.add("is-webgl");
    rec.dirty = true;
    rec.ro?.disconnect();
    rec.ro = new ResizeObserver(() => {
      rec.dirty = true;
      kick();
    });
    rec.ro.observe(rec.link);
    ensureIo().observe(rec.el);
    syncCounts();
    kick();
  })().finally(() => {
    rec.enabling = null;
  });
  await rec.enabling;
}

function syncGraphics(rec) {
  if (!rec.model) {
    showFallback(rec);
    return;
  }
  ensureScene(rec.link);
  if (!motionAllowed() || !detectWebGL() || forcedScene(rec.el) === "svg") setMode(rec, "svg");
  else enableGraphics(rec);
}

function fieldsFromElement(el) {
  const symbol = el.getAttribute("symbol-code");
  const temp = el.getAttribute("temp");
  if (symbol == null && temp == null) return null;
  return payloadFromFields({
    symbolCode: symbol,
    temp,
    isNight: el.getAttribute("is-night"),
    updated: el.getAttribute("updated"),
    sunAzimuth: el.getAttribute("sun-azimuth"),
    sunElevation: el.getAttribute("sun-elevation"),
  });
}

class WimWeatherCard extends HTMLElement {
  static get observedAttributes() {
    return ["symbol-code", "temp", "is-night", "updated", "src", "sun-azimuth", "sun-elevation", "render-mode"];
  }

  connectedCallback() {
    this._alive = true;
    if (!textMarked) {
      markOnce("wim-weather-text");
      textMarked = true;
    }
    const link = ensureLink(this);
    let rec = records.get(this);
    if (!rec) {
      rec = { el: this, link, mode: "off", visible: false, dirty: false, model: null, sourceUrl: "" };
      records.set(this, rec);
    }
    rec.link = link;
    this._boot();
  }

  disconnectedCallback() {
    this._alive = false;
    this._token = (this._token || 0) + 1;
    const rec = records.get(this);
    if (!rec) return;
    rec.canvas?.remove();
    io?.unobserve(this);
    rec.ro?.disconnect();
    records.delete(this);
    if (![...records.values()].some((item) => glMode(item.mode) || item.mode === "pending")) {
      disposeRenderer();
    }
    if (records.size === 0) {
      io?.disconnect();
      io = null;
      unbindVisibility();
    }
    syncCounts();
  }

  attributeChangedCallback() {
    if (!this._alive) return;
    this._boot();
  }

  _boot() {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (this._alive) this._refresh();
    });
  }

  async _refresh() {
    const token = (this._token = (this._token || 0) + 1);
    const rec = records.get(this);
    if (!rec) return;
    const attr = fieldsFromElement(this);
    const src = this.getAttribute("src");
    if (attr?.payload) {
      rec.model = resolveWeather(attr.payload);
      rec.sourceUrl = "";
      applyDom(rec);
      syncGraphics(rec);
    }
    if (!src) {
      if (!attr?.payload) showFallback(rec);
      return;
    }
    let result;
    try {
      result = await loadUrl(src);
    } catch {
      result = { error: "network" };
    }
    if (!this._alive || token !== this._token || !records.has(this)) return;
    if (result.payload) {
      rec.model = resolveWeather(result.payload);
      rec.sourceUrl = src;
      applyDom(rec);
      syncGraphics(rec);
      return;
    }
    if (!attr?.payload) showFallback(rec);
  }
}

motionMedia.addEventListener("change", () => {
  for (const rec of records.values()) syncGraphics(rec);
});

if (!customElements.get("wim-weather-card")) {
  customElements.define("wim-weather-card", WimWeatherCard);
}
