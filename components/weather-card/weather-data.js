/**
 * Ren datamodul for værkortet. Ingen DOM, ingen nettverk.
 * symbol_code følger MET. is_night er sannheten for dag og natt
 * når feltet er en bool. Suffikset brukes ellers, og til skumring.
 */

export const STALE_AFTER_MS = 90 * 60 * 1000;

const TIME_SUFFIX = /_(day|night|polartwilight)$/;

const VISUAL_NB = {
  sun: "Klart",
  moon: "Klart",
  "fair-day": "Lettskyet",
  "fair-night": "Lettskyet",
  "partly-cloudy-day": "Delvis skyet",
  "partly-cloudy-night": "Delvis skyet",
  cloudy: "Skyet",
  fog: "Tåke",
  "light-rain": "Lett regn",
  rain: "Regn",
  "heavy-rain": "Kraftig regn",
  sleet: "Sludd",
  "light-snow": "Lett snø",
  snow: "Snø",
  "heavy-snow": "Kraftig snø",
  thunder: "Torden",
};

function precipLevelFromPrefix(core) {
  if (core.startsWith("light")) return 1;
  if (core.startsWith("heavy")) return 3;
  return 2;
}

function pickVisual(period, cloudiness, precip, precipLevel, thunder, fog) {
  if (fog && precip === "none") return "fog";
  if (precip === "rain") return { 1: "light-rain", 3: "heavy-rain" }[precipLevel] || "rain";
  if (precip === "snow") return { 1: "light-snow", 3: "heavy-snow" }[precipLevel] || "snow";
  if (precip === "sleet") return "sleet";
  if (thunder) return "thunder";
  if (period === "night") return { 0: "moon", 1: "fair-night", 2: "partly-cloudy-night" }[cloudiness] || "cloudy";
  return { 0: "sun", 1: "fair-day", 2: "partly-cloudy-day" }[cloudiness] || "cloudy";
}

/**
 * @param {string} symbolCode
 * @param {boolean | undefined} isNight sann når API-et sier natt
 */
export function mapSymbolCode(symbolCode, isNight) {
  const raw = String(symbolCode || "").trim().toLowerCase();
  let suffixPeriod = "day";
  let base = raw;
  const match = raw.match(TIME_SUFFIX);
  if (match) {
    suffixPeriod = match[1] === "night" ? "night" : match[1] === "polartwilight" ? "twilight" : "day";
    base = raw.slice(0, -match[0].length);
  }
  const period =
    typeof isNight === "boolean"
      ? isNight
        ? "night"
        : suffixPeriod === "twilight"
          ? "twilight"
          : "day"
      : suffixPeriod;

  const thunder = /andthunder$/.test(base);
  const stem = base.replace(/andthunder$/, "");
  const shower = /showers$/.test(stem);
  const core = stem.replace(/showers$/, "");

  let fog = false;
  let precip = "none";
  let precipLevel = 0;
  let cloudiness = 3;

  if (core === "clearsky") cloudiness = 0;
  else if (core === "fair") cloudiness = 1;
  else if (core === "partlycloudy") cloudiness = 2;
  else if (core === "cloudy") cloudiness = 3;
  else if (core === "fog") {
    fog = true;
    cloudiness = 2;
  } else if (core.includes("sleet")) {
    precip = "sleet";
    precipLevel = precipLevelFromPrefix(core);
    cloudiness = shower ? 2 : 3;
  } else if (core.includes("snow")) {
    precip = "snow";
    precipLevel = precipLevelFromPrefix(core);
    cloudiness = shower ? 2 : 3;
  } else if (core.includes("rain")) {
    precip = "rain";
    precipLevel = precipLevelFromPrefix(core);
    cloudiness = shower ? 2 : 3;
  }

  const visual = pickVisual(period, cloudiness, precip, precipLevel, thunder, fog);
  return {
    visual,
    isNight: period === "night",
    period,
    cloudiness,
    precip,
    precipLevel,
    thunder,
    fog,
    shower,
  };
}

/**
 * Måne om natten, sol om dag og skumring.
 * Én funksjon, så perioden kan byttes ut, for eksempel fra solhøyde.
 */
export function skyDisc(period) {
  return period === "night" ? "moon" : "sun";
}

/**
 * Bredde på frostranden i CSS-piksler. Mindre enn kortets 20 px padding,
 * så rimen ligger utenfor teksten.
 */
export const FROST_RIM_PX = 12;

/**
 * Snøflak når symbolet allerede er snø eller sludd, eller når det faller
 * noe og temperaturen er under 0 °C. Et tørt symbol får ikke nedbør.
 */
export function snowActive(scene, tempC, precipitation) {
  if (!scene) return false;
  if (scene.precip === "snow" || scene.precip === "sleet") return true;
  const temp = Number(tempC);
  if (!Number.isFinite(temp) || temp >= 0 || scene.precip === "none") return false;
  const rate = mmPerHour(precipitation);
  if (rate == null) return scene.precipLevel > 0;
  return rate > 0;
}

/** 0 over frysepunktet. Ved 0 °C og kaldere, svakest ved null og mettet rundt −16 °C. */
export function frostAmount(tempC) {
  const temp = Number(tempC);
  if (!Number.isFinite(temp) || temp > 0) return 0;
  const cold = Math.min(16, -temp);
  return Math.round((0.42 + (cold / 16) * 0.58) * 1000) / 1000;
}

/** Regn ved frost vises som sludd eller snø. Snø fra symbolet blir stående. */
export function applyTemperature(scene, tempC) {
  const temp = Number(tempC);
  if (!Number.isFinite(temp) || scene.precip !== "rain" || temp > 0) return scene;
  const precip = temp <= -2 ? "snow" : "sleet";
  const visual = pickVisual(scene.period, scene.cloudiness, precip, scene.precipLevel, scene.thunder, scene.fog);
  return { ...scene, precip, visual };
}

export function sceneLabel(scene) {
  const base = VISUAL_NB[scene.visual] || "Vær";
  let label = scene.thunder && scene.precip !== "none" ? `${base} og torden` : base;
  if (scene.period === "night") label = `${label}, natt`;
  else if (scene.period === "twilight") label = `${label}, skumring`;
  return label;
}

export function formatTempC(tempC) {
  const rounded = Math.round(Number(tempC) * 10) / 10;
  if (!Number.isFinite(rounded)) return "";
  const abs = Math.abs(rounded).toFixed(1).replace(".", ",");
  if (Object.is(rounded, -0) || rounded === 0) return "0,0 °C";
  return `${rounded < 0 ? "−" : ""}${abs} °C`;
}

/** Klokke i nettleserens lokale sone. Ingen stedsnavn. */
export function formatTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "";
  return hour && minute ? `${hour}:${minute}` : "";
}

export function formatUpdated(iso, stale) {
  const time = formatTime(iso);
  if (!time) return "";
  return `${stale ? "Sist oppdatert" : "Oppdatert"} ${time}`;
}

/**
 * Klokken i bunnen. Uten hentetidspunkt er `updated` teksten, som før.
 * Med hentetidspunkt er det når kortet tok svaret i bruk, ikke modellkjøringen.
 * Er modellen eldre enn 90 minutter, står varselets tid i tillegg.
 */
export function describeFreshness(updated, stale, receivedAt) {
  if (Number.isFinite(receivedAt)) {
    const fetched = formatTime(new Date(receivedAt).toISOString());
    if (fetched) {
      if (stale && updated && updated !== "now") {
        const forecast = formatTime(updated);
        if (forecast) return `Hentet ${fetched} · varsel ${forecast}`;
      }
      return `Hentet ${fetched}`;
    }
  }
  if (!updated || updated === "now") return "";
  return formatUpdated(updated, stale);
}

export function isStale(updated, now = Date.now()) {
  if (!updated || updated === "now") return false;
  const then = Date.parse(updated);
  return Number.isFinite(then) && now - then > STALE_AFTER_MS;
}

/** Varm himmel over null, kald under. Mix 0 ved 0 °C, 1 ved +25 eller −20. */
export function tempCssVars(tempC) {
  const temp = Number(tempC);
  if (!Number.isFinite(temp)) return { hue: "210", mix: "0.000" };
  const hue = temp >= 0 ? "32" : "210";
  const mix = temp >= 0 ? Math.min(1, temp / 25) : Math.min(1, -temp / 20);
  return { hue, mix: mix.toFixed(3) };
}

const PRECIP_KINDS = new Set(["rain", "sleet", "snow"]);

function asObject(value) {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}

function finiteOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Hele `wind` er borte uten endelig `speed`. Feil type på gust/from blir null. */
export function readWind(value) {
  const wind = asObject(value);
  if (!wind) return null;
  const speed = finiteOrNull(wind.speed);
  if (speed == null) return null;
  return {
    speed,
    gust: wind.gust == null ? null : finiteOrNull(wind.gust),
    from: wind.from == null ? null : finiteOrNull(wind.from),
  };
}

/** Hele `precipitation` er borte uten endelig `amount`. `kind` utenfor rain/sleet/snow blir null. */
export function readPrecipitation(value) {
  const precip = asObject(value);
  if (!precip) return null;
  const amount = finiteOrNull(precip.amount);
  if (amount == null) return null;
  const hours = precip.interval_hours;
  return {
    amount,
    interval_hours: hours === 1 || hours === 6 ? hours : null,
    kind: PRECIP_KINDS.has(precip.kind) ? precip.kind : null,
  };
}

/** Utelatt felt blir stående. null og feil type blir null. Prosent klemmes til 0–100. */
export function readHumidity(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const number = finiteOrNull(value);
  if (number == null) return null;
  return Math.min(100, Math.max(0, number));
}

/** mm i intervallet, omregnet til mm per time. Uten 1 eller 6 brukes mengden som den er. */
export function mmPerHour(precipitation) {
  if (!precipitation || !Number.isFinite(precipitation.amount)) return null;
  const amount = Math.max(0, precipitation.amount);
  if (precipitation.interval_hours === 6) return amount / 6;
  return amount;
}

function withPrecip(scene, precip) {
  const visual = pickVisual(scene.period, scene.cloudiness, precip, scene.precipLevel, scene.thunder, scene.fog);
  return { ...scene, precip, visual };
}

/**
 * `kind` kan justere typen, men snø blir ikke regn, og et tørt symbol får ikke nedbør.
 * Varmt regn blir ikke snø. Frostregelen står når kind mangler.
 */
export function applyKind(scene, tempC, precipitation) {
  if (!precipitation || precipitation.kind == null || scene.precip === "none") return scene;
  if (scene.precip === "snow" || scene.precip === precipitation.kind) return scene;
  const temp = Number(tempC);
  if (!Number.isFinite(temp) || temp > 1 || precipitation.kind === "rain") return scene;
  if (scene.precip === "sleet" && precipitation.kind === "snow" && temp <= -2) return withPrecip(scene, "snow");
  if (scene.precip === "rain" && temp <= 1) {
    return withPrecip(scene, precipitation.kind === "snow" && temp <= -2 ? "snow" : "sleet");
  }
  return scene;
}

const PHASE_KEY = /^[a-z][a-z_]{0,31}$/;
const DEG = Math.PI / 180;

function inRange(value, min, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

/**
 * Valgfritt `moon`. Ett felt utenfor intervallet gjør hele objektet fraværende.
 * phase 0–360, illumination 0–1, age_days 0–31, azimuth 0–360,
 * elevation −90–90, limb og north −360–360. phase_key er en kort kode.
 * Ukjente felt, også sted, kopieres ikke.
 */
export function readMoon(value) {
  const moon = asObject(value);
  if (!moon) return null;
  if (!inRange(moon.phase, 0, 360)) return null;
  if (!inRange(moon.illumination, 0, 1)) return null;
  if (typeof moon.phase_key !== "string" || !PHASE_KEY.test(moon.phase_key)) return null;
  if (!inRange(moon.age_days, 0, 31)) return null;
  if (!inRange(moon.azimuth, 0, 360)) return null;
  if (!inRange(moon.elevation, -90, 90)) return null;
  if (!inRange(moon.limb, -360, 360)) return null;
  if (!inRange(moon.north, -360, 360)) return null;
  return {
    phase: moon.phase,
    illumination: moon.illumination,
    phase_key: moon.phase_key,
    age_days: moon.age_days,
    azimuth: moon.azimuth,
    elevation: moon.elevation,
    limb: moon.limb,
    north: moon.north,
  };
}

/**
 * Månen ligger lenger til høyre enn sola, unna den tette tekstscrimen,
 * og innenfor glasskanten. y er fra bunnen. Høyden følger sola.
 */
export function moonPlacement(azimuth, elevation) {
  const x01 = Math.min(0.87, Math.max(0.7, 0.76 + Math.sin(azimuth * DEG) * 0.12));
  const yLift = Math.min(70, Math.max(0, elevation)) / 70;
  return { x01, yFromBottom: 0.1 + yLift * 0.76 };
}

/** Jordskinn bare ved tynn sigd. 1 ved nymåne, 0 fra omtrent en tredjedels belysning. */
export function moonEarthshine(illumination) {
  if (typeof illumination !== "number" || !Number.isFinite(illumination)) return 0;
  return Math.min(1, Math.max(0, (0.34 - illumination) / 0.34));
}

export function moonUp(moon) {
  return Boolean(moon) && moon.elevation >= 0;
}

/**
 * Lys fra høyre, deretter rotert. limb er mot klokka fra rett opp:
 * 0 opp, positiv mot venstre, negativ mot høyre. x mot høyre, y opp.
 * Urotert lysrand peker til høyre, som er −90°. Skjermvinkelen med klokka
 * er derfor −(limb + 90). Her roteres prøvepunktet den andre veien.
 * Punktet er i enhetssirkelen. Andelen som er sann, er illumination.
 */
export function moonLitAt(moon, x, y) {
  const rot = (-moon.limb - 90) * DEG;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const lx = x * c - y * s;
  const ly = x * s + y * c;
  const k = 1 - 2 * moon.illumination;
  const edge = Math.sqrt(Math.max(0, 1 - ly * ly));
  return lx > k * edge;
}

/**
 * SVG-grader med klokka. Positiv rotate() er med klokka fordi y peker ned.
 * shade legger urotert lys-fra-høyre på limb. surface legger teksturens
 * nord, som peker opp før rotasjon, på north.
 */
export function moonTurns(moon) {
  return {
    shade: -moon.limb - 90,
    surface: -moon.north,
  };
}

/** Mørk del, tegnet med lys fra høyre. y peker ned, som i SVG. */
export function moonUnlitPolygon(radius, illumination, steps = 16) {
  const lit = Math.min(1, Math.max(0, illumination));
  const k = 1 - 2 * lit;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = Math.PI / 2 + (Math.PI * i) / steps;
    pts.push([radius * Math.cos(a), radius * Math.sin(a)]);
  }
  for (let i = 0; i <= steps; i += 1) {
    const b = -Math.PI / 2 + (Math.PI * i) / steps;
    pts.push([radius * k * Math.cos(b), radius * Math.sin(b)]);
  }
  return pts;
}

export function moonShadePath(radius, illumination, steps = 14) {
  const pts = moonUnlitPolygon(radius, illumination, steps);
  let d = "";
  for (let i = 0; i < pts.length; i += 1) {
    d += `${i ? "L" : "M"}${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)}`;
  }
  return `${d}Z`;
}

const MOON_MARIA = [
  [-0.12, 0.18, 0.36, 0.24],
  [0.22, -0.14, 0.22, 0.15],
  [-0.26, -0.18, 0.16, 0.12],
];
const MOON_CRATERS = [
  [0.32, 0.28, 0.12],
  [-0.22, 0.16, 0.09],
  [0.04, -0.34, 0.08],
  [-0.3, -0.12, 0.07],
];

function moonFace(r, mariaClass) {
  const sw = (r * 0.055).toFixed(2);
  const maria = MOON_MARIA.map(([x, y, rx, ry]) =>
    `<ellipse class="${mariaClass}" cx="${(x * r).toFixed(2)}" cy="${(-y * r).toFixed(2)}" rx="${(rx * r).toFixed(2)}" ry="${(ry * r).toFixed(2)}"></ellipse>`,
  ).join("");
  const craters = MOON_CRATERS.map(([x, y, rad]) =>
    `<circle class="moon-crater" cx="${(x * r).toFixed(2)}" cy="${(-y * r).toFixed(2)}" r="${(rad * r).toFixed(2)}" stroke-width="${sw}"></circle>`,
  ).join("");
  return maria + craters;
}

/** Indre SVG for en levende måne. Rotasjonen kommer fra moonTurns. */
export function moonDiscMarkup(radius, moon) {
  const turn = moonTurns(moon);
  const tex = turn.surface.toFixed(2);
  const shade = turn.shade.toFixed(2);
  const earth = moonEarthshine(moon.illumination);
  const spread = 0.06 * Math.min(1, 4 * moon.illumination * (1 - moon.illumination));
  const umbra = moon.illumination >= 0.985 ? "" : [-1, 0, 1].map((n) => {
    const lit = Math.min(1, Math.max(0, moon.illumination + n * spread * 0.5));
    return `<path class="moon-umbra" d="${moonShadePath(radius, lit, 12)}"></path>`;
  }).join("");
  const earthDisc = earth > 0.02
    ? `<path class="moon-earth" opacity="${(0.75 * earth).toFixed(2)}" d="${moonShadePath(radius, moon.illumination, 12)}"></path>`
    : "";
  const earthFace = earth > 0.02
    ? `<g class="moon-earth-face" opacity="${(0.45 * earth).toFixed(2)}" transform="rotate(${tex})">${moonFace(radius, "moon-earth-maria")}</g>`
    : "";
  const glow = (radius * 1.34).toFixed(2);
  return `<circle class="moon-glow" r="${glow}"></circle><circle class="moon-base" r="${radius.toFixed(2)}"></circle><g transform="rotate(${tex})">${moonFace(radius, "moon-maria")}</g><g transform="rotate(${shade})">${umbra}${earthDisc}</g>${earthFace}`;
}

/** Lett dis bare over 90 % og bare når symbolet ikke allerede er tåke. */
export function hazeAmount(humidity, fog) {
  if (fog || typeof humidity !== "number" || !Number.isFinite(humidity) || humidity < 90) return 0;
  return Math.min(1, (humidity - 90) / 10);
}

/**
 * Vind fra grader: 0 er nord, med klokka. Skjermen lener seg dit vinden blåser.
 * Uten vind er alle ledd 0, som dagens loddrette fall. Fart klemmes til 20 m/s.
 */
export function windMotion(wind) {
  const still = { has: false, x: 0, boost: 0, gust: 0, lean: 0 };
  if (!wind || !Number.isFinite(wind.speed)) return still;
  const speed = Math.min(Math.max(wind.speed, 0), 20);
  const strength = Math.min(1, speed / 18);
  let x = 0;
  let down = strength * 0.25;
  if (Number.isFinite(wind.from)) {
    const rad = (wind.from * Math.PI) / 180;
    x = -Math.sin(rad) * strength;
    down = Math.max(0, Math.cos(rad)) * strength;
  }
  let gust = 0;
  if (Number.isFinite(wind.gust)) gust = Math.min(0.25, Math.max(0, wind.gust - speed) / 12);
  const lean = Math.round(Math.max(-18, Math.min(18, x * 18)) * 10) / 10;
  const zero = (value) => (value === 0 ? 0 : value);
  return {
    has: true,
    x: zero(Math.max(-1, Math.min(1, x))),
    boost: zero(Math.min(1, down)),
    gust: zero(gust),
    lean: zero(lean),
    speed,
    from: Number.isFinite(wind.from) ? wind.from : null,
  };
}

export function resolveWeather(payload, now = Date.now(), options = {}) {
  const temp = Number(payload.temp);
  const hasNight = typeof payload.is_night === "boolean";
  let scene = mapSymbolCode(payload.symbol_code, hasNight ? payload.is_night : undefined);
  scene = applyTemperature(scene, temp);
  const precipitation = payload.precipitation ?? null;
  scene = applyKind(scene, temp, precipitation);
  const updated = typeof payload.updated === "string" ? payload.updated : "";
  const useNow = updated === "now";
  const stale = useNow ? false : isStale(updated, now);
  const receivedAt = Number.isFinite(options.receivedAt) ? options.receivedAt : null;
  const clockIso = useNow ? new Date(now).toISOString() : updated;
  let updatedText = "";
  if (receivedAt != null) updatedText = describeFreshness(updated, stale, receivedAt);
  else if (clockIso) updatedText = formatUpdated(clockIso, stale);
  const motion = windMotion(payload.wind ?? null);
  return {
    scene,
    symbolCode: typeof payload.symbol_code === "string" ? payload.symbol_code : "",
    temp,
    tempText: formatTempC(temp),
    condition: sceneLabel(scene),
    stale,
    updatedText,
    cssVars: tempCssVars(temp),
    sun: sunPair(payload),
    moon: payload.moon ?? null,
    wind: motion.has ? motion : null,
    precipitation: precipitation
      ? { ...precipitation, mmh: mmPerHour(precipitation) }
      : null,
    haze: hazeAmount(payload.humidity, scene.fog),
  };
}

/** Tekst, data-attributter og CSS-variabler som kortet får skrive. Ingen sted. */
export function domSurface(model) {
  return {
    texts: [model.tempText, model.condition, model.updatedText],
    data: {
      period: model.scene.period,
      cloudiness: String(model.scene.cloudiness),
      precip: model.scene.precip,
      level: String(model.scene.precipLevel),
      fog: model.scene.fog ? "true" : "false",
      thunder: model.scene.thunder ? "true" : "false",
      shower: model.scene.shower ? "true" : "false",
      frost: frostAmount(model.temp) > 0 ? "true" : "false",
      status: model.stale ? "stale" : "ok",
    },
    css: {
      "--temp-hue": model.cssVars.hue,
      "--temp-mix": model.cssVars.mix,
      "--wim-lean": model.wind ? `${model.wind.lean}deg` : "0deg",
    },
  };
}

export function parseWeatherPayload(data) {
  if (!data || typeof data !== "object") return { error: "invalid" };
  if (data.error) return { error: String(data.error) };
  if (typeof data.temp !== "number" || !Number.isFinite(data.temp)) return { error: "invalid" };
  if (typeof data.symbol_code !== "string" || data.symbol_code.trim() === "") return { error: "invalid" };
  const payload = {
    temp: data.temp,
    symbol_code: data.symbol_code.trim(),
    updated: typeof data.updated === "string" ? data.updated : "",
  };
  if (typeof data.is_night === "boolean") payload.is_night = data.is_night;
  const azimuth = readOptionalNumber(data.sun_azimuth);
  const elevation = readOptionalNumber(data.sun_elevation);
  if (azimuth !== undefined) payload.sun_azimuth = azimuth;
  if (elevation !== undefined) payload.sun_elevation = elevation;
  const wind = readWind(data.wind);
  if (wind) payload.wind = wind;
  const precipitation = readPrecipitation(data.precipitation);
  if (precipitation) payload.precipitation = precipitation;
  if ("humidity" in data) payload.humidity = readHumidity(data.humidity);
  const moon = readMoon(data.moon);
  if (moon) payload.moon = moon;
  return { payload };
}

/** Fraværende felt blir stående. Feil type blir null, ikke en hard feil. */
function readOptionalNumber(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

/** Felt som feilsøkingslaget får vise. Ingenting fra `source`. */
export function debugFacts(model) {
  const scene = model?.scene;
  const wind = model?.wind;
  const precip = model?.precipitation;
  const sun = model?.sun;
  const moon = model?.moon;
  return {
    symbol_code: typeof model?.symbolCode === "string" ? model.symbolCode : "",
    is_night: Boolean(scene?.isNight),
    sun_elevation: sun && Number.isFinite(sun.elevation) ? sun.elevation : null,
    moon_phase: moon && Number.isFinite(moon.phase) ? moon.phase : null,
    moon_illumination: moon && Number.isFinite(moon.illumination) ? moon.illumination : null,
    moon_elevation: moon && Number.isFinite(moon.elevation) ? moon.elevation : null,
    wind_speed: wind && Number.isFinite(wind.speed) ? wind.speed : null,
    wind_from: wind && Number.isFinite(wind.from) ? wind.from : null,
    precip_amount: precip && Number.isFinite(precip.amount) ? precip.amount : null,
    precip_interval_hours: precip ? precip.interval_hours ?? null : null,
    precip_kind: precip?.kind ?? null,
  };
}

function debugMode(mode) {
  if (mode === "webgl") return "shader";
  if (mode === "svg") return "svg";
  if (mode === "off") return "av";
  return mode || "–";
}

function debugNum(value) {
  return value == null ? "–" : String(value);
}

function debugMeasure(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "–";
  const rounded = Math.round(n * 100) / 100;
  return String(rounded);
}

function debugText(value, max = 72) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "–";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Deler i fotlinjen. ` · ` er et bruddsted, ikke en del av frasen.
 * Første del står alene. De neste får skilletegnet foran seg.
 */
export function metaItems(parts) {
  const items = [];
  for (const part of parts) {
    if (!part) continue;
    for (const piece of String(part).split(" · ")) {
      if (piece) items.push(piece);
    }
  }
  return items;
}

/** Tekst til feilsøkingslaget. Bare kjente felt, aldri `source`. */
export function formatDebugOverlay(model, status = {}) {
  const facts = debugFacts(model);
  const fps = Number.isFinite(status.fps) ? status.fps.toFixed(1) : "–";
  const lines = [
    `modus ${debugMode(status.mode)}`,
    `grunn ${status.reason || "–"}`,
    `fps ${fps}`,
    `presisjon ${status.precision || "–"}`,
    `symbol_code ${facts.symbol_code || "–"}`,
    `is_night ${facts.is_night ? "true" : "false"}`,
    `sun_elevation ${debugNum(facts.sun_elevation)}`,
    `wind.speed ${debugNum(facts.wind_speed)}`,
    `wind.from ${debugNum(facts.wind_from)}`,
    `precipitation.amount ${debugNum(facts.precip_amount)}`,
    `precipitation.interval_hours ${debugNum(facts.precip_interval_hours)}`,
    `precipitation.kind ${facts.precip_kind || "–"}`,
  ];
  if (model?.moon) {
    lines.push(
      `moon.phase ${debugNum(facts.moon_phase)}`,
      `moon.illumination ${debugNum(facts.moon_illumination)}`,
      `moon.elevation ${debugNum(facts.moon_elevation)}`,
    );
  }
  if ("dpr" in status) lines.push(`dpr ${debugMeasure(status.dpr)}`);
  if ("innerWidth" in status) lines.push(`innerWidth ${debugMeasure(status.innerWidth)}`);
  if ("root" in status) lines.push(`font ${debugText(status.root, 16)}`);
  if ("webgl" in status) lines.push(`webgl ${debugText(status.webgl, 8)}`);
  if ("renderer" in status) lines.push(`renderer ${debugText(status.renderer)}`);
  if ("canvas" in status) lines.push(`canvas ${debugText(status.canvas, 24)}`);
  if ("gate" in status) lines.push(`fps-gate ${debugText(status.gate, 16)}`);
  return lines.join("\n");
}

/** Begge må være endelige tall. Ellers brukes den faste solplasseringen. */
export function sunPair(payload) {
  const azimuth = payload?.sun_azimuth;
  const elevation = payload?.sun_elevation;
  if (typeof azimuth === "number" && Number.isFinite(azimuth)
    && typeof elevation === "number" && Number.isFinite(elevation)) {
    return { azimuth, elevation };
  }
  return null;
}

/** Felt fra attributter. updated="now" holder demoen fersk. */
export function payloadFromFields({ symbolCode, temp, isNight, updated, sunAzimuth, sunElevation }) {
  if (symbolCode == null && temp == null) return null;
  const data = {
    temp: Number(temp),
    symbol_code: symbolCode ?? "",
    updated: updated == null ? "now" : updated,
  };
  if (isNight === true || isNight === "true") data.is_night = true;
  else if (isNight === false || isNight === "false") data.is_night = false;
  if (sunAzimuth != null && sunAzimuth !== "") data.sun_azimuth = Number(sunAzimuth);
  if (sunElevation != null && sunElevation !== "") data.sun_elevation = Number(sunElevation);
  return parseWeatherPayload(data);
}
