import assert from "node:assert/strict";
import test from "node:test";
import {
  STALE_AFTER_MS,
  applyTemperature,
  formatTempC,
  isStale,
  mapSymbolCode,
  parseWeatherPayload,
  payloadFromFields,
  resolveWeather,
  sceneLabel,
  sunPair,
  tempCssVars,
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
    wind: { speed: 3 },
    source: { location: { slug: "secret" } },
  });
  assert.equal("wind" in extra.payload, false);
  assert.equal("source" in extra.payload, false);
});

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
