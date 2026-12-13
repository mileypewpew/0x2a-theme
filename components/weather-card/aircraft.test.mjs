import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  AIRCRAFT_POLL_MS,
  CONTRAIL_ALT_M,
  aircraftDebugLines,
  aircraftDebugSummary,
  aircraftQuery,
  craftInnerMarkup,
  createAircraftPoller,
  formatAircraftLabel,
  hasContrail,
  isHelicopter,
  mergeFixes,
  parseAircraftPayload,
  positionAt,
  projectBearing,
  projectKm,
  screenStep,
  stepKm,
  trackRotation,
} from "./aircraft.js";
import { weatherQuery } from "./weather-place.js";

const FIXTURE_COORDS = ["0.0418", "0.1562", "-0.0721", "0.4219", "-0.1733"];

function fakeClock() {
  let now = 0;
  const queue = [];
  let seq = 1;
  return {
    setTimer(fn, ms) {
      const id = seq++;
      queue.push({ id, fn, at: now + ms });
      return id;
    },
    clearTimer(id) {
      const index = queue.findIndex((item) => item.id === id);
      if (index >= 0) queue.splice(index, 1);
    },
    tick(ms) {
      now += ms;
      const due = queue.filter((item) => item.at <= now).sort((a, b) => a.at - b.at);
      for (const item of due) {
        const index = queue.findIndex((entry) => entry.id === item.id);
        if (index < 0) continue;
        queue.splice(index, 1);
        item.fn();
      }
    },
  };
}

function fakeDoc(state) {
  const listeners = new Set();
  return {
    get visibilityState() {
      return state.value;
    },
    addEventListener(type, fn) {
      if (type === "visibilitychange") listeners.add(fn);
    },
    removeEventListener(_type, fn) {
      listeners.delete(fn);
    },
    emit() {
      for (const fn of listeners) fn();
    },
  };
}

function fakeMedia(state) {
  const listeners = new Set();
  return {
    get matches() {
      return state.value;
    },
    addEventListener(type, fn) {
      if (type === "change") listeners.add(fn);
    },
    removeEventListener(_type, fn) {
      listeners.delete(fn);
    },
    emit() {
      for (const fn of listeners) fn();
    },
  };
}

async function flush() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

function sampleCraft(overrides = {}) {
  return {
    hex: "f00011",
    callsign: "DEMO101",
    type: "X100",
    category: "A3",
    lat: 0.4219,
    lon: -0.1733,
    distance_km: 12,
    bearing_deg: 0,
    track_deg: 90,
    alt_m: 11300,
    gs_kmh: 800,
    ...overrides,
  };
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`);
}

test("posisjon: bearing og avstand gir x og y", () => {
  const center = projectBearing(0, 0, 30, 100, 100);
  near(center.x, 50);
  near(center.y, 50);

  const north = projectBearing(0, 30, 30, 100, 100);
  near(north.x, 50);
  near(north.y, 0);

  const east = projectBearing(90, 30, 30, 100, 100);
  near(east.x, 100);
  near(east.y, 50);

  const south = projectBearing(180, 30, 30, 100, 100);
  near(south.x, 50);
  near(south.y, 100);

  const west = projectBearing(270, 30, 30, 100, 100);
  near(west.x, 0);
  near(west.y, 50);

  const half = projectBearing(0, 15, 30, 200, 100);
  near(half.x, 100);
  near(half.y, 25);

  const wide = projectBearing(90, 30, 30, 200, 100);
  near(wide.x, 150);
  near(wide.y, 50);
  assert.ok(wide.x < 200);

  const origin = projectKm(0, 0, 30, 200, 100);
  const movedEast = projectKm(10, 0, 30, 200, 100);
  const movedNorth = projectKm(0, 10, 30, 200, 100);
  assert.ok(movedEast.x > origin.x);
  assert.equal(movedEast.y, origin.y);
  assert.equal(movedNorth.x, origin.x);
  assert.ok(movedNorth.y < origin.y);
});

test("kurs: track_deg gir rotasjon og bevegelsesretning", () => {
  assert.equal(trackRotation(0), 0);
  assert.equal(trackRotation(90), 90);
  assert.equal(trackRotation(360), 0);
  assert.equal(trackRotation(-90), 270);

  const north = screenStep(0);
  const east = screenStep(90);
  const south = screenStep(180);
  const west = screenStep(270);
  assert.ok(Math.abs(north.x) < 1e-12 && north.y < 0);
  assert.ok(east.x > 0 && Math.abs(east.y) < 1e-12);
  assert.ok(Math.abs(south.x) < 1e-12 && south.y > 0);
  assert.ok(west.x < 0 && Math.abs(west.y) < 1e-12);

  const hour = stepKm(90, 3600, 1);
  assert.ok(Math.abs(hour.eastKm - 3600) < 1e-6);
  assert.ok(Math.abs(hour.northKm) < 1e-6);
  const climb = stepKm(0, 3600, 1);
  assert.ok(Math.abs(climb.northKm - 3600) < 1e-6);
  assert.ok(Math.abs(climb.eastKm) < 1e-6);

  const craft = {
    eastKm: 0,
    northKm: 0,
    trackDeg: 90,
    gsKmh: 3600,
    fixAt: 0,
  };
  const at = positionAt(craft, 1000);
  assert.ok(Math.abs(at.east - 1) < 1e-9);
  assert.ok(Math.abs(at.north) < 1e-9);
  const before = projectKm(0, 0, 30, 200, 100);
  const after = projectKm(at.east, at.north, 30, 200, 100);
  assert.ok(after.x > before.x);
  assert.equal(after.y, before.y);
  assert.equal(trackRotation(craft.trackDeg), 90);

  const hover = positionAt({ ...craft, trackDeg: 45, gsKmh: 0 }, 10_000);
  assert.equal(hover.east, 0);
  assert.equal(hover.north, 0);
});

test("kondensstripe fra 8000 m, etikett med kallesignal og høyde", () => {
  assert.equal(CONTRAIL_ALT_M, 8000);
  assert.equal(hasContrail(8000), true);
  assert.equal(hasContrail(11300), true);
  assert.equal(hasContrail(7999), false);
  assert.equal(hasContrail(null), false);
  assert.equal(hasContrail(undefined), false);
  assert.equal(formatAircraftLabel("DEMO101", 11300), "DEMO101 · 11 300 m");
  assert.equal(formatAircraftLabel("ROTOR7", 280), "ROTOR7 · 280 m");
  assert.equal(formatAircraftLabel("DEMO101", null), "DEMO101");
  assert.equal(formatAircraftLabel("", 400), "400 m");
  assert.equal(isHelicopter("A7"), true);
  assert.equal(isHelicopter("a7"), true);
  assert.equal(isHelicopter("A3"), false);
  assert.equal(isHelicopter("B6"), false);
  assert.equal(AIRCRAFT_POLL_MS, 30_000);

  const readme = readFileSync(new URL("./README.md", import.meta.url), "utf8");
  const changelog = readFileSync(new URL("../../CHANGELOG.md", import.meta.url), "utf8");
  assert.match(readme, /8 000 m/);
  assert.match(readme, /CONTRAIL_ALT_M/);
  assert.match(changelog, /8 000 m/);
});

test("svaret kopierer ikke koordinater, center eller source", () => {
  const raw = JSON.parse(readFileSync(new URL("./fixtures/aircraft.json", import.meta.url), "utf8"));
  assert.equal(raw.center.lat, 0);
  assert.equal(raw.center.lon, 0);
  assert.equal(JSON.stringify(raw).includes("location"), false);
  for (const craft of raw.aircraft) {
    assert.match(craft.callsign, /^(DEMO|ROTOR|TEST)/);
    assert.match(craft.hex, /^f000/);
  }

  const parsed = parseAircraftPayload({
    ...raw,
    source: { location: "lekkasje", lat: 0.4219, lon: -0.1733 },
    aircraft: [
      ...raw.aircraft,
      sampleCraft({ hex: "f00013", callsign: "TEST22", category: "B6", bearing_deg: 180, distance_km: 5, alt_m: null }),
      sampleCraft({ hex: "f00011", callsign: "DEMO-DUPE" }),
      { hex: "", callsign: "DROP", bearing_deg: 10, distance_km: 1, track_deg: 10 },
    ],
  });
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.stale, false);
  assert.equal(parsed.radiusKm, 30);
  assert.equal(parsed.attribution, "Eksempelkilde");
  assert.deepEqual(parsed.aircraft.map((craft) => craft.callsign), ["DEMO101", "ROTOR7", "TEST22"]);
  assert.equal(parsed.aircraft[1].heli, true);
  assert.equal(parsed.aircraft[0].heli, false);
  assert.equal(parsed.aircraft[2].heli, false);
  assert.equal(parsed.aircraft[2].altM, null);
  const blob = JSON.stringify(parsed);
  for (const token of [...FIXTURE_COORDS, "lekkasje", "skjult-kilde", "location", "f00011"]) {
    if (token === "f00011") {
      assert.equal(parsed.aircraft[0].hex, "f00011");
      continue;
    }
    assert.equal(blob.includes(token), false, token);
  }
  assert.equal(Object.hasOwn(parsed, "center"), false);
  assert.equal(Object.hasOwn(parsed, "source"), false);
  for (const craft of parsed.aircraft) {
    assert.equal(Object.hasOwn(craft, "lat"), false);
    assert.equal(Object.hasOwn(craft, "lon"), false);
    const markup = craftInnerMarkup(craft);
    assert.equal(/<image/i.test(markup), false);
    assert.equal(/https?:/i.test(markup), false);
    for (const token of FIXTURE_COORDS) assert.equal(markup.includes(token), false, token);
    assert.equal(markup.includes(craft.hex), false);
  }
  assert.match(craftInnerMarkup(parsed.aircraft[0]), /DEMO101 · 11 300 m/);
  assert.match(craftInnerMarkup(parsed.aircraft[0]), /wim-contrail/);
  assert.equal(craftInnerMarkup(parsed.aircraft[1]).includes("wim-contrail"), false);
  assert.match(craftInnerMarkup(parsed.aircraft[1]), /wim-rotor/);
  assert.equal(craftInnerMarkup(parsed.aircraft[0]).includes("wim-rotor"), false);

  const stale = parseAircraftPayload({ ...raw, stale: true });
  assert.equal(stale.stale, true);
  assert.equal(stale.aircraft.length, 0);
  assert.equal(parseAircraftPayload(null).error, "invalid");
  assert.equal(parseAircraftPayload({ aircraft: "nei" }).error, "invalid");
  assert.equal(parseAircraftPayload({ radius_km: 30, stale: false, aircraft: [] }).aircraft.length, 0);
});

test("fly-URL følger været og valgt sted", () => {
  const place = { lat: 1.234, lon: 2, name: "Examplefjell" };
  const weather = weatherQuery("https://wim.fm/api/weather", place);
  const aircraft = aircraftQuery("https://wim.fm/api/weather", place);
  assert.equal(aircraft, "https://wim.fm/api/aircraft?lat=1.23&lon=2");
  assert.equal(new URL(aircraft).search, new URL(weather).search);
  assert.equal(aircraftQuery("https://wim.fm/api/weather/", null), "https://wim.fm/api/aircraft");
  assert.equal(aircraftQuery("fixtures/now.json", null), "/api/aircraft");
  assert.equal(aircraftQuery("fixtures/now.json", { lat: 1, lon: 2 }), "/api/aircraft?lat=1&lon=2");
  assert.equal(aircraft.includes("Examplefjell"), false);
  assert.equal(aircraftQuery("https://wim.fm/api/weather?foo=1", { lat: 1, lon: 2 }).includes("foo"), false);
});

test("feilsøking viser antall og status, ikke koordinater", () => {
  const shown = aircraftDebugLines({
    count: 2,
    status: "ok",
    attribution: "Eksempelkilde",
    showAttribution: false,
  });
  assert.equal(shown, "fly 2\nflystatus ok");
  const hiddenCredit = aircraftDebugLines({
    count: 0,
    status: "ok",
    attribution: "Eksempelkilde",
    showAttribution: true,
  });
  assert.match(hiddenCredit, /flydata Eksempelkilde/);
  assert.equal(hiddenCredit.includes("0.0418"), false);
  assert.equal(aircraftDebugSummary([]).aircraftStatus, "ok");
  assert.deepEqual(
    aircraftDebugSummary([{ status: "ok", count: 2 }]),
    { aircraftCount: 2, aircraftStatus: "ok" },
  );
  assert.deepEqual(
    aircraftDebugSummary([{ status: "reduced-motion", count: 4 }]),
    { aircraftCount: 0, aircraftStatus: "reduced-motion" },
  );
  assert.deepEqual(
    aircraftDebugSummary([{ status: "error", count: 3 }, { status: "ok", count: 2 }]),
    { aircraftCount: 0, aircraftStatus: "error" },
  );
  assert.equal(aircraftDebugSummary([{ status: "hidden", count: 2 }]).aircraftStatus, "hidden");
});

test("reduced-motion: ingen fly og ingen fetch", async () => {
  const errors = [];
  const orig = console.error;
  console.error = (...args) => errors.push(args);
  try {
    const calls = [];
    const state = { value: true };
    const media = fakeMedia(state);
    const doc = fakeDoc({ value: "visible" });
    const clock = fakeClock();
    const seen = [];
    const poller = createAircraftPoller({
      documentRef: doc,
      matchMediaImpl: () => media,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return { ok: true, json: async () => ({ aircraft: [], radius_km: 30, stale: false }) };
      },
      onStatus: (update) => seen.push(update),
    });
    await poller.start("https://example.test/api/aircraft");
    clock.tick(60_000);
    await flush();
    assert.equal(calls.length, 0);
    assert.equal(seen.at(-1).status, "reduced-motion");
    assert.deepEqual(seen.at(-1).aircraft, []);
    state.value = false;
    media.emit();
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(seen.at(-1).status, "ok");
    state.value = true;
    media.emit();
    await flush();
    clock.tick(60_000);
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(seen.at(-1).status, "reduced-motion");
    assert.deepEqual(seen.at(-1).aircraft, []);
    poller.stop();
    assert.equal(errors.length, 0);
  } finally {
    console.error = orig;
  }
});

test("synlighetspolling: fake timers, ingen fetch når hidden", async () => {
  const errors = [];
  const orig = console.error;
  console.error = (...args) => errors.push(args);
  try {
    const calls = [];
    const vis = { value: "hidden" };
    const doc = fakeDoc(vis);
    const media = fakeMedia({ value: false });
    const clock = fakeClock();
    const seen = [];
    const payload = {
      radius_km: 30,
      stale: false,
      attribution: "Eksempelkilde",
      center: { lat: 0.4219, lon: -0.1733 },
      source: { location: "lekkasje" },
      aircraft: [sampleCraft()],
    };
    const poller = createAircraftPoller({
      documentRef: doc,
      matchMediaImpl: () => media,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return { ok: true, json: async () => payload };
      },
      onStatus: (update) => seen.push(update),
    });
    await poller.start("https://example.test/api/aircraft");
    clock.tick(90_000);
    await flush();
    assert.equal(calls.length, 0);
    assert.equal(seen.at(-1).status, "hidden");

    vis.value = "visible";
    doc.emit();
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.method, "GET");
    assert.equal(calls[0].init.credentials, "omit");
    assert.equal(calls[0].init.headers, undefined);
    assert.equal(seen.at(-1).status, "ok");
    assert.equal(seen.at(-1).aircraft.length, 1);
    assert.equal(seen.at(-1).aircraft[0].callsign, "DEMO101");
    const blob = JSON.stringify(seen.at(-1));
    for (const token of ["0.4219", "-0.1733", "lekkasje", "location"]) {
      assert.equal(blob.includes(token), false, token);
    }

    clock.tick(29_999);
    assert.equal(calls.length, 1);
    clock.tick(1);
    await flush();
    assert.equal(calls.length, 2);

    vis.value = "hidden";
    doc.emit();
    await flush();
    clock.tick(90_000);
    await flush();
    assert.equal(calls.length, 2);
    assert.equal(seen.at(-1).status, "hidden");
    assert.equal(seen.at(-1).keep, true);

    vis.value = "visible";
    doc.emit();
    await flush();
    assert.equal(calls.length, 3);
    poller.stop();
    clock.tick(90_000);
    await flush();
    assert.equal(calls.length, 3);
    assert.equal(errors.length, 0);
  } finally {
    console.error = orig;
  }
});

test("stale, http-feil og ugyldig JSON tømmer laget uten console.error", async () => {
  const errors = [];
  const orig = console.error;
  console.error = (...args) => errors.push(args);
  try {
    const cases = [
      {
        name: "stale",
        respond: async () => ({
          ok: true,
          json: async () => ({
            stale: true,
            attribution: "Eksempelkilde",
            radius_km: 30,
            center: { lat: 0.4219, lon: -0.1733 },
            aircraft: [sampleCraft()],
          }),
        }),
        status: "stale",
        attribution: "Eksempelkilde",
      },
      {
        name: "404",
        respond: async () => ({ ok: false, status: 404, json: async () => ({ error: "missing" }) }),
        status: "error",
        attribution: "",
      },
      {
        name: "500",
        respond: async () => ({ ok: false, status: 500, json: async () => { throw new Error("nei"); } }),
        status: "error",
        attribution: "",
      },
      {
        name: "nett",
        respond: async () => { throw new Error("nett"); },
        status: "error",
        attribution: "",
      },
      {
        name: "json",
        respond: async () => ({ ok: true, json: async () => { throw new SyntaxError("json"); } }),
        status: "error",
        attribution: "",
      },
      {
        name: "form",
        respond: async () => ({ ok: true, json: async () => ({ aircraft: { lat: 0.4219 } }) }),
        status: "error",
        attribution: "",
      },
    ];
    for (const item of cases) {
      const seen = [];
      const poller = createAircraftPoller({
        documentRef: fakeDoc({ value: "visible" }),
        matchMediaImpl: () => fakeMedia({ value: false }),
        setTimer: () => 1,
        clearTimer: () => {},
        fetchImpl: item.respond,
        onStatus: (update) => seen.push(update),
      });
      await poller.start("https://example.test/api/aircraft");
      assert.equal(seen.at(-1).status, item.status, item.name);
      assert.deepEqual(seen.at(-1).aircraft, [], item.name);
      assert.equal(seen.at(-1).keep, false, item.name);
      assert.equal(seen.at(-1).attribution, item.attribution, item.name);
      const blob = JSON.stringify(seen.at(-1));
      assert.equal(blob.includes("0.4219"), false, item.name);
      poller.stop();
    }
    assert.equal(errors.length, 0);
  } finally {
    console.error = orig;
  }
});

test("ny fix glir fra forrige punkt, og kortet kobler fra polleren", () => {
  const prev = [{
    hex: "f00011",
    eastKm: 0,
    northKm: 0,
    trackDeg: 90,
    gsKmh: 0,
    fixAt: 0,
    label: "DEMO101",
    altM: 1000,
    heli: false,
  }];
  const incoming = [{
    hex: "f00011",
    eastKm: 10,
    northKm: 0,
    trackDeg: 90,
    gsKmh: 0,
    label: "DEMO101",
    altM: 1000,
    heli: false,
  }];
  const merged = mergeFixes(prev, incoming, 1000);
  const start = positionAt(merged[0], 1000);
  const end = positionAt(merged[0], 1700);
  assert.ok(Math.abs(start.east) < 1e-9);
  assert.ok(Math.abs(end.east - 10) < 1e-6);

  const card = readFileSync(new URL("./wim-weather-card.js", import.meta.url), "utf8");
  assert.match(card, /createAircraftPoller/);
  assert.match(card, /aircraftQuery/);
  assert.match(card, /aircraftPoller\?\.stop\(\)/);
  assert.match(card, /visibilityState !== "visible"/);
  assert.match(card, /aircraftDebugLines/);
  assert.match(card, /aircraftCount/);
  assert.match(card, /aircraftStatus/);
  const css = readFileSync(new URL("./wim-weather-card.css", import.meta.url), "utf8");
  assert.match(css, /\.wim-aircraft/);
  assert.match(css, /wim-nav-left/);
  assert.match(css, /wim-nav-right/);
  assert.match(css, /wim-nav-strobe/);
  assert.equal(/backdrop-filter/i.test(card), false);
  assert.equal(/backdrop-filter/i.test(css), false);
  assert.equal(/console\./.test(readFileSync(new URL("./aircraft.js", import.meta.url), "utf8")), false);
});
