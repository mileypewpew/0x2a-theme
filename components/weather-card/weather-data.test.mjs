import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  STALE_AFTER_MS,
  applyKind,
  applyTemperature,
  debugFacts,
  domSurface,
  FROST_RIM_PX,
  describeFreshness,
  formatDebugOverlay,
  metaItems,
  formatTempC,
  formatTime,
  frostAmount,
  hazeAmount,
  isStale,
  mapSymbolCode,
  mmPerHour,
  moonDiscMarkup,
  moonEarthshine,
  moonLitAt,
  moonPlacement,
  moonTurns,
  moonUnlitPolygon,
  moonUp,
  parseWeatherPayload,
  payloadFromFields,
  readMoon,
  readPrecipitation,
  readWind,
  resolveWeather,
  sceneLabel,
  skyDisc,
  snowActive,
  sunPair,
  tempCssVars,
  windMotion,
} from "./weather-data.js";

test("klart, lettskyet, skyet, regn og snø", () => {
  assert.equal(mapSymbolCode("clearsky_day", false).visual, "sun");
  assert.equal(mapSymbolCode("clearsky_day", false).cloudiness, 0);
  assert.equal(mapSymbolCode("fair_day", false).visual, "fair-day");
  assert.equal(mapSymbolCode("partlycloudy_day", false).cloudiness, 2);
  assert.equal(mapSymbolCode("cloudy", false).visual, "cloudy");
  assert.equal(mapSymbolCode("lightrain_day", false).precipLevel, 1);
  assert.equal(mapSymbolCode("rain", false).precip, "rain");
  assert.equal(mapSymbolCode("heavyrainshowers_day", false).cloudiness, 2);
  assert.equal(mapSymbolCode("heavyrainshowers_day", false).precipLevel, 3);
  assert.equal(mapSymbolCode("snow_day", false).visual, "snow");
  assert.equal(mapSymbolCode("lightsnow_night", true).visual, "light-snow");
  assert.equal(mapSymbolCode("heavysnow", true).visual, "heavy-snow");
});

test("is_night vinner over suffikset, skumring beholdes om dagen", () => {
  const night = mapSymbolCode("fair_day", true);
  assert.equal(night.period, "night");
  assert.equal(night.visual, "fair-night");
  const twilight = mapSymbolCode("fair_polartwilight", false);
  assert.equal(twilight.period, "twilight");
  assert.equal(twilight.visual, "fair-day");
  const forced = mapSymbolCode("clearsky_polartwilight", true);
  assert.equal(forced.period, "night");
  assert.equal(forced.visual, "moon");
  const fromSuffix = mapSymbolCode("clearsky_night", undefined);
  assert.equal(fromSuffix.period, "night");
});

test("tåke, torden og byger", () => {
  const fog = mapSymbolCode("fog_day", false);
  assert.equal(fog.fog, true);
  assert.equal(fog.visual, "fog");
  const thunder = mapSymbolCode("heavyrainandthunder_day", false);
  assert.equal(thunder.thunder, true);
  assert.equal(thunder.visual, "heavy-rain");
  assert.equal(sceneLabel(thunder), "Kraftig regn og torden");
  assert.equal(mapSymbolCode("sleetshowers_day", false).precip, "sleet");
});

test("temp gjør regn til sludd eller snø", () => {
  const rain = mapSymbolCode("rain", false);
  assert.equal(applyTemperature(rain, 7).precip, "rain");
  assert.equal(applyTemperature(rain, 0).precip, "sleet");
  assert.equal(applyTemperature(rain, -0.8).visual, "sleet");
  assert.equal(applyTemperature(rain, -2).precip, "snow");
  assert.equal(applyTemperature(rain, -6).visual, "snow");
  const snow = mapSymbolCode("snow_day", false);
  assert.equal(applyTemperature(snow, 8).precip, "snow");
});

test("tekst med natt og skumring", () => {
  assert.equal(sceneLabel(mapSymbolCode("clearsky_day", false)), "Klart");
  assert.equal(sceneLabel(mapSymbolCode("clearsky_night", true)), "Klart, natt");
  assert.equal(sceneLabel(mapSymbolCode("fair_polartwilight", false)), "Lettskyet, skumring");
});

test("temperatur med ett desimal og ekte minus", () => {
  assert.equal(formatTempC(22), "22,0 °C");
  assert.equal(formatTempC(-4.2), "−4,2 °C");
  assert.equal(formatTempC(0), "0,0 °C");
  assert.equal(formatTempC(-0.04), "0,0 °C");
  assert.equal(formatTempC(Number.NaN), "");
});

test("fargetone følger temperatur", () => {
  assert.deepEqual(tempCssVars(22), { hue: "32", mix: "0.880" });
  assert.equal(tempCssVars(0).mix, "0.000");
  assert.equal(tempCssVars(-10).hue, "210");
  assert.equal(tempCssVars(-10).mix, "0.500");
});

test("utdatert etter 90 minutter, now er fersk", () => {
  const now = Date.parse("2026-12-03T19:00:00.000Z");
  assert.equal(isStale("2026-12-03T18:00:00.000Z", now), false);
  assert.equal(isStale("2026-12-03T17:00:00.000Z", now), true);
  assert.equal(isStale("now", now), false);
  assert.equal(STALE_AFTER_MS, 90 * 60 * 1000);
  const fresh = resolveWeather(
    { temp: 1, symbol_code: "clearsky_day", updated: "now", is_night: false },
    now,
  );
  assert.equal(fresh.stale, false);
  assert.match(fresh.updatedText, /^Oppdatert \d{2}:\d{2}$/);
  const stale = resolveWeather(
    { temp: -2, symbol_code: "snow", updated: "2026-11-01T09:10:00.000Z", is_night: true },
    now,
  );
  assert.equal(stale.stale, true);
  assert.match(stale.updatedText, /^Sist oppdatert /);
  assert.equal(stale.condition, "Snø, natt");
});

test("payload og attributter", () => {
  assert.deepEqual(parseWeatherPayload({ error: "unavailable" }), { error: "unavailable" });
  assert.equal(parseWeatherPayload({ temp: "4", symbol_code: "rain" }).error, "invalid");
  const ok = parseWeatherPayload({
    temp: 4.6,
    symbol_code: " partlycloudy_day ",
    updated: "2026-12-03T12:00:00.000Z",
    is_night: false,
  });
  assert.equal(ok.payload.symbol_code, "partlycloudy_day");
  assert.equal(ok.payload.is_night, false);
  const fields = payloadFromFields({
    symbolCode: "rain",
    temp: "-0.8",
    isNight: "false",
    updated: "now",
  });
  assert.equal(fields.payload.is_night, false);
  const model = resolveWeather(fields.payload, Date.parse("2026-12-03T19:00:00.000Z"));
  assert.equal(model.condition, "Sludd");
  assert.equal(payloadFromFields({ symbolCode: null, temp: null }), null);
});

test("sol brukes bare når begge tallene er endelige", () => {
  const both = parseWeatherPayload({
    temp: -12,
    symbol_code: "clearsky_night",
    updated: "now",
    is_night: true,
    sun_azimuth: 180,
    sun_elevation: -40,
  });
  assert.deepEqual(sunPair(both.payload), { azimuth: 180, elevation: -40 });
  const night = resolveWeather(both.payload, Date.parse("2026-12-03T22:00:00Z"));
  assert.equal(night.condition, "Klart, natt");
  assert.deepEqual(night.sun, { azimuth: 180, elevation: -40 });
  const day = resolveWeather({
    temp: 4,
    symbol_code: "clearsky_day",
    updated: "now",
    is_night: false,
    sun_azimuth: 30,
    sun_elevation: 4,
  }, Date.parse("2026-12-03T22:00:00Z"));
  assert.equal(day.condition, "Klart");
  assert.equal(day.scene.period, "day");
  assert.deepEqual(day.sun, { azimuth: 30, elevation: 4 });
  const missing = parseWeatherPayload({ temp: 3, symbol_code: "cloudy", updated: "now", is_night: false });
  assert.equal(sunPair(missing.payload), null);
  assert.equal(resolveWeather(missing.payload, Date.parse("2026-12-03T22:00:00Z")).sun, null);
  const bad = parseWeatherPayload({
    temp: 3,
    symbol_code: "cloudy",
    updated: "now",
    sun_azimuth: "90",
    sun_elevation: -5,
  });
  assert.equal(bad.payload.sun_azimuth, null);
  assert.equal(sunPair(bad.payload), null);
  const one = parseWeatherPayload({
    temp: 3,
    symbol_code: "cloudy",
    updated: "now",
    sun_elevation: 12,
  });
  assert.equal(sunPair(one.payload), null);
  const attrs = payloadFromFields({
    symbolCode: "clearsky_day",
    temp: "4",
    isNight: "false",
    updated: "now",
    sunAzimuth: "30",
    sunElevation: "4",
  });
  assert.deepEqual(sunPair(attrs.payload), { azimuth: 30, elevation: 4 });
  const extra = parseWeatherPayload({
    temp: 1,
    symbol_code: "clearsky_day",
    updated: "now",
    is_night: false,
    contract: "1.1",
    pressure: 1008.4,
    note: "ukjent",
    source: { location: { name: "qxloc", lat: 0, lon: 0 } },
  });
  assert.equal("source" in extra.payload, false);
  assert.equal("pressure" in extra.payload, false);
  assert.equal("contract" in extra.payload, false);
  assert.equal("note" in extra.payload, false);
});

const PLACE = {
  id: "met",
  kind: "forecast",
  fetched: "2026-12-03T23:00:00Z",
  stale: false,
  attribution: "MET Norway / Yr",
  location: { name: "qxloc", lat: 0, lon: 0 },
};

test("kontrakt 1.1: vind, nedbør og fukt, uten sted", () => {
  assert.equal(readWind(null), null);
  assert.equal(readWind("sterk"), null);
  assert.equal(readWind({ gust: 4, from: 90 }), null);
  assert.deepEqual(readWind({ speed: 3, gust: null, from: 220 }), { speed: 3, gust: null, from: 220 });
  assert.deepEqual(readWind({ speed: 3.0, gust: "4", from: false }), { speed: 3, gust: null, from: null });
  assert.equal(readPrecipitation(null), null);
  assert.equal(readPrecipitation({ kind: "rain" }), null);
  assert.deepEqual(readPrecipitation({ amount: 0.4, interval_hours: 1, kind: "snow" }), {
    amount: 0.4,
    interval_hours: 1,
    kind: "snow",
  });
  assert.equal(readPrecipitation({ amount: 2, interval_hours: 6, kind: "hagl" }).kind, null);
  assert.equal(readPrecipitation({ amount: 2, interval_hours: 6, kind: "hagl" }).interval_hours, 6);
  assert.equal(mmPerHour({ amount: 6, interval_hours: 6 }), 1);
  assert.equal(mmPerHour({ amount: 1.2, interval_hours: 1 }), 1.2);
  const parsed = parseWeatherPayload({
    contract: "1.1",
    temp: 7,
    symbol_code: "rain",
    updated: "2026-12-03T23:00:00Z",
    is_night: false,
    source: PLACE,
    wind: { speed: 14, gust: 18, from: 270 },
    precipitation: { amount: 1.2, interval_hours: 1, kind: "rain" },
    humidity: 96,
    pressure: 1008.4,
    extra: { lat: 0 },
  });
  assert.equal("source" in parsed.payload, false);
  assert.equal("pressure" in parsed.payload, false);
  assert.equal("location" in parsed.payload, false);
  assert.equal(parsed.payload.humidity, 96);
  const model = resolveWeather(parsed.payload, Date.parse("2026-12-03T23:20:00Z"));
  const blob = JSON.stringify({ payload: parsed.payload, model, surface: domSurface(model) });
  assert.equal(blob.includes("qxloc"), false);
  assert.equal(blob.includes("location"), false);
  assert.equal(blob.includes("pressure"), false);
  assert.equal(model.scene.precip, "rain");
  assert.equal(model.precipitation.mmh, 1.2);
  assert.ok(model.wind.x > 0.5);
  assert.ok(windMotion({ speed: 14, gust: null, from: 90 }).x < -0.5);
  assert.equal(windMotion({ speed: 0.4, gust: null, from: 0 }).lean, 0);
  assert.equal(model.haze > 0, true);
  const snow = resolveWeather(parseWeatherPayload({
    temp: -4,
    symbol_code: "snow",
    updated: "now",
    is_night: false,
    precipitation: { amount: 4, interval_hours: 1, kind: "rain" },
    source: PLACE,
  }).payload, Date.parse("2026-12-03T23:20:00Z"));
  assert.equal(snow.scene.precip, "snow");
  assert.equal(JSON.stringify(domSurface(snow)).includes("qxloc"), false);
  const warm = applyKind(mapSymbolCode("rain", false), 10, { amount: 3, interval_hours: 1, kind: "snow" });
  assert.equal(warm.precip, "rain");
  const dry = applyKind(mapSymbolCode("clearsky_day", false), 8, { amount: 5, interval_hours: 1, kind: "rain" });
  assert.equal(dry.precip, "none");
  assert.equal(hazeAmount(55, false), 0);
  assert.equal(hazeAmount(96, true), 0);
  assert.deepEqual(windMotion(null), { has: false, x: 0, boost: 0, gust: 0, lean: 0 });
  assert.equal(parseWeatherPayload({ error: "unavailable", wind: { speed: 9 } }).error, "unavailable");
  assert.equal(parseWeatherPayload({ error: "rate_limited" }).error, "rate_limited");
});

test("natt er måne, dag og skumring er sol", () => {
  assert.equal(skyDisc("night"), "moon");
  assert.equal(skyDisc("day"), "sun");
  assert.equal(skyDisc("twilight"), "sun");
});

test("feilsøkingslag tar ikke med source", () => {
  const parsed = parseWeatherPayload({
    contract: "1.1",
    temp: 7.5,
    symbol_code: "heavyrain",
    updated: "2026-12-04T21:29:00Z",
    is_night: true,
    sun_azimuth: 320,
    sun_elevation: -28,
    wind: { speed: 6, gust: 9, from: 200 },
    precipitation: { amount: 7.5, interval_hours: 1, kind: "rain" },
    humidity: 92,
    pressure: 1001,
    source: {
      id: "met",
      location: { name: "hemmelig-sted", lat: 59.91, lon: 10.75 },
    },
  });
  assert.equal("source" in parsed.payload, false);
  const model = resolveWeather(parsed.payload, Date.parse("2026-12-04T21:40:00Z"));
  model.source = { location: { name: "hemmelig-sted", lat: 59.91, lon: 10.75 } };
  const facts = debugFacts(model);
  assert.deepEqual(Object.keys(facts).sort(), [
    "is_night",
    "moon_elevation",
    "moon_illumination",
    "moon_phase",
    "precip_amount",
    "precip_interval_hours",
    "precip_kind",
    "sun_elevation",
    "symbol_code",
    "wind_from",
    "wind_speed",
  ]);
  assert.equal(facts.moon_phase, null);
  const text = formatDebugOverlay(model, { mode: "webgl", reason: "", fps: 60, precision: "highp" });
  assert.equal(text.includes("moon.phase"), false);
  assert.equal(text.includes("hemmelig"), false);
  assert.equal(text.includes("location"), false);
  assert.equal(text.includes("59.91"), false);
  assert.equal(text.includes("10.75"), false);
  assert.equal(text.includes("source"), false);
  assert.match(text, /^modus shader/);
  assert.match(text, /symbol_code heavyrain/);
  assert.match(text, /is_night true/);
  assert.match(text, /sun_elevation -28/);
  assert.match(text, /wind\.speed 6/);
  assert.match(text, /wind\.from 200/);
  assert.match(text, /precipitation\.amount 7\.5/);
  assert.match(text, /precipitation\.interval_hours 1/);
  assert.match(text, /precipitation\.kind rain/);
  const svg = formatDebugOverlay(model, { mode: "svg", reason: "low-fps", fps: 12.2, precision: "mediump" });
  assert.match(svg, /^modus svg/);
  assert.match(svg, /grunn low-fps/);
  assert.match(svg, /fps 12\.2/);
  assert.match(svg, /presisjon mediump/);
  const raw = JSON.parse(readFileSync(new URL("./fixtures/rain-night.json", import.meta.url), "utf8"));
  assert.equal(JSON.stringify(raw).includes("location"), false);
  const night = resolveWeather(parseWeatherPayload(raw).payload, Date.parse("2026-12-04T21:40:00Z"));
  assert.equal(night.condition, "Kraftig regn, natt");
  assert.equal(skyDisc(night.scene.period), "moon");
  assert.equal(formatDebugOverlay(night, { mode: "svg", reason: "low-fps", fps: null, precision: "" }).includes("location"), false);
  const live = formatDebugOverlay(model, {
    mode: "webgl",
    reason: "",
    fps: 60,
    precision: "highp",
    dpr: 2,
    innerWidth: 1410,
    root: "14px",
    webgl: "på",
    renderer: "llvmpipe",
    canvas: "496×272",
    gate: "åpen",
  });
  assert.match(live, /dpr 2\ninnerWidth 1410\nfont 14px\nwebgl på\nrenderer llvmpipe\ncanvas 496×272\nfps-gate åpen$/);
  assert.equal(live.includes("location"), false);
  assert.equal(live.includes("source"), false);
  const long = formatDebugOverlay(model, {
    mode: "svg",
    reason: "no-webgl",
    fps: null,
    precision: "",
    dpr: Number.NaN,
    innerWidth: 851,
    root: "16px",
    webgl: "av",
    renderer: "x".repeat(80),
    canvas: "",
    gate: "låst",
  });
  assert.match(long, /dpr –/);
  assert.match(long, /innerWidth 851/);
  assert.match(long, /webgl av/);
  assert.match(long, /fps-gate låst/);
  assert.ok(long.split("\n").find((line) => line.startsWith("renderer ")).length <= "renderer ".length + 72);
});

test("stjerner tegnes ikke utenfor radiusen", () => {
  function smoothstep(edge0, edge1, x) {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }
  function starMask(edgeDist, px) {
    const rimReach = Math.max(1.55 * px, 2) + Math.max(1.15 * px, 1.75);
    return smoothstep(rimReach, rimReach + px, edgeDist);
  }
  for (const px of [1, 1.5, 2]) {
    assert.equal(starMask(-2, px), 0);
    assert.equal(starMask(0, px), 0);
    const rimReach = Math.max(1.55 * px, 2) + Math.max(1.15 * px, 1.75);
    assert.equal(starMask(rimReach, px), 0);
    assert.ok(starMask(rimReach + px, px) > 0.99);
  }
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  assert.match(card, /vec2 sg = p \* vec2\(26\.0, 20\.0\)/);
  assert.match(card, /smoothstep\(0\.0, 0\.045, length\(sf\)\)/);
  assert.match(card, /float rimReach = max\(1\.55 \* px, 2\.0\) \+ max\(1\.15 \* px, 1\.75\)/);
  assert.match(card, /star \*= smoothstep\(rimReach, rimReach \+ px, edgeDist\)/);
  assert.equal(card.includes("radiusCss"), false);
  assert.equal(card.includes("starCss"), false);
  assert.match(card, /r="0\.6"/);
  assert.equal(card.includes('r="1.8"'), false);
  assert.match(css, /\.wim-svg \{[^}]*clip-path:\s*inset\(0 round var\(--wim-card-radius, var\(--radius\)\)\);/s);
  assert.match(css, /\.wim-scene canvas,\s*\.wim-svg \{[^}]*clip-path:\s*inset\(0 round var\(--wim-card-radius, var\(--radius\)\)\);/s);
  assert.equal(/backdrop-filter\s*:\s*url\(/i.test(card + css), false);
});

test("skilletegnet har mellomrom på begge sider", () => {
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  assert.match(card, /index === 0 \? text : ` · \$\{text\}`/);
  assert.match(css, /\.wim-meta-credit \{[^}]*white-space:\s*pre;/s);
  assert.equal(/\.wim-meta-credit \{[^}]*white-space:\s*nowrap;/s.test(css), false);
});

test("fotlinjen brytes før skilletegnet og holder kilden samlet", () => {
  assert.deepEqual(metaItems([]), []);
  assert.deepEqual(metaItems(["", null, undefined]), []);
  assert.deepEqual(
    metaItems(["Hentet 21:38", "Data fra MET Norway / Yr"]),
    ["Hentet 21:38", "Data fra MET Norway / Yr"],
  );
  assert.deepEqual(
    metaItems(["Hentet 21:38 · varsel 20:10", "Data fra MET Norway / Yr", "Flydata: Eksempelkilde"]),
    ["Hentet 21:38", "varsel 20:10", "Data fra MET Norway / Yr", "Flydata: Eksempelkilde"],
  );
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  assert.match(card, /metaItems\(\[/);
  assert.match(card, /wim-meta-credit/);
  assert.match(card, /index === 0 \? text : ` · \$\{text\}`/);
  assert.match(css, /\.wim-copy \{[^}]*max-width:\s*78%/s);
  assert.match(css, /\.wim-meta \{[^}]*flex-wrap:\s*wrap;/s);
  assert.match(css, /\.wim-meta \{[^}]*width:\s*calc\(100% \/ 0\.78\)/s);
  assert.match(css, /\.wim-meta-credit \{[^}]*white-space:\s*pre;/s);
  assert.equal(/html\s*\{[^}]*font-size\s*:\s*\d+px/i.test(css), false);
  assert.equal(/html\s*\{[^}]*font-size\s*:\s*\d+px/i.test(readFileSync(new URL("./demo.css", import.meta.url), "utf8")), false);
});

const MOON = {
  phase: 45,
  illumination: 0.15,
  phase_key: "waxing_crescent",
  age_days: 3.7,
  azimuth: 120,
  elevation: 46,
  limb: -90,
  north: 14,
};

test("kontrakt 1.2: moon brukes bare når alle felt er i intervall", () => {
  assert.equal(readMoon(undefined), null);
  assert.equal(readMoon(null), null);
  assert.equal(readMoon([]), null);
  assert.equal(readMoon("full"), null);
  assert.deepEqual(readMoon(MOON), MOON);
  assert.equal(readMoon({ ...MOON, phase: 360 }).phase, 360);
  assert.equal(readMoon({ ...MOON, phase: -0.01 }), null);
  assert.equal(readMoon({ ...MOON, phase: 360.01 }), null);
  assert.equal(readMoon({ ...MOON, phase: Number.NaN }), null);
  assert.equal(readMoon({ ...MOON, illumination: 1 }).illumination, 1);
  assert.equal(readMoon({ ...MOON, illumination: 1.001 }), null);
  assert.equal(readMoon({ ...MOON, illumination: "0.5" }), null);
  assert.equal(readMoon({ ...MOON, phase_key: "Waxing" }), null);
  assert.equal(readMoon({ ...MOON, phase_key: "" }), null);
  assert.equal(readMoon({ ...MOON, phase_key: "waxing crescent" }), null);
  assert.equal(readMoon({ ...MOON, age_days: -1 }), null);
  assert.equal(readMoon({ ...MOON, age_days: 31.1 }), null);
  assert.equal(readMoon({ ...MOON, azimuth: -1 }), null);
  assert.equal(readMoon({ ...MOON, azimuth: 360 }).azimuth, 360);
  assert.equal(readMoon({ ...MOON, elevation: -90 }).elevation, -90);
  assert.equal(readMoon({ ...MOON, elevation: 90.1 }), null);
  assert.equal(readMoon({ ...MOON, limb: 400 }), null);
  assert.equal(readMoon({ ...MOON, north: -360 }).north, -360);
  assert.equal(readMoon({ ...MOON, limb: undefined }), null);
  const dirty = {
    ...MOON,
    location: { name: "qxloc", lat: 59.9, lon: 10.7 },
    note: "hemmelig",
  };
  const clean = readMoon(dirty);
  assert.equal("location" in clean, false);
  assert.equal("note" in clean, false);
  assert.equal(JSON.stringify(clean).includes("qxloc"), false);
  const parsed = parseWeatherPayload({
    contract: "1.2",
    temp: -3,
    symbol_code: "clearsky_night",
    updated: "now",
    is_night: true,
    sun_azimuth: 200,
    sun_elevation: -35,
    moon: dirty,
    source: PLACE,
    pressure: 1002,
  });
  assert.equal("source" in parsed.payload, false);
  assert.deepEqual(parsed.payload.moon, MOON);
  const model = resolveWeather(parsed.payload, Date.parse("2026-12-07T22:00:00Z"));
  assert.equal(model.condition, "Klart, natt");
  assert.equal(model.moon.phase_key, "waxing_crescent");
  assert.equal(moonUp(model.moon), true);
  const blob = JSON.stringify({ payload: parsed.payload, model, surface: domSurface(model) });
  assert.equal(blob.includes("qxloc"), false);
  assert.equal(blob.includes("location"), false);
  assert.equal(blob.includes("59.9"), false);
  const broken = parseWeatherPayload({
    temp: -3,
    symbol_code: "clearsky_night",
    updated: "now",
    is_night: true,
    moon: { ...MOON, illumination: 2 },
  });
  assert.equal("moon" in broken.payload, false);
  const plain = resolveWeather(broken.payload, Date.parse("2026-12-07T22:00:00Z"));
  assert.equal(plain.moon, null);
  assert.equal(plain.scene.visual, "moon");
  const text = formatDebugOverlay(model, { mode: "webgl", reason: "", fps: 60, precision: "highp" });
  assert.match(text, /moon\.phase 45/);
  assert.match(text, /moon\.illumination 0\.15/);
  assert.match(text, /moon\.elevation 46/);
  assert.equal(text.includes("qxloc"), false);
  assert.equal(text.includes("source"), false);
  assert.equal(text.includes("north"), false);
  const down = readMoon({ ...MOON, elevation: -8, phase_key: "full", phase: 180, illumination: 1 });
  assert.equal(moonUp(down), false);
  assert.equal(moonUp(readMoon({ ...MOON, elevation: 0 })), true);
  const absent = parseWeatherPayload({
    temp: -3,
    symbol_code: "clearsky_night",
    updated: "now",
    is_night: true,
    moon: null,
  });
  assert.equal(absent.error, undefined);
  assert.equal("moon" in absent.payload, false);
  assert.equal(resolveWeather(absent.payload, Date.parse("2026-12-07T22:00:00Z")).moon, null);
  assert.equal(skyDisc(resolveWeather(absent.payload, Date.parse("2026-12-07T22:00:00Z")).scene.period), "moon");
});

test("månefase: belyst andel, side og jordskinn", () => {
  function fraction(moon) {
    const n = 96;
    let lit = 0;
    let total = 0;
    for (let iy = 0; iy < n; iy += 1) {
      for (let ix = 0; ix < n; ix += 1) {
        const x = -1 + ((ix + 0.5) * 2) / n;
        const y = -1 + ((iy + 0.5) * 2) / n;
        if (x * x + y * y > 1) continue;
        total += 1;
        if (moonLitAt(moon, x, y)) lit += 1;
      }
    }
    return lit / total;
  }
  for (const illumination of [0, 0.15, 0.5, 0.8, 1]) {
    const moon = { ...MOON, illumination, limb: -90 };
    assert.ok(Math.abs(fraction(moon) - illumination) < 0.02, `andel ${illumination} ble ${fraction(moon)}`);
  }
  const waxing = { ...MOON, illumination: 0.5, limb: -90 };
  const waning = { ...MOON, illumination: 0.5, limb: 90 };
  assert.equal(moonLitAt(waxing, 0.4, 0), true);
  assert.equal(moonLitAt(waxing, -0.4, 0), false);
  assert.equal(moonLitAt(waning, -0.4, 0), true);
  assert.equal(moonLitAt(waning, 0.4, 0), false);
  const crescent = { ...MOON, illumination: 0.15, limb: -90 };
  assert.equal(moonLitAt(crescent, 0.92, 0), true);
  assert.equal(moonLitAt(crescent, 0, 0), false);
  const left = { ...MOON, illumination: 0.15, limb: 90 };
  assert.equal(moonLitAt(left, -0.92, 0), true);
  assert.equal(moonLitAt(left, 0.92, 0), false);
  const up = { ...MOON, illumination: 0.5, limb: 0 };
  assert.equal(moonLitAt(up, 0, 0.4), true);
  assert.equal(moonLitAt(up, 0, -0.4), false);
  assert.equal(moonEarthshine(0), 1);
  assert.equal(moonEarthshine(0.15) > 0.5, true);
  assert.equal(moonEarthshine(0.34), 0);
  assert.equal(moonEarthshine(1), 0);
  assert.deepEqual(moonPlacement(90, 0), { x01: 0.87, yFromBottom: 0.1 });
  assert.equal(moonPlacement(270, 35).x01, 0.7);
  assert.equal(moonPlacement(0, 35).x01, 0.76);
  assert.ok(moonPlacement(270, 35).x01 >= 0.7);
  assert.ok(moonPlacement(90, 40).x01 <= 0.87);
  assert.ok(Math.abs(moonPlacement(0, 35).yFromBottom - 0.48) < 1e-9);
  assert.equal(moonPlacement(180, 80).yFromBottom, 0.86);
  const area = (illumination) => {
    const pts = moonUnlitPolygon(1, illumination, 48);
    let a = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const j = (i + 1) % pts.length;
      a += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
    }
    return Math.abs(a) / 2 / Math.PI;
  };
  for (const illumination of [0, 0.15, 0.5, 0.8, 1]) {
    assert.ok(Math.abs(area(illumination) - (1 - illumination)) < 0.03, `mørk ${illumination}`);
  }
});

test("månefiksturer har ingen sted", () => {
  for (const name of [
    "moon-new.json",
    "moon-waxing-crescent.json",
    "moon-first-quarter.json",
    "moon-full.json",
    "moon-waning-crescent.json",
    "moon-below.json",
  ]) {
    const raw = JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
    const blob = JSON.stringify(raw);
    assert.equal(blob.includes("location"), false, name);
    assert.equal(blob.includes("lat"), false, name);
    assert.equal(blob.includes("lon"), false, name);
    const parsed = parseWeatherPayload(raw);
    assert.equal(parsed.error, undefined, name);
    assert.equal(parsed.payload.moon.phase_key, raw.moon.phase_key);
    assert.equal(moonUp(parsed.payload.moon), raw.moon.elevation >= 0);
    const offVertical = Math.min(Math.abs(raw.moon.limb - 90), Math.abs(raw.moon.limb + 90));
    assert.ok(offVertical >= 25, `${name} limb ${raw.moon.limb}`);
    assert.ok(Math.abs(raw.moon.north) >= 15, `${name} north ${raw.moon.north}`);
    const model = resolveWeather(parsed.payload, Date.parse("2026-12-07T22:00:00Z"));
    assert.equal(model.scene.period, "night");
    const overlay = formatDebugOverlay(model, { mode: "svg", reason: "reduced-motion", fps: null, precision: "" });
    assert.match(overlay, new RegExp(`moon\\.phase ${raw.moon.phase}`));
    assert.match(overlay, new RegExp(`moon\\.elevation ${raw.moon.elevation}`));
    assert.equal(overlay.includes("source"), false);
  }
});

function limbTip(limb) {
  const t = (limb * Math.PI) / 180;
  return { x: -Math.sin(t), y: Math.cos(t) };
}

test("lysrand: 0 er opp, 90 er venstre, −90 er høyre", () => {
  function half(limb) {
    const moon = { illumination: 0.5, limb };
    const p = limbTip(limb);
    assert.equal(moonLitAt(moon, p.x * 0.62, p.y * 0.62), true, `lys ${limb}`);
    assert.equal(moonLitAt(moon, -p.x * 0.62, -p.y * 0.62), false, `mørk ${limb}`);
  }
  half(0);
  half(90);
  half(-90);
  assert.equal(moonLitAt({ illumination: 0.5, limb: 0 }, 0.5, -0.25), false);
  assert.equal(moonLitAt({ illumination: 0.5, limb: 90 }, 0.5, 0.25), false);
  assert.equal(moonLitAt({ illumination: 0.5, limb: -90 }, -0.5, 0.25), false);

  const wax = limbTip(-135.8);
  assert.ok(wax.x > 0.5 && wax.y < -0.5);
  const waxing = { illumination: 0.209, limb: -135.8 };
  assert.equal(moonLitAt(waxing, wax.x * 0.9, wax.y * 0.9), true);
  assert.equal(moonLitAt(waxing, 0, 0.9), false);
  assert.equal(moonLitAt(waxing, -wax.x * 0.9, -wax.y * 0.9), false);

  const wan = limbTip(131.1);
  assert.ok(wan.x < -0.5 && wan.y < -0.4);
  const waning = { illumination: 0.137, limb: 131.1 };
  assert.equal(moonLitAt(waning, wan.x * 0.9, wan.y * 0.9), true);
  assert.equal(moonLitAt(waning, 0.9, 0), false);

  const ex = limbTip(118.5);
  assert.ok(ex.x < -0.8 && ex.y < -0.4 && ex.y > -0.6);
  const example = { illumination: 0.243, limb: 118.5, north: 30.9 };
  assert.equal(moonLitAt(example, ex.x * 0.88, ex.y * 0.88), true);
  assert.equal(moonLitAt(example, -ex.x * 0.88, -ex.y * 0.88), false);
  assert.equal(moonUp({ ...example, elevation: -37.9 }), false);
  assert.equal(moonUp({ ...example, elevation: 30 }), true);
});

test("svg og shader bruker samme skjermvinkel", () => {
  function svgRotate(x, y, deg) {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  }
  for (const limb of [0, 90, -90, -135.8, 131.1, 118.5]) {
    const moon = { illumination: 0.35, limb, north: limb === 118.5 ? 30.9 : -43 };
    const turn = moonTurns(moon);
    assert.equal(turn.shade, -limb - 90);
    assert.equal(turn.surface, -moon.north);
    const [sx, syDown] = svgRotate(1, 0, turn.shade);
    const x = sx;
    const y = -syDown;
    const len = Math.hypot(x, y);
    const tip = limbTip(limb);
    assert.ok(Math.abs(x / len - tip.x) < 1e-9, `svg x ${limb}`);
    assert.ok(Math.abs(y / len - tip.y) < 1e-9, `svg y ${limb}`);
    assert.equal(moonLitAt(moon, tip.x * 0.7, tip.y * 0.7), true, `shader ${limb}`);
    const n = (moon.north * Math.PI) / 180;
    const cn = Math.cos(n);
    const sn = Math.sin(n);
    const mx = tip.x;
    const my = tip.y;
    const texX = mx * cn + my * sn;
    const texY = -mx * sn + my * cn;
    if (limb === 118.5) {
      const pole = limbTip(moon.north);
      const px = pole.x * cn + pole.y * sn;
      const py = -pole.x * sn + pole.y * cn;
      assert.ok(Math.abs(px) < 1e-9 && Math.abs(py - 1) < 1e-9);
    }
    assert.equal(Number.isFinite(texX + texY), true);
  }
  const html = moonDiscMarkup(18, { illumination: 0.243, limb: 118.5, north: 30.9 });
  assert.match(html, /transform="rotate\(-208\.50\)"/);
  assert.match(html, /transform="rotate\(-30\.90\)"/);
  assert.equal(html.includes('transform="rotate(0.00)"'), false);
  assert.match(html, /class="moon-umbra"/);
  assert.match(html, /class="moon-glow"/);
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  assert.match(card, /group\.innerHTML = moonDiscMarkup\(metrics\.r, moon\)/);
  assert.match(card, /uMoonLimb: rec\.model\.moon \? rec\.model\.moon\.limb : -90/);
  assert.match(card, /uMoonNorth: rec\.model\.moon \? rec\.model\.moon\.north : 0/);
  assert.match(card, /float rot = \(-uMoonLimb - 90\.0\) \* 0\.01745329252/);
  assert.match(card, /vec2 q = vec2\(m\.x \* cs - m\.y \* sn, m\.x \* sn \+ m\.y \* cs\) \/ rad/);
  assert.match(card, /float lit = smoothstep\(-soft, soft, q\.x - k \* edge\)/);
  assert.match(card, /float nr = uMoonNorth \* 0\.01745329252/);
  assert.match(card, /vec2 tex = vec2\(m\.x \* cn \+ m\.y \* sn2, -m\.x \* sn2 \+ m\.y \* cn\) \/ rad/);
});

test("shaderen beholder sigden uten moon", () => {
  const src = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  assert.match(src, /vec2 moonPos = vec2\(aspect \* 0\.80, 0\.74\)/);
  assert.match(src, /uHasMoon < 0\.5/);
  assert.match(src, /uMoonEl >= 0\.0/);
  assert.match(src, /M232 52 a18 18 0 1 0 36 0 a18 18 0 1 0 -36 0 M245\.5 48\.2 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0/);
});

test("månen ligger til høyre for scrimen, både i shader og SVG", () => {
  const src = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  assert.match(src, /float x01 = clamp\(0\.76 \+ sin\(azm\) \* 0\.12, 0\.70, 0\.87\)/);
  assert.match(src, /float x01 = clamp\(0\.62 \+ sin\(az\) \* 0\.22, 0\.55, 0\.92\)/);
  assert.match(src, /vec3 litCol = mix\(vec3\(0\.98, 0\.985, 1\.0\), vec3\(0\.58, 0\.64, 0\.80\), maria \* 0\.62\)/);
  assert.match(src, /float halo = exp\(-max\(d - rad, 0\.0\) \* 9\.2\) \* att \* \(0\.09 \+ 0\.24 \* ill\)/);
  assert.match(css, /transparent 68%/);
  assert.match(css, /--moon-fill:\s*#f5f7ff/);
  assert.match(css, /\.wim-svg \.moon-glow \{ fill: rgb\(245 247 255 \/ 0\.34\); \}/);
  assert.equal(css.includes("transparent 86%"), false);
  assert.equal(/backdrop-filter\s*:\s*url\(/i.test(css), false);
});

test("byger beholder shower gjennom mapping og temperatur", () => {
  assert.equal(mapSymbolCode("snowshowers_night", true).shower, true);
  assert.equal(mapSymbolCode("lightsnowshowers_day", false).shower, true);
  assert.equal(mapSymbolCode("heavysnowshowers_polartwilight", false).shower, true);
  assert.equal(mapSymbolCode("snow_night", true).shower, false);
  assert.equal(mapSymbolCode("lightsnow_day", false).shower, false);
  assert.equal(mapSymbolCode("heavyrainshowers_day", false).shower, true);
  assert.equal(mapSymbolCode("rain", false).shower, false);
  assert.equal(mapSymbolCode("clearsky_day", false).shower, false);
  const model = resolveWeather({
    temp: -3,
    symbol_code: "snowshowers_night",
    updated: "now",
    is_night: true,
    precipitation: { amount: 0.8, interval_hours: 1, kind: "snow" },
  }, Date.parse("2026-12-09T22:00:00Z"));
  assert.equal(model.scene.shower, true);
  assert.equal(model.scene.precip, "snow");
  assert.equal(domSurface(model).data.shower, "true");
  const steady = resolveWeather({
    temp: -3,
    symbol_code: "snow_night",
    updated: "now",
    is_night: true,
  }, Date.parse("2026-12-09T22:00:00Z"));
  assert.equal(steady.scene.shower, false);
  assert.equal(domSurface(steady).data.shower, "false");
  const frozen = applyTemperature(mapSymbolCode("rainshowers_day", false), -3);
  assert.equal(frozen.shower, true);
  assert.equal(frozen.precip, "snow");
  const sleet = applyKind(mapSymbolCode("sleetshowers_day", false), -3, {
    amount: 1,
    interval_hours: 1,
    kind: "snow",
  });
  assert.equal(sleet.shower, true);
  assert.equal(sleet.precip, "snow");
});

test("snøflak og frost følger symbol, nedbør og temperatur", () => {
  const snow = mapSymbolCode("snow_day", false);
  assert.equal(snowActive(snow, 2.4, { amount: 0.4, interval_hours: 1 }), true);
  assert.equal(frostAmount(2.4), 0);
  assert.equal(snowActive(mapSymbolCode("lightsleet_day", false), 1, null), true);
  assert.equal(snowActive(mapSymbolCode("sleetshowers_night", true), 3, null), true);
  const warmRain = mapSymbolCode("rain", false);
  assert.equal(snowActive(warmRain, 8, { amount: 2, interval_hours: 1 }), false);
  assert.equal(frostAmount(8), 0);
  const frozen = resolveWeather({
    temp: -1,
    symbol_code: "rain",
    updated: "now",
    is_night: false,
    precipitation: { amount: 1.2, interval_hours: 1, kind: "rain" },
  }, Date.parse("2026-12-09T12:00:00Z"));
  assert.equal(frozen.scene.precip, "sleet");
  assert.equal(snowActive(frozen.scene, frozen.temp, frozen.precipitation), true);
  assert.ok(frostAmount(frozen.temp) > 0);
  assert.equal(domSurface(frozen).data.frost, "true");
  const coldRain = {
    ...warmRain,
    precip: "rain",
    precipLevel: 2,
  };
  assert.equal(snowActive(coldRain, -0.4, { amount: 0.8, interval_hours: 1, mmh: 0.8 }), true);
  assert.equal(snowActive(coldRain, -0.4, { amount: 0, interval_hours: 1 }), false);
  const dry = resolveWeather({
    temp: -5,
    symbol_code: "clearsky_day",
    updated: "now",
    is_night: false,
    precipitation: { amount: 4, interval_hours: 1, kind: "snow" },
  }, Date.parse("2026-12-09T12:00:00Z"));
  assert.equal(dry.scene.precip, "none");
  assert.equal(snowActive(dry.scene, dry.temp, dry.precipitation), false);
  assert.equal(dry.condition, "Klart");
  assert.equal(domSurface(dry).data.frost, "true");
  assert.equal(frostAmount(0) > 0, true);
  assert.equal(frostAmount(-16), 1);
  assert.equal(snowActive(mapSymbolCode("clearsky_night", true), 0, null), false);
  const showers = [
    "snow",
    "snow_day",
    "snow_night",
    "snow_polartwilight",
    "snowshowers_day",
    "snowshowers_night",
    "snowshowers_polartwilight",
    "lightsnow",
    "lightsnow_day",
    "lightsnow_night",
    "lightsnowshowers_night",
    "heavysnow",
    "heavysnow_day",
    "heavysnowshowers_polartwilight",
    "sleet",
    "sleet_night",
    "sleetshowers_day",
    "lightsleetshowers_night",
    "heavysleet_polartwilight",
  ];
  for (const code of showers) {
    const scene = mapSymbolCode(code, undefined);
    assert.equal(snowActive(scene, 4, null), true, code);
    assert.equal(scene.precip === "snow" || scene.precip === "sleet", true, code);
  }
  const dryNight = mapSymbolCode("partlycloudy_night", true);
  assert.equal(snowActive(dryNight, -0.4, { amount: 0.2, interval_hours: 1 }), false);
  const raining = mapSymbolCode("rain_night", true);
  assert.equal(snowActive(raining, -0.4, { amount: 0.2, interval_hours: 1 }), true);
  assert.equal(snowActive(raining, -0.4, { amount: 0, interval_hours: 1 }), false);
  assert.equal(FROST_RIM_PX < 20, true);
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  assert.match(css, /--wim-rim:\s*12px/);
  assert.match(css, /data-frost="true"/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  assert.match(card, /visibilitychange/);
  assert.match(card, /IntersectionObserver/);
  assert.match(card, /animationPaused/);
  assert.match(card, /uFrost/);
  assert.match(card, /uFlakes/);
  assert.match(card, /uniform float uShower/);
  assert.match(card, /uShower: view\.shower \? 1 : 0/);
  assert.match(card, /float rainStreak\(/);
  assert.match(card, /snowField\(frag, time, amount, windX, windBoost, uShower\)/);
  assert.match(card, /18\.0 \* cellScale, 0\.6, 1\.1, 8\.0 \* speedK, 2\.5, 0\.60/);
  assert.match(card, /28\.0 \* cellScale, 0\.9, 1\.7, 15\.0 \* speedK, 4\.0, 0\.75/);
  assert.match(card, /40\.0 \* cellScale, 1\.4, 2\.8, 26\.0 \* speedK, 6\.0, 0\.90/);
  assert.match(card, /68\.0 \* cellScale, 2\.6, 4\.6, 42\.0 \* speedK, 9\.0, 1\.00/);
  assert.match(card, /float lean = clamp\(windX \* 1\.6, -1\.6, 1\.6\)/);
  assert.match(card, /float cellScale = 1\.0 \+ narrow \* 0\.18/);
  assert.match(card, /mix\(0\.4, 1\.0, smoothstep\(150\.0 \* px, 280\.0 \* px, frag\.x\)\)/);
  assert.match(card, /mix\(0\.698, 2\.094, h4\)/);
  assert.match(card, /float crystalDist\(/);
  assert.equal(card.includes("1.0 - smoothstep(radPx * 0.2, radPx, dist)"), false);
  assert.equal(card.includes("bokeh"), false);
  assert.match(card, /class="flake crystal"/);
  assert.match(card, /r="0\.8"/);
  assert.match(card, /r="1\.3"/);
  assert.match(card, /r="2\.2"/);
  assert.match(card, /snowField\(frag,/);
  assert.equal(card.includes("snowField(uv"), false);
  assert.match(css, /--wim-drift/);
  assert.match(css, /@keyframes wim-shower/);
  assert.match(css, /data-shower="true"/);
  assert.match(css, /data-shower="true"\] \.wim-svg \.precip-snow/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  const gl = readFileSync(new URL("./gl-quad.js", import.meta.url), "utf8");
  assert.match(gl, /"uShower"/);
  assert.match(gl, /uniform1f\(loc\.uShower/);
  assert.equal(card.includes("uv.x * 42.0"), false);
  assert.equal(card.includes("uv.x * 88.0"), false);
  assert.match(card, /uniform float uDpr/);
  assert.match(card, /vec2 sg = p \* vec2\(26\.0, 20\.0\)/);
  assert.match(card, /smoothstep\(0\.0, 0\.045, length\(sf\)\)/);
  assert.equal(card.includes("radiusCss"), false);
  assert.match(card, /float width = max\(1\.15 \* px, 1\.75\)/);
  assert.match(card, /r="0\.6"/);
  assert.match(card, /gate: gateLabel\(\)/);
  assert.match(card, /renderer: debug\.glRenderer/);
  assert.match(css, /\.wim-debug \{[^}]*max-width:\s*min\(18rem, 78%\)/s);
  assert.match(card, /function repaintNow/);
  assert.match(card, /receivedAt/);
  assert.equal(/shadertoy/i.test(card), false);
  assert.equal(/shadertoy/i.test(readFileSync(new URL("./gl-quad.js", import.meta.url), "utf8")), false);
});

test("hentetid er klokken da kortet tok svaret, ikke modellkjøringen", () => {
  const received = Date.parse("2026-12-09T22:05:00Z");
  const showers = JSON.parse(readFileSync(new URL("./fixtures/snow-showers-night.json", import.meta.url), "utf8"));
  const parsed = parseWeatherPayload({
    ...showers,
    source: {
      id: "met",
      fetched: "2026-12-09T21:28:10Z",
      location: { name: "qxloc", lat: 0, lon: 0 },
    },
  });
  assert.equal("source" in parsed.payload, false);
  assert.equal("fetched" in parsed.payload, false);
  const model = resolveWeather(parsed.payload, received, { receivedAt: received });
  assert.equal(model.scene.precip, "snow");
  assert.equal(model.condition, "Snø, natt");
  assert.equal(snowActive(model.scene, model.temp, model.precipitation), true);
  assert.equal(model.stale, false);
  assert.equal(model.updatedText, `Hentet ${formatTime(new Date(received).toISOString())}`);
  assert.equal(model.updatedText.includes("21:28") || model.updatedText.includes("22:28"), false);
  const position = JSON.parse(readFileSync(new URL("./fixtures/geo-snow.json", import.meta.url), "utf8"));
  const geo = resolveWeather(parseWeatherPayload(position).payload, received, { receivedAt: received });
  assert.equal(geo.scene.precip, "snow");
  assert.equal(geo.condition, "Snø, natt");
  assert.equal(snowActive(geo.scene, geo.temp, geo.precipitation), true);
  assert.equal(domSurface(geo).data.frost, "true");
  const stale = resolveWeather({
    temp: -3,
    symbol_code: "snowshowers_night",
    updated: "2026-11-01T09:10:00.000Z",
    is_night: true,
  }, received, { receivedAt: received });
  assert.equal(stale.stale, true);
  assert.equal(
    stale.updatedText,
    `Hentet ${formatTime(new Date(received).toISOString())} · varsel ${formatTime("2026-11-01T09:10:00.000Z")}`,
  );
  assert.equal(describeFreshness("2026-12-09T21:28:00Z", false, null), formatUpdatedSafe("2026-12-09T21:28:00Z"));
});

function formatUpdatedSafe(iso) {
  const time = formatTime(iso);
  return `Oppdatert ${time}`;
}

test("tekst mot scrim holder AA", () => {
  const pairs = [
    ["#191a2e", "#e8e6f4"],
    ["#575a72", "#e8e6f4"],
    ["#e8e9f3", "#161422"],
    ["#a4a8c0", "#161422"],
    ["#e8e9f3", "#2a2540"],
    ["#a4a8c0", "#2a2540"],
  ];
  for (const [fg, bg] of pairs) {
    assert.ok(contrast(fg, bg) >= 4.5, `${fg} på ${bg} er ${contrast(fg, bg).toFixed(2)}`);
  }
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
