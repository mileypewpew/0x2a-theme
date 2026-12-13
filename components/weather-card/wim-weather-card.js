/**
 * <wim-weather-card>
 * Tekst og data ligger i lys DOM. Uten JS er kortet en vanlig lenke.
 * WebGL1-kvadet lastes bare når WebGL finnes og bevegelse er tillatt.
 * Ellers brukes SVG-en i samme kort, med faste snøflak og CSS-frost.
 * Én delt renderer. Kort utenfor skjermen og skjult fane tegnes ikke.
 * disconnectedCallback rydder opp.
 */

import { animationPaused, createFpsGate, effectBudget, observeFrame, pauseFpsSampling, resumeFpsSampling, sceneBufferSize } from "./fps-gate.js";
import { createQuadRenderer } from "./gl-quad.js";
import {
  FROST_RIM_PX,
  domSurface,
  formatDebugOverlay,
  metaItems,
  frostAmount,
  moonDiscMarkup,
  moonPlacement,
  moonUp,
  parseWeatherPayload,
  payloadFromFields,
  resolveWeather,
  skyDisc,
  snowActive,
} from "./weather-data.js";
import {
  aircraftDebugLines,
  aircraftDebugSummary,
  aircraftQuery,
  craftInnerMarkup,
  craftSignature,
  createAircraftPoller,
  mergeFixes,
  positionAt,
  projectKm,
  SVG_NS,
  trackRotation,
} from "./aircraft.js";
import {
  mountPlaceControls,
  readPlace,
  subscribePlace,
  weatherQuery,
} from "./weather-place.js";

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
  uniform float uHasSun;
  uniform float uAzimuth;
  uniform float uElevation;
  uniform float uWindX;
  uniform float uWindBoost;
  uniform float uGust;
  uniform float uMm;
  uniform float uHaze;
  uniform float uHasMoon;
  uniform float uMoonAz;
  uniform float uMoonEl;
  uniform float uMoonIllum;
  uniform float uMoonLimb;
  uniform float uMoonNorth;
  uniform float uSnow;
  uniform float uFrost;
  uniform float uFlakes;
  uniform float uRim;
  uniform vec4 uRadius;
  uniform float uDpr;
  uniform float uGlass;
  uniform float uShower;

  // GLSL ES 1.00: smoothstep er udefinert når edge0 >= edge1.
  // Fallende kant er 1.0 minus et kall med stigende kanter.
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

  float rainStreak(vec2 uv, float time, float amount, float windX, float windBoost, float gust, float scale, float yScale, float speed, float depth) {
    float wobble = gust * (0.5 + 0.5 * sin(time * 0.7 + depth));
    float fall = time * speed * (1.05 + amount * 0.8) * (1.0 + windBoost * 0.65 + wobble * 0.2);
    // gl_FragCoord.y er 0 i bunnen. Pluss tid flytter stripene mot lavere y, nedover i kortet.
    // windX 0 gir den gamle svake hellingen. Positiv windX lener mot høyre.
    float shear = (5.0 + windX * 14.0) * (scale / 26.0);
    vec2 g = vec2(uv.x * scale + uv.y * shear, uv.y * yScale + fall);
    g += vec2(depth * 3.1, depth * 1.7);
    vec2 id = floor(g);
    vec2 f = fract(g);
    vec2 seed = id + vec2(depth * 1.3, depth * 2.1);
    float h1 = hash(seed);
    float h2 = hash(seed + vec2(2.3, 7.1));
    float h3 = hash(seed + vec2(8.7, 1.9));
    float show = step(mix(0.74, 0.42, amount), h1);
    float len = mix(0.08, 0.38, h2);
    float room = max(0.04, 1.0 - len);
    vec2 p = f - vec2(0.5, 0.5) - vec2((h2 - 0.5) * 0.9, (h3 - 0.5) * room * 0.85);
    float wid = mix(0.01, 0.045, h3);
    vec2 q = vec2(p.x / wid, p.y / len);
    float streak = 1.0 - smoothstep(0.22, 1.0, length(q));
    float alpha = mix(0.28, 1.0, h3) * mix(0.45, 1.0, depth * 0.22);
    return streak * show * alpha;
  }

  float rain(vec2 uv, float time, float amount, float windX, float windBoost, float gust) {
    float far = rainStreak(uv, time, amount, windX, windBoost, gust, 13.0, 4.2, 0.72, 1.0);
    float mid = rainStreak(uv, time, amount, windX, windBoost, gust, 23.0, 7.4, 1.25, 2.0);
    float near = rainStreak(uv, time, amount, windX, windBoost, gust, 37.0, 11.5, 1.9, 3.0);
    return clamp(max(near, max(mid * 0.85, far * 0.55)), 0.0, 1.0);
  }

  vec2 rot2(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  // Seks armer og én gren per arm. Negativ verdi er inne i flaket.
  float crystalDist(vec2 p, float r, float w) {
    float plen = length(p);
    if (plen < 0.001) return -w;
    float seg = 1.0471976;
    float a = atan(p.y, p.x);
    a = mod(a + 0.5 * seg, seg) - 0.5 * seg;
    vec2 q = plen * vec2(cos(a), abs(sin(a)));
    float arm = length(q - vec2(clamp(q.x, 0.0, r), 0.0)) - w;
    vec2 b = q - vec2(0.42 * r, 0.0);
    vec2 dir = vec2(0.6428, 0.7660);
    float along = clamp(dot(b, dir), 0.0, 0.32 * r);
    float branch = length(b - dir * along) - w * 0.85;
    float core = plen - 0.26 * r;
    return min(min(arm, branch), core);
  }

  // Ett flak per rute. Mål med suffikset Css er CSS-piksler og ganges med uDpr.
  // Kanal x er kjernen, y er den tynne kanten. Begge 0..1.
  vec2 snowLayer(vec2 frag, float t, float seed, float cellCss, float rMin, float rMax,
                 float fallCss, float swayCss, float alphaK, float gain, float amt,
                 float lean, float gustK, float shapes) {
    vec2 result = vec2(0.0);
    float px = max(uDpr, 1.0);
    float cell = max(cellCss * px, 1.0);
    float fall = fallCss * px;
    float wx = lean * fall;
    float gustPx = gustK * (sin(t * 0.31 + seed) * 26.0 + sin(t * 0.83 + seed * 2.0) * 8.0);
    float breezePx = sin(t * 0.17 + seed * 3.0) * 6.0;
    float drift = (gustPx + breezePx) * px * (fallCss / 26.0);
    vec2 g = vec2(frag.x - wx * t - drift, frag.y + fall * t) / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 sd = id + vec2(seed * 7.13, seed * 3.71);
    float h1 = hash(sd);
    float h5 = hash(sd + vec2(13.3, 8.8));
    float vis = clamp((amt * gain - h5) / 0.14, 0.0, 1.0);
    if (vis > 0.0) {
      float h2 = fract(h1 * 91.7 + h5 * 13.1);
      float h3 = fract(h5 * 57.3 + h1 * 7.9);
      float h4 = fract(h1 * 23.3 + h5 * 71.1);
      float rPx = (rMin + (rMax - rMin) * h2 * h2) * px;
      float swayPx = swayCss * px * (0.45 + 0.55 * h3);
      float room = max(0.5 - (rPx * 1.15 + swayPx * 1.4 + 1.0) / cell, 0.02);
      float w = mix(0.698, 2.094, h4);
      float ph = h1 * 6.2831853;
      float sx = sin(t * w + ph) + 0.35 * sin(t * w * 2.3 + ph * 1.7);
      float sy = 0.18 * sin(t * w * 2.0 + ph * 0.6);
      vec2 c = vec2((h1 - 0.5) * 2.0 * room, (h3 - 0.5) * 2.0 * room);
      c += vec2(sx, sy) * (swayPx / cell);
      vec2 p = (f - c) * cell;
      float d = length(p);
      if (d <= rPx + 2.0) {
        float cov = clamp(rPx + 0.5 - d, 0.0, 1.0);
        float outer = clamp(rPx + 1.15 - d, 0.0, 1.0);
        float sm = shapes * smoothstep(3.0, 4.2, rPx);
        if (sm > 0.0) {
          float dir = h3 < 0.5 ? -1.0 : 1.0;
          float ang = ph + dir * mix(0.698, 2.094, h2) * t;
          float dd = crystalDist(rot2(p, ang), rPx, max(0.11 * rPx, 0.65));
          cov = mix(cov, clamp(0.55 - dd, 0.0, 1.0), sm);
          outer = mix(outer, clamp(1.25 - dd, 0.0, 1.0), sm);
        }
        float glint = 0.82 + 0.18 * sin(t * w * 1.7 + ph * 2.0);
        float tiny = clamp(rPx * 2.0, 0.0, 1.0);
        float a = vis * alphaK * mix(0.72, 1.0, h2) * glint * tiny * tiny;
        result = vec2(cov, outer) * a;
      }
    }
    return result;
  }

  // Fire dybdelag, fra fjernt til nært. Krystall bare i nærlaget, og bare når
  // flaket dekker nok piksler. Kantene er skarpe, uten uskarpe skiver.
  vec2 snowField(vec2 frag, float t, float amount, float windX, float windBoost, float shower) {
    float px = max(uDpr, 1.0);
    float narrow = 1.0 - step(480.0, uRes.x / px);
    float cellScale = 1.0 + narrow * 0.18;
    float pulse = 1.0;
    if (shower > 0.5) {
      float front = sin(t * 0.21 - frag.x / max(uRes.x, 1.0) * 3.2 + 0.9 * sin(t * 0.07));
      pulse = 0.58 + 0.42 * front;
    }
    float amt = clamp(amount * pulse, 0.0, 1.0);
    float lean = clamp(windX * 1.6, -1.6, 1.6);
    float gustK = clamp(uGust / 0.25, 0.0, 1.0);
    float speedK = (0.9 + 0.3 * amount) * (1.0 + windBoost * 0.2);
    vec2 acc = vec2(0.0);
    vec2 l = snowLayer(frag, t, 1.0, 18.0 * cellScale, 0.6, 1.1, 8.0 * speedK, 2.5, 0.60, 1.00, amt, lean, gustK, 0.0);
    acc = 1.0 - (1.0 - acc) * (1.0 - l);
    l = snowLayer(frag, t, 2.0, 28.0 * cellScale, 0.9, 1.7, 15.0 * speedK, 4.0, 0.75, 0.95, amt, lean, gustK, 0.0);
    acc = 1.0 - (1.0 - acc) * (1.0 - l);
    l = snowLayer(frag, t, 3.0, 40.0 * cellScale, 1.4, 2.8, 26.0 * speedK, 6.0, 0.90, 0.85, amt, lean, gustK, 0.0);
    acc = 1.0 - (1.0 - acc) * (1.0 - l);
    l = snowLayer(frag, t, 4.0, 68.0 * cellScale, 2.6, 4.6, 42.0 * speedK, 9.0, 1.00, 0.70, amt, lean, gustK, 1.0);
    acc = 1.0 - (1.0 - acc) * (1.0 - l);
    float text = mix(0.4, 1.0, smoothstep(150.0 * px, 280.0 * px, frag.x));
    return acc * text;
  }

  // Positiv inne i avrundet rektangel, 0 på kanten, negativ utenfor.
  // uRadius er CSS-radius ganger bufferens pikselforhold, y opp:
  // x øvre høyre, y nedre høyre, z øvre venstre, w nedre venstre.
  float sdRoundRect(vec2 px, vec2 res, vec4 radius) {
    vec2 halfSize = max(res, vec2(1.0)) * 0.5;
    vec2 p = px - halfSize;
    float limit = min(halfSize.x, halfSize.y);
    vec4 r = clamp(radius, vec4(0.0), vec4(limit));
    r.xy = (p.x > 0.0) ? r.xy : r.zw;
    r.x = (p.y > 0.0) ? r.x : r.y;
    vec2 q = abs(p) - halfSize + r.x;
    return -(min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r.x);
  }

  // Myk rimkant langs kurven, 12 px. Lavfrekvent bue, ikke kornete støy.
  float frostRim(vec2 uv, float strength, float rimPx, float edgeDist) {
    float d = max(edgeDist, 0.0);
    float width = max(rimPx, 1.0);
    float t = clamp(d / width, 0.0, 1.0);
    float feather = t * t * (3.0 - 2.0 * t);
    float band = 1.0 - feather;
    float along = gl_FragCoord.x * 0.028 + gl_FragCoord.y * 0.024 + uv.x * 0.6;
    float lobe = 0.86 + 0.14 * sin(along) * sin(gl_FragCoord.x * 0.02 + 1.7);
    float corner = exp(-(d * d) / (width * width));
    float rim = band * lobe * (0.75 + 0.25 * corner);
    return clamp(rim, 0.0, 1.0) * strength;
  }

  // Innover-normal fra gradienten til sdRoundRect. Lengden normaliseres bort.
  vec2 sdfNormal(vec2 px) {
    float e = max(uDpr, 1.0);
    float dx = sdRoundRect(px + vec2(e, 0.0), uRes, uRadius) - sdRoundRect(px - vec2(e, 0.0), uRes, uRadius);
    float dy = sdRoundRect(px + vec2(0.0, e), uRes, uRadius) - sdRoundRect(px - vec2(0.0, e), uRes, uRadius);
    vec2 g = vec2(dx, dy);
    float len = length(g);
    if (!(len >= 0.0001)) return vec2(0.0, 1.0);
    return g / len;
  }

  // Lyslinje innenfor alfa-rampen. Bredden er minst 1,75 enhetspiksler,
  // så den ikke forsvinner når ytterste piksel klippes eller DPR er 2.
  float glassRim(float dist, float px) {
    float width = max(1.15 * px, 1.75);
    float center = max(1.55 * px, 2.0);
    float inner = 1.0 - smoothstep(center, center + width, dist);
    float outer = smoothstep(center - width, center, dist);
    return clamp(inner * outer, 0.0, 1.0);
  }

  // Svak mørk linje like innenfor lyslinjen. Smalt, ikke en ramme.
  float glassLip(float dist, float px) {
    float start = max(2.8 * px, 3.6);
    float up = smoothstep(start, start + 0.65 * px, dist);
    float down = 1.0 - smoothstep(start + 0.85 * px, start + 2.0 * px, dist);
    return clamp(up * down, 0.0, 1.0);
  }

  float moonRing(vec2 p, vec2 c, float r) {
    return 1.0 - smoothstep(0.0, 0.028, abs(length(p - c) - r));
  }

  float moonSurface(vec2 t) {
    vec2 a = (t - vec2(-0.12, 0.18)) / vec2(0.36, 0.24);
    vec2 b = (t - vec2(0.22, -0.14)) / vec2(0.22, 0.15);
    vec2 c = (t - vec2(-0.26, -0.18)) / vec2(0.16, 0.12);
    float maria = 1.0 - smoothstep(0.42, 1.05, length(a));
    maria += 0.72 * (1.0 - smoothstep(0.4, 1.05, length(b)));
    maria += 0.55 * (1.0 - smoothstep(0.38, 1.05, length(c)));
    return clamp(maria * (0.7 + 0.3 * noise(t * 5.2 + vec2(2.1, 0.6))), 0.0, 1.0);
  }

  // NaN og Inf blir 0. På D3D kan de ellers bli hvite i UNORM.
  float finite01(float x) {
    if (!(x <= 1e10 && x >= -1e10)) return 0.0;
    return clamp(x, 0.0, 1.0);
  }

  void main() {
    vec2 frag = gl_FragCoord.xy;
    float edgeDist = sdRoundRect(frag, uRes, uRadius);
    float px = max(uDpr, 1.0);
    // Fasen er 14 CSS-px. Konveks kurve: størst forskyvning ytterst, 0 der fasen slutter.
    // Scenen samples bare her, én gang. uGlass 0 er høy kontrast eller mindre gjennomsiktighet.
    vec2 nIn = sdfNormal(frag);
    float bevelPx = 16.0 * px;
    float bevelT = clamp(max(edgeDist, 0.0) / bevelPx, 0.0, 1.0);
    float bevelS = 1.0 - bevelT;
    float bevelProfile = bevelS * bevelS * (3.0 - 2.0 * bevelS);
    float glassOn = step(0.5, uGlass);
    float bevelShift = bevelProfile * glassOn * 18.0 * px;
    vec2 samplePx = frag + nIn * bevelShift;
    vec2 uv = samplePx / max(uRes, vec2(1.0));
    vec2 uv0 = frag / max(uRes, vec2(1.0));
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
    float windX = clamp(uWindX, -1.0, 1.0);
    float windBoost = clamp(uWindBoost, 0.0, 1.0);
    float drift = time * 0.02 + time * windX * 0.025;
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
    float sunGate = 1.0;
    float horizon = 0.0;
    float polar = 0.0;
    float lowSun = 0.0;
    if (uHasSun > 0.5) {
      float az = uAzimuth * 0.01745329252;
      float x01 = clamp(0.62 + sin(az) * 0.22, 0.55, 0.92);
      float yLift = clamp(uElevation, 0.0, 70.0) / 70.0;
      sunPos = vec2(aspect * x01, 0.10 + yLift * 0.76);
      sunGate = step(0.001, uElevation);
      horizon = 1.0 - smoothstep(0.0, 14.0, abs(uElevation));
      polar = nightW * (1.0 - step(0.0, uElevation));
      lowSun = dayW * sunGate * (1.0 - smoothstep(5.0, 16.0, uElevation));
      col = mix(col, twiCol, horizon * 0.82);
      vec3 coldLow = mix(vec3(0.012, 0.028, 0.07), vec3(0.045, 0.07, 0.13), g);
      col = mix(col, coldLow, polar * (1.0 - horizon) * 0.9);
      vec3 warmLow = mix(vec3(0.99, 0.55, 0.32), dayCol, g);
      col = mix(col, warmLow, lowSun * 0.55);
      float glow = exp(-length(p - sunPos) * 2.6);
      vec3 glowCol = mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.42, 0.28), lowSun);
      glowCol = mix(glowCol, vec3(0.72, 0.38, 0.42), horizon * (1.0 - sunGate));
      col += glowCol * glow * mix(0.34, 0.06, polar);
    }

    float sd = length(p - sunPos);
    float sunVis = (1.0 - nightW) * (1.0 - smoothstep(0.42, 0.92, cover));
    sunVis *= uFog > 0.5 ? 0.35 : 1.0;
    if (uHasSun > 0.5) sunVis *= sunGate;
    vec3 sunCore = mix(vec3(1.0, 0.86, 0.48), vec3(1.0, 0.55, 0.28), lowSun);
    vec3 sunHalo = mix(vec3(1.0, 0.78, 0.42), vec3(1.0, 0.48, 0.24), lowSun);
    col += sunCore * (1.0 - smoothstep(0.07, 0.11, sd)) * sunVis;
    col += sunHalo * exp(-sd * 4.2) * 0.55 * sunVis;

    // Uten moon: samme sigd som før. Med moon: fase, limb/north og asimut som sola.
    float nightBody = nightW * (1.0 - smoothstep(0.5, 1.0, cover) * 0.75);
    nightBody *= uFog > 0.5 ? 0.4 : 1.0;
    if (uHasMoon < 0.5) {
      vec2 moonPos = vec2(aspect * 0.80, 0.74);
      vec2 m = p - moonPos;
      float body = 1.0 - smoothstep(0.075, 0.095, length(m));
      float bite = 1.0 - smoothstep(0.055, 0.08, length(m - vec2(0.045, 0.018)));
      float crescent = clamp(body - bite, 0.0, 1.0);
      col += vec3(0.93, 0.94, 1.0) * crescent * nightBody;
      col += vec3(0.72, 0.76, 1.0) * exp(-length(m) * 9.0) * 0.4 * nightBody;
    } else if (uMoonEl >= 0.0) {
      float azm = uMoonAz * 0.01745329252;
      float x01 = clamp(0.62 + sin(azm) * 0.22, 0.55, 0.92);
      float yLift = clamp(uMoonEl, 0.0, 70.0) / 70.0;
      vec2 moonPos = vec2(aspect * x01, 0.10 + yLift * 0.76);
      vec2 m = p - moonPos;
      float rad = 0.086;
      float d = length(m);
      float disc = 1.0 - smoothstep(rad - 0.003, rad + 0.008, d);
      // Prøvepunkt, y opp. Samme skjermvinkel som SVG rotate(-(limb + 90)).
      float rot = (-uMoonLimb - 90.0) * 0.01745329252;
      float cs = cos(rot);
      float sn = sin(rot);
      vec2 q = vec2(m.x * cs - m.y * sn, m.x * sn + m.y * cs) / rad;
      float ill = clamp(uMoonIllum, 0.0, 1.0);
      float k = 1.0 - 2.0 * ill;
      float edge = sqrt(max(0.0, 1.0 - q.y * q.y));
      float soft = 0.04 + 0.035 * clamp(4.0 * ill * (1.0 - ill), 0.0, 1.0);
      float lit = smoothstep(-soft, soft, q.x - k * edge);
      if (ill > 0.985) lit = 1.0;
      else if (ill < 0.015) lit = 0.0;
      float nr = uMoonNorth * 0.01745329252;
      float cn = cos(nr);
      float sn2 = sin(nr);
      vec2 tex = vec2(m.x * cn + m.y * sn2, -m.x * sn2 + m.y * cn) / rad;
      float maria = moonSurface(tex);
      float rings = moonRing(tex, vec2(0.32, 0.28), 0.12);
      rings += moonRing(tex, vec2(-0.22, 0.16), 0.09);
      rings += moonRing(tex, vec2(0.04, -0.34), 0.08);
      rings += moonRing(tex, vec2(-0.30, -0.12), 0.07);
      vec3 litCol = mix(vec3(0.93, 0.94, 0.98), vec3(0.52, 0.58, 0.74), maria * 0.7);
      litCol += vec3(0.16) * clamp(rings, 0.0, 1.0);
      vec3 earthCol = mix(vec3(0.16, 0.20, 0.32), vec3(0.08, 0.10, 0.16), maria * 0.5);
      earthCol += vec3(0.07) * clamp(rings, 0.0, 1.0);
      float earth = clamp((0.34 - ill) / 0.34, 0.0, 1.0);
      float shown = max(lit, earth * 0.62);
      float att = 1.0 - smoothstep(0.5, 1.0, cover) * 0.75;
      if (uFog > 0.5) att *= 0.4;
      col = mix(col, mix(earthCol, litCol, lit), disc * att * shown);
      float halo = exp(-max(d - rad, 0.0) * 12.0) * att * (0.06 + 0.2 * ill);
      col += vec3(0.72, 0.76, 1.0) * halo * (1.0 - disc);
    }

    // CSS-piksler, ikke uv. Et mindre kort (14 px rot) skal ha like store stjerner.
    // Radiusen er 1,25 CSS-px, og minst 1,75 enhetspiksler, så senteret treffer en piksel.
    vec2 starCss = frag / px;
    float cellCss = 14.0;
    vec2 sg = starCss / cellCss;
    vec2 sid = floor(sg);
    vec2 sf = (fract(sg) - 0.5) * cellCss;
    float sh = hash(sid);
    float tw = motion > 0.5 ? 0.72 + 0.28 * sin(uTime * (1.2 + sh * 3.0) + sh * 30.0) : 1.0;
    float radiusCss = max(1.25, 1.75 / px);
    float distCss = length(sf);
    float star = (1.0 - smoothstep(radiusCss * 0.45, radiusCss, distCss)) * step(0.84, sh) * tw;
    star *= nightBody * (1.0 - clouds);
    col += vec3(0.98, 0.99, 1.0) * star;

    float rainW = 0.0;
    float snowW = 0.0;
    if (uPrecip > 0.5 && uPrecip < 1.5) rainW = 1.0;
    else if (uPrecip > 1.5 && uPrecip < 2.5) snowW = 1.0;
    else if (uPrecip > 2.5) {
      rainW = 0.65;
      snowW = 0.7;
    }
    if (uSnow > 0.5) snowW = max(snowW, 0.75);
    float amount = clamp(max(uLevel, 0.35), 0.0, 1.0);
    if (uMm >= 0.0 && (rainW > 0.0 || snowW > 0.0)) {
      float fromMm = clamp(uMm / 6.0, 0.12, 1.0);
      float mixed = mix(amount, fromMm, 0.55);
      amount = clamp(mixed, amount - 0.28, amount + 0.28);
      amount = clamp(amount, 0.12, 1.0);
    }
    if (rainW > 0.0) {
      float r = rain(uv, time, amount, windX, windBoost, clamp(uGust, 0.0, 0.25)) * rainW;
      vec3 dropCol = mix(vec3(0.16, 0.24, 0.52), vec3(0.74, 0.82, 1.0), nightW);
      col = mix(col, dropCol, clamp(r * 0.88, 0.0, 1.0));
    }
    if (snowW > 0.0) {
      // Fasen forskyver scenen opptil 18 CSS-px. Det er større enn flakene og
      // trekker de små ut til streker langs kanten, så snøen samples på pikselen selv.
      vec2 s2 = snowField(frag, time, amount, windX, windBoost, uShower) * snowW;
      vec3 rimCol = mix(vec3(0.75, 0.82, 0.94), vec3(0.28, 0.38, 0.60), dayW);
      vec3 flakeCol = mix(vec3(0.97, 0.98, 1.0), vec3(0.56, 0.67, 0.86), dayW);
      col = mix(col, rimCol, clamp(s2.y * (0.16 + 0.80 * dayW), 0.0, 0.90));
      col = mix(col, flakeCol, clamp(s2.x * (1.0 - 0.18 * dayW), 0.0, 0.96));
    }

    if (uFrost > 0.001) {
      float fr = frostRim(uv0, uFrost, max(uRim, 1.0), edgeDist);
      fr *= smoothstep(7.0 * px, 11.0 * px, edgeDist);
      vec3 ice = mix(vec3(0.80, 0.88, 0.97), vec3(0.92, 0.95, 1.0), nightW);
      col = mix(col, ice, clamp(fr * 0.5, 0.0, 0.38));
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

    if (uHaze > 0.01 && uFog < 0.5) {
      float veil = clamp(uHaze, 0.0, 1.0) * (0.35 + 0.65 * (1.0 - uv.y)) * 0.22;
      vec3 hazeCol = mix(vec3(0.86, 0.88, 0.93), vec3(0.45, 0.48, 0.58), nightW);
      col = mix(col, hazeCol, veil);
    }

    if (uThunder > 0.5) {
      vec2 b = p - vec2(aspect * 0.58, 0.58);
      float zig = abs(b.x - 0.07 * sin(b.y * 26.0));
      float bolt = 1.0 - smoothstep(0.0, 0.03, zig);
      bolt *= smoothstep(-0.32, -0.05, b.y) * (1.0 - smoothstep(0.05, 0.42, b.y));
      float flash = 0.72;
      if (motion > 0.5) {
        float cyc = fract(uTime * 0.22);
        float burst = smoothstep(0.0, 0.02, cyc) * (1.0 - smoothstep(0.035, 0.08, cyc));
        burst += 0.65 * smoothstep(0.11, 0.13, cyc) * (1.0 - smoothstep(0.145, 0.19, cyc));
        flash = 0.55 + burst;
      }
      col += vec3(0.98, 0.95, 0.72) * bolt * flash;
    }

    // Tykkelse og kantlys ligger på den ekte kanten, etter frost, så linjen blir værende.
    vec2 nOut = -nIn;
    vec2 lightDir = normalize(vec2(-0.62, 0.78));
    float facing = dot(nOut, lightDir);
    float lit = clamp(facing, 0.0, 1.0);
    float shade = clamp(-facing, 0.0, 1.0);
    float gain = mix(0.16, 1.0, lit);
    float lip = glassLip(edgeDist, px);
    float groove = lip * (0.05 + 0.10 * shade);
    col = mix(col, col * vec3(0.55, 0.58, 0.66), groove);
    // Hvit, skarp linje. Svak fargesplitt under 1 px, uten å bli en farget ramme.
    float spec = glassRim(edgeDist, px);
    float specR = glassRim(edgeDist - 0.4 * px, px);
    float specB = glassRim(edgeDist + 0.4 * px, px);
    col = mix(col, vec3(1.0), spec * gain * 0.9);
    col.r = clamp(col.r + (specR - spec) * gain * 0.08, 0.0, 1.0);
    col.b = clamp(col.b + (specB - spec) * gain * 0.06, 0.0, 1.0);

    float shape = smoothstep(-0.5, 0.5, edgeDist);
    vec3 outCol = vec3(finite01(col.r), finite01(col.g), finite01(col.b));
    shape = finite01(shape);
    // Premultiplikert, samme avtale som premultipliedAlpha: true.
    // Rett alfa med rgb > a blir en hvit kant på ANGLE/D3D11.
    gl_FragColor = vec4(outCol * shape, shape);
  }
`;

const SCENE_SVG = `<svg class="wim-svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden="true">
  <g class="stars night-only">
    <circle class="star" cx="22" cy="24" r="2.4"></circle>
    <circle class="star" cx="46" cy="42" r="1.8"></circle>
    <circle class="star" cx="68" cy="18" r="2.2"></circle>
    <circle class="star" cx="96" cy="36" r="1.8"></circle>
    <circle class="star" cx="124" cy="16" r="2.2"></circle>
    <circle class="star" cx="150" cy="44" r="1.8"></circle>
    <circle class="star" cx="178" cy="20" r="2.4"></circle>
    <circle class="star" cx="206" cy="38" r="1.8"></circle>
    <circle class="star" cx="232" cy="14" r="2.0"></circle>
    <circle class="star" cx="280" cy="30" r="1.8"></circle>
    <circle class="star" cx="36" cy="64" r="1.8"></circle>
    <circle class="star" cx="164" cy="58" r="1.8"></circle>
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
    <circle class="moon-glow" cx="250" cy="52" r="22"></circle>
    <path class="moon-disc" fill-rule="evenodd" d="M232 52 a18 18 0 1 0 36 0 a18 18 0 1 0 -36 0 M245.5 48.2 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0"></path>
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
      <circle class="flake" cx="196" cy="78" r="0.8" style="animation-duration:13.6s;animation-delay:-2.2s;--wim-drift:-4px"></circle>
      <circle class="flake" cx="238" cy="46" r="0.8" style="animation-duration:12.4s;animation-delay:-6.1s;--wim-drift:5px"></circle>
      <circle class="flake" cx="274" cy="96" r="0.8" style="animation-duration:14s;animation-delay:-1.4s;--wim-drift:3px"></circle>
      <circle class="flake" cx="214" cy="128" r="0.8" style="animation-duration:11.8s;animation-delay:-8.6s;--wim-drift:-6px"></circle>
      <circle class="flake" cx="302" cy="64" r="0.8" style="animation-duration:13.1s;animation-delay:-4.4s;--wim-drift:7px"></circle>
      <circle class="flake" cx="168" cy="108" r="0.8" style="animation-duration:12.8s;animation-delay:-9.2s;--wim-drift:-3px"></circle>
    </g>
    <g class="flakes-mod">
      <circle class="flake" cx="226" cy="88" r="1.3" style="animation-duration:9.4s;animation-delay:-3.3s;--wim-drift:6px"></circle>
      <circle class="flake" cx="286" cy="122" r="1.3" style="animation-duration:8.6s;animation-delay:-5.7s;--wim-drift:-5px"></circle>
      <circle class="flake" cx="188" cy="58" r="1.3" style="animation-duration:10.2s;animation-delay:-1.1s;--wim-drift:4px"></circle>
      <g transform="translate(258 70) scale(0.62)">
        <path class="flake crystal" d="M0,-3.1 L0.42,-1.05 L1.7,-1.95 L0.78,-0.38 L2.85,-0.85 L0.95,0.22 L2.05,2.05 L0.48,0.78 L0,3.1 L-0.48,0.78 L-2.05,2.05 L-0.95,0.22 L-2.85,-0.85 L-0.78,-0.38 L-1.7,-1.95 L-0.42,-1.05 Z" style="animation-duration:7.6s;animation-delay:-2.8s;--wim-drift:8px"></path>
      </g>
    </g>
    <g class="flakes-heavy">
      <circle class="flake" cx="242" cy="140" r="2.2" style="animation-duration:6.4s;animation-delay:-4.1s;--wim-drift:-8px"></circle>
      <circle class="flake" cx="176" cy="152" r="2.2" style="animation-duration:6.8s;animation-delay:-1.6s;--wim-drift:5px"></circle>
      <g transform="translate(304 108) scale(0.78)">
        <path class="flake crystal" d="M0,-3.1 L0.42,-1.05 L1.7,-1.95 L0.78,-0.38 L2.85,-0.85 L0.95,0.22 L2.05,2.05 L0.48,0.78 L0,3.1 L-0.48,0.78 L-2.05,2.05 L-0.95,0.22 L-2.85,-0.85 L-0.78,-0.38 L-1.7,-1.95 L-0.42,-1.05 Z" style="animation-duration:6.2s;animation-delay:-3.6s;--wim-drift:9px"></path>
      </g>
      <g transform="translate(214 112) scale(0.7)">
        <path class="flake crystal" d="M0,-3.1 L0.42,-1.05 L1.7,-1.95 L0.78,-0.38 L2.85,-0.85 L0.95,0.22 L2.05,2.05 L0.48,0.78 L0,3.1 L-0.48,0.78 L-2.05,2.05 L-0.95,0.22 L-2.85,-0.85 L-0.78,-0.38 L-1.7,-1.95 L-0.42,-1.05 Z" style="animation-duration:7.1s;animation-delay:-5.2s;--wim-drift:-7px"></path>
      </g>
    </g>
  </g>
</svg>`;

const MOON_FALLBACK = `<circle class="moon-glow" cx="250" cy="52" r="22"></circle><path class="moon-disc" fill-rule="evenodd" d="M232 52 a18 18 0 1 0 36 0 a18 18 0 1 0 -36 0 M245.5 48.2 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0"></path>`;

function moonMetrics(link, moon) {
  const place = moonPlacement(moon.azimuth, moon.elevation);
  const rect = link.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) {
    return { r: 16, cx: place.x01 * 320, cy: (1 - place.yFromBottom) * 200 };
  }
  const scale = Math.max(rect.width / 320, rect.height / 200);
  const visW = rect.width / scale;
  const visH = rect.height / scale;
  return {
    r: Math.max(7, 0.086 * visH),
    cx: (320 - visW) / 2 + place.x01 * visW,
    cy: (200 - visH) / 2 + (1 - place.yFromBottom) * visH,
  };
}

function restoreMoon(group, link) {
  delete link.dataset.moon;
  delete link.dataset.moonPhase;
  if (group.getAttribute("data-live") !== "1") return;
  group.removeAttribute("data-live");
  group.removeAttribute("data-key");
  group.removeAttribute("transform");
  group.setAttribute("class", "moon night-only");
  group.innerHTML = MOON_FALLBACK;
}

function syncMoon(rec) {
  const { link } = rec;
  const group = link?.querySelector(".wim-svg .moon");
  if (!group) return;
  const moon = rec.model?.moon;
  if (!moon) {
    restoreMoon(group, link);
    return;
  }
  group.setAttribute("data-live", "1");
  group.setAttribute("class", "moon");
  if (!moonUp(moon)) {
    link.dataset.moon = "down";
    delete link.dataset.moonPhase;
    group.removeAttribute("transform");
    group.removeAttribute("data-key");
    group.innerHTML = "";
    return;
  }
  const metrics = moonMetrics(link, moon);
  const key = [moon.phase_key, moon.illumination, moon.limb, moon.north, metrics.r.toFixed(1)].join(":");
  link.dataset.moon = "up";
  link.dataset.moonPhase = moon.phase_key;
  group.setAttribute("transform", `translate(${metrics.cx.toFixed(2)} ${metrics.cy.toFixed(2)})`);
  if (group.getAttribute("data-key") !== key) {
    group.setAttribute("data-key", key);
    group.innerHTML = moonDiscMarkup(metrics.r, moon);
  }
}

function watchMoon(rec) {
  if (rec.moonRo || !rec.link) return;
  rec.moonRo = new ResizeObserver(() => {
    if (rec.model?.moon) syncMoon(rec);
  });
  rec.moonRo.observe(rec.link);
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
  gpuZero: 0,
  gpuDisjoint: 0,
  buffer: [0, 0],
  fps: null,
  downgraded: false,
  sun: false,
  precision: "",
  glRenderer: "",
  aircraftCount: 0,
  aircraftStatus: "ok",
};
globalThis.__wimWeatherDebug = debug;

const records = new Map();
const fpsGate = createFpsGate();
let debugCards = 0;
let pageDebug = null;
const motionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
const contrastMedia = window.matchMedia("(prefers-contrast: more)");
const transparencyMedia = window.matchMedia("(prefers-reduced-transparency: reduce)");

function refractionAllowed() {
  return !contrastMedia.matches && !transparencyMedia.matches;
}

let renderer = null;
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

let frozenSeconds;
function frozenTime(now) {
  if (frozenSeconds === undefined) {
    frozenSeconds = null;
    try {
      const value = new URLSearchParams(location.search).get("freeze");
      const seconds = Number(value);
      if (value != null && value !== "" && Number.isFinite(seconds)) frozenSeconds = seconds;
    } catch {
      /* ingen location */
    }
  }
  return frozenSeconds == null ? now * 0.001 : frozenSeconds;
}

function motionAllowed() {
  return !motionMedia.matches;
}

function saveDataOn() {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  return Boolean(conn?.saveData);
}

function markStatic(rec) {
  rec.el.dataset.static = "1";
}

function lockSvg(reason) {
  if (fpsGate.locked && debug.downgraded) return;
  fpsGate.locked = true;
  debug.downgraded = reason || "low-fps";
  webglOk = false;
  for (const rec of records.values()) {
    if (rec.mode === "off") continue;
    markStatic(rec);
    if (rec.mode !== "svg") setMode(rec, "svg");
  }
}

function pushSample(list, value) {
  list.push(value);
  if (list.length > 480) list.shift();
}

function markOnce(name) {
  if (performance.getEntriesByName(name).length > 0) return;
  performance.mark(name);
}

function rendererLabel(gl) {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const value = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    return String(value || "").replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

function detectWebGL() {
  if (webglOk != null) return webglOk;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    webglOk = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglOk = false;
  }
  return webglOk;
}

function syncCounts() {
  let webglCards = 0;
  let visible = 0;
  for (const rec of records.values()) {
    if (rec.mode === "webgl") webglCards += 1;
    if (rec.mode === "webgl" && rec.visible) visible += 1;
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
  if (raf || animationPaused(document.hidden, true)) return;
  for (const rec of records.values()) {
    if (rec.mode === "webgl" && (rec.visible || rec.dirty)) {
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

function pxLength(value) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Brukt CSS-radius. Rekkefølgen er øvre venstre, øvre høyre, nedre høyre, nedre venstre. */
function cornerRadii(el) {
  const style = getComputedStyle(el);
  return {
    tl: pxLength(style.borderTopLeftRadius),
    tr: pxLength(style.borderTopRightRadius),
    br: pxLength(style.borderBottomRightRadius),
    bl: pxLength(style.borderBottomLeftRadius),
  };
}

function applyCardClip(link) {
  const radii = cornerRadii(link);
  const value = `${radii.tl}px ${radii.tr}px ${radii.br}px ${radii.bl}px`;
  link.style.setProperty("--wim-card-radius", value);
  const scene = link.querySelector(":scope > .wim-scene");
  if (scene) {
    scene.style.overflow = "hidden";
    scene.style.borderRadius = value;
    scene.style.clipPath = `inset(0 round ${value})`;
    const canvas = scene.querySelector("canvas");
    if (canvas) {
      canvas.style.borderRadius = value;
      canvas.style.clipPath = `inset(0 round ${value})`;
    }
  }
  return radii;
}

function paint(rec, now) {
  if (!renderer || rec.mode !== "webgl" || !rec.canvas || !rec.model) return false;
  const rect = rec.link.getBoundingClientRect();
  const budget = effectBudget(rect.width, window.devicePixelRatio || 1);
  const buf = sceneBufferSize(rect.width, rect.height, budget.dpr);
  const w = buf.w;
  const h = buf.h;
  const dpr = buf.scale;
  debug.dpr = dpr;
  debug.flakes = budget.flakes;
  if (w < 8 || h < 8) return false;
  if (bufferW !== w || bufferH !== h) {
    bufferW = w;
    bufferH = h;
    renderer.resize(w, h);
    debug.buffer = [w, h];
  }
  const view = rec.model.scene;
  const sun = rec.model.sun;
  const radii = applyCardClip(rec.link);
  // Bufferen er kvantisert til 4 px. dpr er faktiske bufferpiksler per CSS-piksel.
  const scale = dpr;
  debug.sun = Boolean(sun);
  let query = null;
  if (gpuExt && gpuGl) {
    query = gpuGl.createQuery();
    gpuGl.beginQuery(gpuExt.TIME_ELAPSED_EXT, query);
  }
  renderer.draw({
    uTime: frozenTime(now),
    uRes: [w, h],
    uPeriod: periodUniform(view.period),
    uCloud: cloudUniform(view.cloudiness),
    uPrecip: precipUniform(view.precip),
    uLevel: levelUniform(view.precipLevel),
    uTemp: rec.model.temp,
    uFog: view.fog ? 1 : 0,
    uThunder: view.thunder ? 1 : 0,
    uMotion: motionAllowed() ? 1 : 0,
    uHasSun: sun ? 1 : 0,
    uAzimuth: sun ? sun.azimuth : 0,
    uElevation: sun ? sun.elevation : 0,
    uWindX: rec.model.wind ? rec.model.wind.x : 0,
    uWindBoost: rec.model.wind ? rec.model.wind.boost : 0,
    uGust: rec.model.wind ? rec.model.wind.gust : 0,
    uMm: rec.model.precipitation ? rec.model.precipitation.mmh : -1,
    uHaze: rec.model.haze || 0,
    uHasMoon: rec.model.moon ? 1 : 0,
    uMoonAz: rec.model.moon ? rec.model.moon.azimuth : 0,
    uMoonEl: rec.model.moon ? rec.model.moon.elevation : -90,
    uMoonIllum: rec.model.moon ? rec.model.moon.illumination : 0,
    uMoonLimb: rec.model.moon ? rec.model.moon.limb : -90,
    uMoonNorth: rec.model.moon ? rec.model.moon.north : 0,
    uSnow: snowActive(view, rec.model.temp, rec.model.precipitation) ? 1 : 0,
    uFrost: frostAmount(rec.model.temp),
    uFlakes: budget.flakes,
    uRim: FROST_RIM_PX * dpr,
    uRadius: [radii.tr * scale, radii.br * scale, radii.tl * scale, radii.bl * scale],
    uDpr: dpr,
    uGlass: refractionAllowed() ? 1 : 0,
    uShower: view.shower ? 1 : 0,
  });
  if (query) {
    gpuGl.endQuery(gpuExt.TIME_ELAPSED_EXT);
    gpuPending.push(query);
  }
  debug.drawCalls = 1;
  if (rec.canvas.width !== w || rec.canvas.height !== h) {
    rec.canvas.width = w;
    rec.canvas.height = h;
  }
  rec.ctx.globalCompositeOperation = "copy";
  rec.ctx.drawImage(renderer.canvas, 0, 0, w, h);
  rec.ctx.globalCompositeOperation = "source-over";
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
  const hidden = document.hidden;
  const dt = lastNow ? now - lastNow : 0;
  lastNow = now;
  const t0 = performance.now();
  let painted = 0;
  let visible = 0;
  let drewVisible = false;
  for (const rec of records.values()) {
    if (rec.mode !== "webgl") continue;
    if (rec.visible) visible += 1;
    if (rec.visible || rec.dirty) {
      if (paint(rec, now)) {
        painted += 1;
        rec.dirty = false;
        if (rec.visible) drewVisible = true;
      }
    }
  }
  const pagePaused = hidden || visible === 0;
  if (pagePaused) pauseFpsSampling(fpsGate);
  else if (fpsGate.paused) resumeFpsSampling(fpsGate);
  else if (drewVisible && observeFrame(fpsGate, now, dt)) {
    debug.fps = fpsGate.fps;
    lockSvg("low-fps");
  } else if (fpsGate.fps != null) {
    debug.fps = fpsGate.fps;
  }
  const js = performance.now() - t0;
  if (painted > 0 && dt > 0 && dt < 250) {
    pushSample(debug.frameTimes, dt);
    pushSample(debug.jsTimes, js);
  }
  pollGpu();
  syncCounts();
  if (debugCards > 0) paintDebug();
  if (!animationPaused(hidden, visible > 0)) raf = requestAnimationFrame(loop);
  else lastNow = 0;
}

function onVisibility() {
  if (document.hidden) {
    stopLoop();
    stopAircraftLoop();
    pauseFpsSampling(fpsGate);
    lastNow = 0;
    return;
  }
  if (io) {
    for (const rec of records.values()) {
      if (rec.mode !== "webgl") continue;
      io.unobserve(rec.el);
      io.observe(rec.el);
      rec.dirty = true;
    }
  }
  kick();
  kickAircraft();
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
  if (gpuGl) {
    for (const query of gpuPending) gpuGl.deleteQuery(query);
  }
  gpuPending.length = 0;
  gpuExt = null;
  gpuGl = null;
  renderer?.dispose();
  renderer = null;
  debug.loseContext = null;
  bufferW = 0;
  bufferH = 0;
  debug.rendererAlive = false;
  debug.buffer = [0, 0];
  if (records.size === 0) unbindVisibility();
  syncCounts();
}

function ensureRenderer() {
  if (renderer) return true;
  try {
    renderer = createQuadRenderer(FRAGMENT, () => lockSvg("context-lost"));
  } catch {
    renderer = null;
  }
  if (!renderer) {
    webglOk = false;
    return false;
  }
  gpuGl = renderer.gl;
  gpuExt = gpuGl.getExtension("EXT_disjoint_timer_query");
  if (typeof gpuGl.createQuery !== "function") gpuExt = null;
  debug.gpuTimer = Boolean(gpuExt);
  debug.precision = renderer.precision;
  debug.glRenderer = rendererLabel(renderer.gl);
  debug.loseContext = () => renderer?.gl.getExtension("WEBGL_lose_context")?.loseContext();
  debug.rendererAlive = true;
  bindVisibility();
  return true;
}

function ensureIo() {
  if (io) return io;
  io = new IntersectionObserver((entries) => {
    if (document.hidden) return;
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

function setMode(rec, mode) {
  rec.mode = mode;
  rec.el.dataset.scene = mode;
  if (mode !== "webgl") {
    rec.link.classList.remove("is-webgl");
    rec.canvas?.remove();
    rec.canvas = null;
    rec.ctx = null;
    io?.unobserve(rec.el);
    rec.ro?.disconnect();
    rec.ro = null;
    rec.visible = false;
    if (![...records.values()].some((item) => item.mode === "webgl" || item.mode === "pending")) {
      disposeRenderer();
    }
  }
  syncCounts();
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

function pageDebugOn() {
  if (pageDebug != null) return pageDebug;
  pageDebug = false;
  try {
    pageDebug = new URLSearchParams(location.search).get("debug") === "1";
  } catch {
    pageDebug = false;
  }
  return pageDebug;
}

function syncDebug(rec) {
  const on = pageDebugOn() || rec.el.hasAttribute("data-debug");
  if (on === rec.debug) return;
  if (on) debugCards += 1;
  else debugCards -= 1;
  rec.debug = on;
  if (!on) rec.link?.querySelector(":scope > .wim-debug")?.remove();
}

function webglLabel() {
  if (webglOk === false) return "av";
  if (webglOk === true || debug.rendererAlive) return "på";
  return "–";
}

function gateLabel() {
  if (fpsGate.locked) return "låst";
  if (fpsGate.paused) return "pause";
  return "åpen";
}

function canvasLabel(rec) {
  const canvas = rec.canvas;
  if (canvas && canvas.width > 0 && canvas.height > 0) return `${canvas.width}×${canvas.height}`;
  if (debug.buffer[0] > 0 && debug.buffer[1] > 0) return `${debug.buffer[0]}×${debug.buffer[1]}`;
  return "–";
}

function fallbackReason() {
  if (debug.downgraded === "context-lost" || debug.downgraded === "low-fps") return debug.downgraded;
  if (!motionAllowed()) return "reduced-motion";
  if (webglOk === false) return "no-webgl";
  return "";
}

function measuredFps() {
  const frames = debug.frameTimes;
  if (frames.length >= 4) {
    const slice = frames.slice(-30);
    const avg = slice.reduce((sum, value) => sum + value, 0) / slice.length;
    return 1000 / avg;
  }
  return fpsGate.fps;
}

function paintDebug() {
  for (const rec of records.values()) {
    if (!rec.debug || !rec.link) continue;
    let node = rec.link.querySelector(":scope > .wim-debug");
    if (!node) {
      node = document.createElement("p");
      node.className = "wim-debug";
      node.setAttribute("aria-hidden", "true");
      rec.link.append(node);
    }
    const shader = rec.mode === "webgl";
    const lines = formatDebugOverlay(rec.model, {
      mode: rec.mode,
      reason: shader ? "" : fallbackReason(),
      fps: measuredFps(),
      precision: debug.precision,
      dpr: window.devicePixelRatio || 1,
      innerWidth: window.innerWidth,
      root: getComputedStyle(document.documentElement).fontSize,
      webgl: webglLabel(),
      renderer: debug.glRenderer,
      canvas: canvasLabel(rec),
      gate: gateLabel(),
    });
    const aircraft = aircraftDebugLines({
      count: rec.aircraftCount || 0,
      status: rec.aircraftStatus || "",
      attribution: rec.aircraftAttribution || "",
      showAttribution: !(rec.aircraftStatus === "ok" && rec.aircraftCount > 0),
    });
    node.textContent = `${lines}\n${aircraft}`;
  }
}

function placeStorage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function syncPlaceUi(rec) {
  const blocked = rec.el.hasAttribute("no-location-picker");
  if (blocked) {
    rec.placeUi?.destroy();
    rec.placeUi = null;
    rec.unplace?.();
    rec.unplace = null;
    rec.el.querySelector(":scope > .wim-gear")?.remove();
    rec.el.querySelector(":scope > .wim-place-panel")?.remove();
    return;
  }
  if (rec.placeUi) return;
  rec.placeUi = mountPlaceControls(rec.el, {
    storage: placeStorage(),
    weatherSrc: () => rec.el.getAttribute("src") || "",
  });
  rec.unplace = subscribePlace(() => {
    if (rec.el.isConnected) rec.el._boot();
  });
}

function fromWimFm(src) {
  try {
    return new URL(src, document.baseURI).hostname === "wim.fm";
  } catch {
    return false;
  }
}

let aircraftRaf = 0;

function publishAircraftDebug() {
  const summary = aircraftDebugSummary([...records.values()].map((item) => ({
    status: item.aircraftStatus,
    count: item.aircraftCount || 0,
  })));
  debug.aircraftCount = summary.aircraftCount;
  debug.aircraftStatus = summary.aircraftStatus;
}

function clearAircraftLayer(rec) {
  rec.crafts = [];
  rec.aircraftCount = 0;
  if (rec.craftNodes) {
    for (const node of rec.craftNodes.values()) node.remove();
    rec.craftNodes.clear();
  } else {
    rec.craftNodes = new Map();
  }
  rec.aircraftSvg?.remove();
  rec.aircraftSvg = null;
}

function ensureAircraftLayer(link) {
  let layer = link.querySelector(":scope > .wim-aircraft");
  if (layer) return layer;
  layer = document.createElementNS(SVG_NS, "svg");
  layer.setAttribute("class", "wim-aircraft");
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("focusable", "false");
  const scene = link.querySelector(":scope > .wim-scene");
  if (scene) scene.insertAdjacentElement("afterend", layer);
  else link.prepend(layer);
  return layer;
}

function fillCraft(node, craft) {
  node.replaceChildren();
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="${SVG_NS}">${craftInnerMarkup(craft)}</svg>`,
    "image/svg+xml",
  );
  const root = doc.documentElement;
  if (root.querySelector("parsererror")) return;
  while (root.firstChild) node.append(root.firstChild);
}

function reconcileAircraft(rec, incoming, now) {
  const merged = mergeFixes(rec.crafts || [], incoming, now);
  if (merged.length === 0) {
    clearAircraftLayer(rec);
    return;
  }
  const svg = ensureAircraftLayer(rec.link);
  rec.aircraftSvg = svg;
  if (!rec.craftNodes) rec.craftNodes = new Map();
  const keep = new Set();
  for (const craft of merged) {
    keep.add(craft.hex);
    let node = rec.craftNodes.get(craft.hex);
    const sig = craftSignature(craft);
    if (!node?.isConnected) {
      node = document.createElementNS(SVG_NS, "g");
      node.setAttribute("class", "wim-craft");
      fillCraft(node, craft);
      node._sig = sig;
      svg.append(node);
      rec.craftNodes.set(craft.hex, node);
    } else if (node._sig !== sig) {
      fillCraft(node, craft);
      node._sig = sig;
    }
    craft.node = node;
  }
  for (const [hex, node] of rec.craftNodes) {
    if (keep.has(hex)) continue;
    node.remove();
    rec.craftNodes.delete(hex);
  }
  rec.crafts = merged;
  rec.aircraftCount = merged.length;
}

function paintAircraft(rec, now) {
  const crafts = rec.crafts;
  if (!crafts?.length || !rec.link) return false;
  const rect = rec.link.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return true;
  const svg = rec.aircraftSvg;
  if (svg) svg.setAttribute("viewBox", `0 0 ${rect.width.toFixed(2)} ${rect.height.toFixed(2)}`);
  const radius = rec.aircraftRadius > 0 ? rec.aircraftRadius : 30;
  const scale = rect.width < 480 ? 0.68 : 1;
  for (const craft of crafts) {
    const geo = positionAt(craft, now);
    const pos = projectKm(geo.east, geo.north, radius, rect.width, rect.height);
    const node = craft.node;
    if (!node) continue;
    node.setAttribute("transform", `translate(${pos.x.toFixed(2)} ${pos.y.toFixed(2)})`);
    const body = node.querySelector(".wim-craft-body");
    body?.setAttribute("transform", `rotate(${trackRotation(craft.trackDeg).toFixed(2)}) scale(${scale})`);
    const label = node.querySelector(".wim-craft-label");
    if (label) label.setAttribute("transform", `translate(0 ${pos.y < 28 ? 18 : -16})`);
  }
  return true;
}

function aircraftLoop(now) {
  aircraftRaf = 0;
  if (!motionAllowed() || document.visibilityState !== "visible") return;
  let live = false;
  for (const rec of records.values()) {
    if (paintAircraft(rec, now)) live = true;
  }
  if (live) aircraftRaf = requestAnimationFrame(aircraftLoop);
}

function kickAircraft() {
  if (aircraftRaf) return;
  if (!motionAllowed() || document.visibilityState !== "visible") return;
  aircraftRaf = requestAnimationFrame(aircraftLoop);
}

function stopAircraftLoop() {
  if (!aircraftRaf) return;
  cancelAnimationFrame(aircraftRaf);
  aircraftRaf = 0;
}

function syncMeta(rec) {
  if (!rec.model || !rec.link) return;
  const meta = rec.link.querySelector(".wim-meta");
  if (!meta) return;
  const surface = domSurface(rec.model);
  const items = metaItems([
    surface.texts[2],
    fromWimFm(rec.sourceUrl) ? "Data fra MET Norway / Yr" : "",
    rec.aircraftStatus === "ok" && rec.aircraftCount > 0 && rec.aircraftAttribution
      ? `Flydata: ${rec.aircraftAttribution}`
      : "",
  ]);
  meta.replaceChildren();
  items.forEach((text, index) => {
    const span = document.createElement("span");
    span.className = index === 0 ? "wim-meta-part" : "wim-meta-credit";
    span.textContent = index === 0 ? text : ` · ${text}`;
    meta.append(span);
  });
}

function applyAircraftUpdate(rec, update) {
  rec.aircraftStatus = update.status;
  if (!update.keep) {
    rec.aircraftAttribution = update.attribution || "";
    if (update.radiusKm) rec.aircraftRadius = update.radiusKm;
    if (update.status === "ok") reconcileAircraft(rec, update.aircraft || [], performance.now());
    else clearAircraftLayer(rec);
  }
  publishAircraftDebug();
  syncMeta(rec);
  if (rec.debug) paintDebug();
  if ((rec.aircraftCount || 0) > 0) kickAircraft();
}

function syncAircraftFeed(rec) {
  const src = rec.el.getAttribute("src") || "";
  if (!src) {
    rec.aircraftPoller?.stop();
    rec.aircraftPoller = null;
    rec.aircraftUrl = "";
    clearAircraftLayer(rec);
    rec.aircraftStatus = motionAllowed() ? "ok" : "reduced-motion";
    rec.aircraftAttribution = "";
    publishAircraftDebug();
    syncMeta(rec);
    if (rec.debug) paintDebug();
    return;
  }
  const url = aircraftQuery(src, readPlace(placeStorage()));
  if (!rec.aircraftPoller) {
    rec.aircraftPoller = createAircraftPoller({
      onStatus(update) {
        if (!rec.el.isConnected) return;
        applyAircraftUpdate(rec, update);
      },
    });
  }
  if (rec.aircraftUrl !== url) {
    rec.aircraftUrl = url;
    rec.aircraftPoller.start(url)?.catch(() => {});
  }
}

function applyDom(rec) {
  const { link, model } = rec;
  const surface = domSurface(model);
  link.classList.add("wim-card");
  link.dataset.sky = skyDisc(surface.data.period);
  link.dataset.period = surface.data.period;
  link.dataset.cloudiness = surface.data.cloudiness;
  link.dataset.precip = surface.data.precip;
  link.dataset.level = surface.data.level;
  link.dataset.fog = surface.data.fog;
  link.dataset.thunder = surface.data.thunder;
  link.dataset.shower = surface.data.shower;
  link.dataset.frost = surface.data.frost;
  link.dataset.status = surface.data.status;
  link.dataset.glass = refractionAllowed() ? "bevel" : "flat";
  link.style.setProperty("--temp-hue", surface.css["--temp-hue"]);
  link.style.setProperty("--temp-mix", surface.css["--temp-mix"]);
  link.style.setProperty("--wim-lean", surface.css["--wim-lean"]);
  const host = ensureNodes(link);
  const temp = host.querySelector(".wim-temp");
  const summary = host.querySelector(".summary");
  if (temp) temp.textContent = surface.texts[0];
  if (summary) summary.textContent = surface.texts[1];
  syncMeta(rec);
  const place = readPlace(placeStorage());
  let placeNode = host.querySelector(".wim-place");
  if (place?.name) {
    if (!placeNode) {
      placeNode = document.createElement("p");
      placeNode.className = "wim-place";
      host.querySelector(".summary")?.insertAdjacentElement("afterend", placeNode);
    }
    placeNode.textContent = place.name;
  } else {
    placeNode?.remove();
  }
  const title = textOf(host, "h3") || "Vær";
  const url = textOf(host, ".url");
  const parts = [title, `${surface.texts[1]}, ${surface.texts[0]}`];
  if (place?.name) parts.push(place.name);
  if (surface.texts[2]) parts.push(surface.texts[2]);
  if (url) parts.push(url);
  link.setAttribute("aria-label", parts.join(". "));
  if (rec.debug) paintDebug();
}

function ensureGlass(link) {
  if (link.querySelector(":scope > .wim-glass")) return;
  const node = document.createElement("div");
  node.className = "wim-glass";
  node.setAttribute("aria-hidden", "true");
  link.append(node);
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
  ensureGlass(link);
  applyCardClip(link);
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
  rec.link.querySelector(":scope > .wim-glass")?.remove();
  setMode(rec, "off");
}

function repaintNow(rec) {
  rec.dirty = true;
  const rect = rec.link?.getBoundingClientRect?.();
  if (rect && rect.width >= 8 && rect.height >= 8 && paint(rec, performance.now())) {
    rec.dirty = false;
  }
  kick();
}

async function enableWebgl(rec) {
  if (rec.mode === "webgl" && rec.canvas?.isConnected) {
    repaintNow(rec);
    return;
  }
  if (rec.enabling) return;
  rec.mode = "pending";
  rec.el.dataset.scene = "pending";
  rec.enabling = (async () => {
    if (!rec.el.isConnected || fpsGate.locked || saveDataOn() || !motionAllowed() || !detectWebGL()) {
      if (fpsGate.locked || saveDataOn()) markStatic(rec);
      setMode(rec, "svg");
      return;
    }
    if (!ensureRenderer()) {
      setMode(rec, "svg");
      return;
    }
    const scene = ensureScene(rec.link);
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    scene.append(canvas);
    applyCardClip(rec.link);
    rec.canvas = canvas;
    rec.ctx = canvas.getContext("2d", { alpha: true });
    rec.mode = "webgl";
    rec.el.dataset.scene = "webgl";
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
  syncMoon(rec);
  if (rec.model?.moon) watchMoon(rec);
  if (fpsGate.locked || saveDataOn()) markStatic(rec);
  if (fpsGate.locked || saveDataOn() || !motionAllowed() || !detectWebGL()) setMode(rec, "svg");
  else enableWebgl(rec);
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
    return ["symbol-code", "temp", "is-night", "updated", "src", "sun-azimuth", "sun-elevation", "no-location-picker"];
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
      rec = { el: this, link, mode: "off", visible: false, dirty: false, model: null, sourceUrl: "", debug: false };
      records.set(this, rec);
    }
    rec.link = link;
    syncDebug(rec);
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
    rec.moonRo?.disconnect();
    rec.placeUi?.destroy();
    rec.unplace?.();
    rec.aircraftPoller?.stop();
    rec.aircraftPoller = null;
    clearAircraftLayer(rec);
    if (rec.debug) debugCards -= 1;
    records.delete(this);
    if (![...records.values()].some((item) => item.mode === "webgl" || item.mode === "pending")) {
      disposeRenderer();
    }
    if (records.size === 0) {
      io?.disconnect();
      io = null;
      unbindVisibility();
      stopAircraftLoop();
      debug.aircraftCount = 0;
      debug.aircraftStatus = "ok";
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
    syncDebug(rec);
    syncPlaceUi(rec);
    rec.placeUi?.syncTheme();
    syncAircraftFeed(rec);
    const attr = fieldsFromElement(this);
    const src = this.getAttribute("src");
    const place = readPlace(placeStorage());
    const requestUrl = src ? weatherQuery(src, place) : "";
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
      result = await loadUrl(requestUrl);
    } catch {
      result = { error: "network" };
    }
    if (!this._alive || token !== this._token || !records.has(this)) return;
    if (result.payload) {
      const receivedAt = Date.now();
      rec.model = resolveWeather(result.payload, receivedAt, { receivedAt });
      rec.sourceUrl = requestUrl;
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

function onGlassMedia() {
  for (const rec of records.values()) {
    if (rec.link) rec.link.dataset.glass = refractionAllowed() ? "bevel" : "flat";
    rec.dirty = true;
  }
  kick();
}

contrastMedia.addEventListener("change", onGlassMedia);
transparencyMedia.addEventListener("change", onGlassMedia);

if (!customElements.get("wim-weather-card")) {
  customElements.define("wim-weather-card", WimWeatherCard);
}
