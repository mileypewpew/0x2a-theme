import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatDebugOverlay, resolveWeather, parseWeatherPayload } from "./weather-data.js";
import {
  PLACE_KEY,
  attributionText,
  clearPlace,
  formatCoord,
  geocodeMessage,
  geocodeQuery,
  geoMessage,
  hitText,
  normalizePlace,
  parseGeocode,
  readPlace,
  roundPlace,
  weatherQuery,
  writePlace,
} from "./weather-place.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    raw: data,
  };
}

const RAW_LAT = 60.39123456;
const RAW_LON = 5.32456789;

test("koordinater rundes til to desimaler før lagring og URL", () => {
  assert.deepEqual(roundPlace(RAW_LAT, RAW_LON), { lat: 60.39, lon: 5.32 });
  assert.equal(roundPlace(60.129, 10.004).lat, 60.13);
  assert.equal(roundPlace(0, -0).lat, 0);
  assert.equal(roundPlace(0, -0).lon, 0);
  assert.equal(roundPlace(91, 10), null);
  assert.equal(roundPlace(60, 181), null);
  assert.equal(roundPlace(Number.NaN, 10), null);
  assert.equal(roundPlace("60.39", 5.32), null);
  assert.equal(formatCoord(60.1), "60.1");
  assert.equal(formatCoord(10), "10");
  assert.equal(formatCoord(-5.3), "-5.3");

  const store = memory();
  const saved = writePlace(store, { lat: RAW_LAT, lon: RAW_LON, name: "Bergen" });
  assert.equal(saved.lat, 60.39);
  assert.equal(saved.lon, 5.32);
  const blob = store.raw.get(PLACE_KEY);
  assert.equal(blob.includes("60.39123456"), false);
  assert.equal(blob.includes("5.32456789"), false);
  assert.deepEqual(readPlace(store), { v: 1, lat: 60.39, lon: 5.32, name: "Bergen" });

  const poisoned = memory();
  poisoned.setItem(PLACE_KEY, JSON.stringify({ v: 1, lat: RAW_LAT, lon: RAW_LON, name: "Bergen" }));
  const read = readPlace(poisoned);
  assert.equal(read.lat, 60.39);
  assert.equal(read.lon, 5.32);
  const url = weatherQuery("https://wim.fm/api/weather", read);
  assert.equal(url, "https://wim.fm/api/weather?lat=60.39&lon=5.32");
  assert.equal(url.includes("name="), false);
  assert.equal(url.includes("60.39123456"), false);
  assert.equal(url.includes("5.32456789"), false);
});

test("værkallet får aldri name, og tilbakestilling fjerner lat/lon", () => {
  const src = "https://wim.fm/api/weather?loc=example&name=hemmelig";
  const url = weatherQuery(src, { lat: 60.004, lon: 10, name: "Examplefjell" });
  assert.equal(url.includes("name="), false);
  assert.equal(url.includes("loc="), false);
  assert.equal(url.includes("hemmelig"), false);
  assert.match(url, /^https:\/\/wim\.fm\/api\/weather\?lat=60&lon=10$/);
  assert.equal(weatherQuery(src, null), src);
  assert.equal(weatherQuery("fixtures/now.json", { lat: 60, lon: 10.5 }), "fixtures/now.json?lat=60&lon=10.5");
  const store = memory();
  writePlace(store, { lat: 60, lon: 10, name: "Examplefjell" });
  clearPlace(store);
  assert.equal(readPlace(store), null);
  assert.equal(store.raw.has(PLACE_KEY), false);
});

test("stedsvalg og posisjon får hver sin vær-URL", () => {
  const showers = weatherQuery("/api/weather", { lat: 60.1, lon: 10.2, name: "Teststed" });
  const position = weatherQuery("/api/weather", { lat: 59.91, lon: 10.75, name: "Min posisjon" });
  assert.equal(showers, "/api/weather?lat=60.1&lon=10.2");
  assert.equal(position, "/api/weather?lat=59.91&lon=10.75");
  assert.notEqual(showers, position);
  assert.equal(showers.includes("name="), false);
  assert.equal(position.includes("name="), false);
});

test("geokoding leser treff og viser all kreditering", () => {
  const raw = JSON.parse(readFileSync(new URL("./fixtures/geocode-1.0.json", import.meta.url), "utf8"));
  assert.equal(JSON.stringify(raw).includes("location"), false);
  const parsed = parseGeocode({
    ...raw,
    results: raw.results.map((row, index) => (index === 0 ? { ...row, note: "ikke-vis" } : row)),
    attribution: ["© Kartverket", "© OpenStreetMap contributors, ODbL"],
  });
  assert.equal(parsed.results.length, 6);
  assert.equal(JSON.stringify(parsed).includes("ikke-vis"), false);
  assert.equal(hitText(parsed.results[0]).includes(String(parsed.results[0].lat)), false);
  assert.equal(hitText(parsed.results[0]), "Examplefjell, Example kommune, Example fylke");
  assert.equal(attributionText(parsed.attribution), "© Kartverket\n© OpenStreetMap contributors, ODbL");
  assert.equal(parseGeocode({ contract: "geocode-1.0", results: [], attribution: [] }).results.length, 0);
  assert.equal(parseGeocode({ contract: "nope", results: [] }), null);
  const search = geocodeQuery("https://wim.fm/api/weather", "  Bergen  ", 8);
  assert.equal(search, "https://wim.fm/api/geocode?q=Bergen&limit=8");
  assert.equal(search.includes("name="), false);
  assert.equal(geocodeQuery("fixtures/now.json", "Examplefjell", 8), "/api/geocode?q=Examplefjell&limit=8");
  assert.equal(geocodeMessage(400, "invalid_query"), "Skriv minst to tegn.");
  assert.equal(geocodeMessage(429, "rate_limited").includes("For mange"), true);
  assert.equal(geocodeMessage(503, "unavailable"), "Stedsøk er ikke tilgjengelig.");
  assert.equal(geocodeMessage(0), "Stedsøk er ikke tilgjengelig.");
  assert.equal(geoMessage(1), "Posisjon er ikke tillatt.");
  assert.equal(geoMessage(3), "Posisjon tok for lang tid.");
});

test("feilsøkingslaget og DOM-teksten får ikke rå koordinater", () => {
  const place = normalizePlace({ lat: RAW_LAT, lon: RAW_LON, name: "Bergen" });
  const label = hitText({ name: place.name, context: "Vestland, Norge", lat: RAW_LAT });
  assert.equal(label.includes("60.39123456"), false);
  assert.equal(label.includes("60.39"), false);
  const payload = parseWeatherPayload({
    temp: 4.6,
    symbol_code: "partlycloudy_day",
    updated: "now",
    is_night: false,
    source: { location: { name: null, lat: place.lat, lon: place.lon } },
  });
  const model = resolveWeather(payload.payload, Date.parse("2026-12-07T12:00:00Z"));
  const overlay = formatDebugOverlay(model, { mode: "webgl", reason: "", fps: 60, precision: "highp" });
  assert.equal(overlay.includes("source"), false);
  assert.equal(overlay.includes("60.39"), false);
  assert.equal(overlay.includes(String(RAW_LAT)), false);
  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  const placeSrc = readFileSync(new URL("./weather-place.js", import.meta.url), "utf8");
  assert.match(card, /weatherQuery\(src, place\)/);
  assert.match(card, /no-location-picker/);
  assert.match(placeSrc, /textContent = hitText\(hit\)/);
  assert.equal(placeSrc.includes('addEventListener("input"'), false);
  assert.equal(placeSrc.includes("addEventListener('input'"), false);
  assert.match(placeSrc, /aria-label", "Velg sted"/);
  assert.match(placeSrc, /className = "wim-gear"/);
  assert.match(placeSrc, /viewBox="0 0 24 24"/);
  assert.match(placeSrc, /fill="currentColor"/);
  assert.match(placeSrc, /fill-rule="evenodd"/);
  assert.match(placeSrc, /opacity="0\.62"/);
  assert.match(placeSrc, /<circle cx="12" cy="12" r="3\.2" fill="currentColor"/);
  assert.equal(placeSrc.includes("M12 8.2a3.8"), false);
  assert.equal(placeSrc.includes("M12 22.4"), false);
  assert.match(placeSrc, /Tilbakestill/);
  assert.match(placeSrc, /Bruk min posisjon/);
});

function fencedBlocks(markdown) {
  const blocks = [];
  let current = null;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) {
      if (current) {
        blocks.push(current.join("\n"));
        current = null;
      } else {
        current = [];
      }
      continue;
    }
    if (current) current.push(line);
  }
  return blocks;
}

function blockLines(block) {
  return block.split("\n").map((line) => line.trim()).filter(Boolean);
}

test("relative importer i runtime-filene står i kopilista", () => {
  const readme = readFileSync(new URL("./README.md", import.meta.url), "utf8");
  const blocks = fencedBlocks(readme).map(blockLines);
  const runtime = blocks.find((list) => list.includes("SHA256SUMS") && list.every((line) => /^[\w.-]+$/.test(line)));
  const vendor = blocks.find((list) => list.includes("vendor/0x2a-theme@<hex>/") && list.includes("SHA256SUMS"));
  assert.ok(runtime);
  assert.ok(vendor);
  for (const name of runtime) assert.ok(vendor.includes(name), `vendortreet mangler ${name}`);
  assert.ok(runtime.includes("weather-place.js"));
  const sums = readFileSync(new URL("./SHA256SUMS", import.meta.url), "utf8");
  const bench = readFileSync(new URL("./bench.js", import.meta.url), "utf8");
  const measured = [...bench.matchAll(/fileSize\("([^"]+)"\)/g)].map((match) => match[1]);
  assert.deepEqual(measured.slice().sort(), runtime.filter((name) => name !== "SHA256SUMS").slice().sort());
  const specRe = /(?:from|import)\s*\(?\s*["'](\.\/[^"']+)["']/g;
  for (const name of runtime) {
    if (name === "SHA256SUMS") continue;
    assert.match(sums, new RegExp(`  ${name.replace(".", "\\.")}$`, "m"));
    if (!name.endsWith(".js") && !name.endsWith(".css")) continue;
    const src = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    for (const match of src.matchAll(specRe)) {
      const spec = match[1].slice(2);
      assert.ok(runtime.includes(spec), `${name} importerer ${spec}, som ikke er i runtime-lista`);
    }
  }
});
