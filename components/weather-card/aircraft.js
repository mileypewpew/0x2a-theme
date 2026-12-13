/**
 * Passerende fly på værkortet.
 * URL utledes av vær-src, samme sted som været. Ingen koordinater forlater denne modulen
 * og inn i DOM, logg eller feilsøkingslaget.
 * Kondensstripe fra CONTRAIL_ALT_M meter og opp.
 */

import { weatherQuery } from "./weather-place.js";

/** Kondensstripe tegnes fra denne høyden (meter) og opp. Under terskelen: ingen stripe. */
export const CONTRAIL_ALT_M = 8000;

export const AIRCRAFT_POLL_MS = 30_000;
export const DEFAULT_RADIUS_KM = 30;
const MAX_SPEED_KMH = 4500;
const EASE_MS = 700;

const SVG_NS = "http://www.w3.org/2000/svg";

function endpointFromWeather(src) {
  const raw = String(src ?? "");
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  const url = new URL(raw || "https://card.invalid/api/weather", absolute ? undefined : "https://card.invalid/dir/");
  let path = url.pathname;
  if (/\/weather\/?$/.test(path)) path = path.replace(/\/weather\/?$/, "/aircraft");
  else path = "/api/aircraft";
  const origin = absolute ? url.origin : "https://card.invalid";
  const built = new URL(path, `${origin}/`);
  return absolute ? built.toString() : `${built.pathname}${built.search}`;
}

/** Samme stedsspørring som været. Uten sted: bare stien, uten lat/lon. */
export function aircraftQuery(src, place) {
  return weatherQuery(endpointFromWeather(src), place);
}

export function readRadiusKm(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 500) return value;
  return DEFAULT_RADIUS_KM;
}

/** Piksler per kilometer. Nærmeste kant på kortet tilsvarer radius. Skalaen er lik i begge akser. */
export function kmToPx(radiusKm, width, height) {
  const radius = readRadiusKm(radiusKm);
  const half = Math.min(Math.max(width, 0), Math.max(height, 0)) / 2;
  return half / radius;
}

/** Øst/nord i kilometer → piksler. Nord er opp. Sentrum er valgt sted. */
export function projectKm(eastKm, northKm, radiusKm, width, height) {
  const scale = kmToPx(radiusKm, width, height);
  return {
    x: width / 2 + eastKm * scale,
    y: height / 2 - northKm * scale,
  };
}

/** Bearing 0 er nord, med klokka. Avstand 0 er sentrum. Avstand = radius treffer nærmeste kant. */
export function projectBearing(bearingDeg, distanceKm, radiusKm, width, height) {
  const rad = (Number(bearingDeg) * Math.PI) / 180;
  const distance = Number(distanceKm);
  const east = (Number.isFinite(distance) ? distance : 0) * Math.sin(rad);
  const north = (Number.isFinite(distance) ? distance : 0) * Math.cos(rad);
  return projectKm(east, north, radiusKm, width, height);
}

/** Enhetssteg på skjermen. x mot høyre, y mot ned. Samme vinkel som rotasjonen. */
export function screenStep(trackDeg) {
  const rad = (Number(trackDeg) * Math.PI) / 180;
  return { x: Math.sin(rad), y: -Math.cos(rad) };
}

/** Forflytning i kilometer. Track 0 er nord, 90 er øst. */
export function stepKm(trackDeg, gsKmh, hours) {
  const speed = typeof gsKmh === "number" && Number.isFinite(gsKmh) ? Math.max(0, Math.min(gsKmh, MAX_SPEED_KMH)) : 0;
  const span = typeof hours === "number" && Number.isFinite(hours) ? hours : 0;
  const km = speed * span;
  const rad = (Number(trackDeg) * Math.PI) / 180;
  return { eastKm: km * Math.sin(rad), northKm: km * Math.cos(rad) };
}

/** SVG-rotasjon med klokka, grader. 0 peker nesen opp (nord). */
export function trackRotation(trackDeg) {
  if (typeof trackDeg !== "number" || !Number.isFinite(trackDeg)) return 0;
  return ((trackDeg % 360) + 360) % 360;
}

export function hasContrail(altM) {
  return typeof altM === "number" && Number.isFinite(altM) && altM >= CONTRAIL_ALT_M;
}

export function isHelicopter(category) {
  return String(category || "").trim().toUpperCase() === "A7";
}

export function formatAltitudeMeters(altM) {
  if (typeof altM !== "number" || !Number.isFinite(altM)) return "";
  const rounded = Math.round(altM);
  const sign = rounded < 0 ? "−" : "";
  const digits = String(Math.abs(rounded));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${grouped} m`;
}

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}

export function formatAircraftLabel(callsign, altM) {
  const sign = cleanText(callsign, 12);
  const alt = formatAltitudeMeters(altM);
  if (sign && alt) return `${sign} · ${alt}`;
  return sign || alt;
}

function readSpeed(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, MAX_SPEED_KMH);
}

function readAlt(value) {
  if (value == null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < -500 || value > 40000) return null;
  return value;
}

function normalizeCraft(row) {
  if (!row || typeof row !== "object") return null;
  const hex = cleanText(row.hex, 12).toLowerCase();
  if (!/^[0-9a-z]+$/.test(hex)) return null;
  if (typeof row.bearing_deg !== "number" || !Number.isFinite(row.bearing_deg)) return null;
  if (typeof row.distance_km !== "number" || !Number.isFinite(row.distance_km)) return null;
  const bearingDeg = ((row.bearing_deg % 360) + 360) % 360;
  const distanceKm = Math.max(0, row.distance_km);
  const trackDeg = typeof row.track_deg === "number" && Number.isFinite(row.track_deg)
    ? ((row.track_deg % 360) + 360) % 360
    : bearingDeg;
  const rad = (bearingDeg * Math.PI) / 180;
  const altM = readAlt(row.alt_m);
  const callsign = cleanText(row.callsign, 12);
  const category = cleanText(row.category, 4).toUpperCase();
  return {
    hex,
    callsign,
    category,
    heli: isHelicopter(category),
    altM,
    label: formatAircraftLabel(callsign, altM),
    gsKmh: readSpeed(row.gs_kmh),
    trackDeg,
    eastKm: distanceKm * Math.sin(rad),
    northKm: distanceKm * Math.cos(rad),
  };
}

/**
 * Leser svaret. `center`, `lat`, `lon` og `source` kopieres ikke.
 * `stale: true`, feil form eller manglende liste blir et tomt lag hos kortet.
 */
export function parseAircraftPayload(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "invalid" };
  const radiusKm = readRadiusKm(data.radius_km);
  const attribution = cleanText(data.attribution, 80);
  if (data.stale === true) {
    return { stale: true, radiusKm, attribution, aircraft: [] };
  }
  if (!Array.isArray(data.aircraft)) return { error: "invalid" };
  const aircraft = [];
  const seen = new Set();
  for (const row of data.aircraft) {
    const craft = normalizeCraft(row);
    if (!craft || seen.has(craft.hex)) continue;
    seen.add(craft.hex);
    aircraft.push(craft);
  }
  return { stale: false, radiusKm, attribution, aircraft };
}

/** Posisjon etter siste fix, med myk overgang fra forrige punkt. Tiden er samme klokke som fixAt. */
export function positionAt(craft, now) {
  const elapsed = Math.max(0, Math.min(AIRCRAFT_POLL_MS, now - craft.fixAt));
  const moved = stepKm(craft.trackDeg, craft.gsKmh, elapsed / 3_600_000);
  const east = craft.eastKm + moved.eastKm;
  const north = craft.northKm + moved.northKm;
  if (!craft.ease || now >= craft.ease.until) return { east, north };
  const span = craft.ease.until - craft.ease.start;
  const t = span <= 0 ? 1 : (now - craft.ease.start) / span;
  const k = t * t * (3 - 2 * t);
  return {
    east: craft.ease.east + (east - craft.ease.east) * k,
    north: craft.ease.north + (north - craft.ease.north) * k,
  };
}

export function mergeFixes(previous, incoming, now, easeMs = EASE_MS) {
  const prevBy = new Map((previous || []).map((craft) => [craft.hex, craft]));
  return incoming.map((craft) => {
    const prev = prevBy.get(craft.hex);
    if (!prev) return { ...craft, fixAt: now };
    const current = positionAt(prev, now);
    return {
      ...craft,
      fixAt: now,
      ease: { east: current.east, north: current.north, start: now, until: now + easeMs },
    };
  });
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[ch]));
}

const PLANE_BODY = `<path d="M0-11.2 L1.05-8.2 L1.15-1.2 L10.6 2.4 L10.6 4.15 L1.2 1.55 L1.05 6.4 L4.15 8.35 L4.15 9.55 L0 8.2 L-4.15 9.55 L-4.15 8.35 L-1.05 6.4 L-1.2 1.55 L-10.6 4.15 L-10.6 2.4 L-1.15-1.2 L-1.05-8.2 Z"/>`;

const HELI_BODY = `<ellipse cx="0" cy="-1.6" rx="2.5" ry="4.4"/><path d="M-0.55 2.2 H0.55 V8.2 H-0.55 Z"/><g class="wim-rotor"><ellipse cx="0" cy="-1.6" rx="11.5" ry="0.55"/><ellipse cx="0" cy="-1.6" rx="0.55" ry="11.5"/></g><ellipse cx="0" cy="8.6" rx="2.1" ry="0.45"/>`;

function lightMarkup(kind, x, y) {
  const halo = kind === "strobe"
    ? `<circle class="wim-nav-well" r="3.15"/><circle r="1.85"/>`
    : `<circle r="2.3" opacity="0.4"/><circle r="1.15"/>`;
  return `<g class="wim-nav wim-nav-${kind}" transform="translate(${x} ${y})">${halo}</g>`;
}

const PLANE_LIGHTS = `${lightMarkup("left", -10.6, 3.3)}${lightMarkup("right", 10.6, 3.3)}${lightMarkup("strobe", 0, -14.2)}`;
const HELI_LIGHTS = `${lightMarkup("left", -3.4, -1.6)}${lightMarkup("right", 3.4, -1.6)}${lightMarkup("strobe", 2.4, -7.4)}`;

function contrailMarkup() {
  const parts = [];
  for (let i = 0; i < 8; i += 1) {
    const y = 9 + i * 6;
    const opacity = (0.55 * (1 - i / 8)).toFixed(3);
    parts.push(`<line class="wim-contrail" x1="0" y1="${y}" x2="0" y2="${(y + 5.2).toFixed(1)}" stroke-opacity="${opacity}"/>`);
  }
  return parts.join("");
}

/** Innhold i ett fly. Ingen koordinater, ingen bildlenker. */
export function craftInnerMarkup(craft) {
  const body = craft.heli ? HELI_BODY : PLANE_BODY;
  const lights = craft.heli ? HELI_LIGHTS : PLANE_LIGHTS;
  const trail = hasContrail(craft.altM) ? contrailMarkup() : "";
  const label = craft.label
    ? `<text class="wim-craft-label">${escapeXml(craft.label)}</text>`
    : "";
  return `<g class="wim-craft-body">${trail}${body}${lights}</g>${label}`;
}

export function craftSignature(craft) {
  return `${craft.heli ? "h" : "p"}|${craft.label}|${hasContrail(craft.altM) ? "1" : "0"}`;
}

export function aircraftDebugLines({ count = 0, status = "", attribution = "", showAttribution = false } = {}) {
  const safeCount = Number.isFinite(count) ? count : 0;
  const lines = [`fly ${safeCount}`, `flystatus ${status || "–"}`];
  const credit = cleanText(attribution, 80);
  if (showAttribution && credit) lines.push(`flydata ${credit}`);
  return lines.join("\n");
}

const STATUS_RANK = { "reduced-motion": 0, error: 1, stale: 2, hidden: 3, ok: 4 };

export function aircraftDebugSummary(entries) {
  const known = (entries || []).filter((entry) => entry && STATUS_RANK[entry.status] != null);
  if (known.length === 0) return { aircraftCount: 0, aircraftStatus: "ok" };
  let status = "ok";
  let count = 0;
  for (const entry of known) {
    if (STATUS_RANK[entry.status] < STATUS_RANK[status]) status = entry.status;
    count += entry.count || 0;
  }
  if (status === "reduced-motion" || status === "error" || status === "stale") count = 0;
  return { aircraftCount: count, aircraftStatus: status };
}

/**
 * Polling. Henter bare når fanen er synlig og redusert bevegelse er av.
 * Feil blir status. Ingenting skrives til konsollen.
 */
export function createAircraftPoller(options = {}) {
  const fetchImpl = options.fetchImpl || ((...args) => globalThis.fetch(...args));
  const documentRef = options.documentRef || globalThis.document;
  const matchMediaImpl = options.matchMediaImpl || globalThis.matchMedia.bind(globalThis);
  const setTimer = options.setTimer || ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer || ((id) => clearTimeout(id));
  const onStatus = options.onStatus || (() => {});
  const motionQuery = matchMediaImpl("(prefers-reduced-motion: reduce)");

  let url = "";
  let generation = 0;
  let timer = 0;
  let stopped = false;

  function reduced() {
    return Boolean(motionQuery?.matches);
  }

  function visible() {
    return documentRef?.visibilityState === "visible";
  }

  function visibleOk() {
    return visible() && !reduced();
  }

  function arm(gen) {
    clearTimer(timer);
    timer = setTimer(() => {
      if (stopped || gen !== generation) return;
      generation += 1;
      pull(generation);
    }, AIRCRAFT_POLL_MS);
  }

  async function pull(gen) {
    if (stopped || gen !== generation) return;
    if (!url) {
      onStatus({ status: "error", aircraft: [], attribution: "", keep: false, radiusKm: DEFAULT_RADIUS_KM });
      return;
    }
    if (!visibleOk()) {
      onStatus({
        status: reduced() ? "reduced-motion" : "hidden",
        aircraft: [],
        attribution: "",
        keep: !reduced(),
        radiusKm: null,
      });
      return;
    }
    arm(gen);
    let res;
    try {
      res = await fetchImpl(url, { method: "GET", credentials: "omit" });
    } catch {
      if (stopped || gen !== generation || !visibleOk()) return;
      onStatus({ status: "error", aircraft: [], attribution: "", keep: false, radiusKm: DEFAULT_RADIUS_KM });
      return;
    }
    if (stopped || gen !== generation || !visibleOk()) return;
    if (!res || !res.ok) {
      onStatus({ status: "error", aircraft: [], attribution: "", keep: false, radiusKm: DEFAULT_RADIUS_KM });
      return;
    }
    let body;
    try {
      body = await res.json();
    } catch {
      if (stopped || gen !== generation) return;
      onStatus({ status: "error", aircraft: [], attribution: "", keep: false, radiusKm: DEFAULT_RADIUS_KM });
      return;
    }
    if (stopped || gen !== generation || !visibleOk()) return;
    const parsed = parseAircraftPayload(body);
    if (parsed.error) {
      onStatus({ status: "error", aircraft: [], attribution: "", keep: false, radiusKm: DEFAULT_RADIUS_KM });
      return;
    }
    if (parsed.stale) {
      onStatus({
        status: "stale",
        aircraft: [],
        attribution: parsed.attribution,
        keep: false,
        radiusKm: parsed.radiusKm,
      });
      return;
    }
    onStatus({
      status: "ok",
      aircraft: parsed.aircraft,
      attribution: parsed.attribution,
      keep: false,
      radiusKm: parsed.radiusKm,
    });
  }

  function wake() {
    if (stopped) return Promise.resolve();
    generation += 1;
    clearTimer(timer);
    timer = 0;
    return pull(generation);
  }

  function onMotionChange() {
    wake();
  }

  function onVisibilityChange() {
    wake();
  }

  motionQuery?.addEventListener?.("change", onMotionChange);
  documentRef?.addEventListener?.("visibilitychange", onVisibilityChange);

  return {
    start(nextUrl) {
      if (stopped) return Promise.resolve();
      url = String(nextUrl || "");
      return wake();
    },
    stop() {
      stopped = true;
      generation += 1;
      clearTimer(timer);
      timer = 0;
      motionQuery?.removeEventListener?.("change", onMotionChange);
      documentRef?.removeEventListener?.("visibilitychange", onVisibilityChange);
    },
  };
}

export { SVG_NS };
