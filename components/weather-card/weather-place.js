/**
 * Stedvalg for værkortet. Avrunding skjer før lagring og før URL.
 * Serveren får bare lat og lon. Navnet vises på kortet og lagres lokalt.
 */

export const PLACE_KEY = "wim-weather-place.v1";

const listeners = new Set();

function emit(place) {
  for (const fn of listeners) fn(place);
}

export function subscribePlace(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function roundPlace(lat, lon) {
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const rlat = Number(lat.toFixed(2));
  const rlon = Number(lon.toFixed(2));
  return {
    lat: rlat === 0 ? 0 : rlat,
    lon: rlon === 0 ? 0 : rlon,
  };
}

export function formatCoord(value) {
  const rounded = roundPlace(value, 0);
  if (!rounded) return "";
  const text = rounded.lat.toFixed(2).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return text === "-0" ? "0" : text;
}

export function normalizeQuery(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function queryLength(value) {
  return [...normalizeQuery(value)].length;
}

function cleanName(value, fallback) {
  const name = String(value ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
  return name || fallback;
}

export function normalizePlace(value) {
  const point = roundPlace(value?.lat, value?.lon);
  if (!point) return null;
  return {
    v: 1,
    lat: point.lat,
    lon: point.lon,
    name: cleanName(value?.name, "Valgt sted"),
  };
}

export function readPlace(storage) {
  let raw;
  try {
    raw = storage?.getItem(PLACE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || data.v !== 1) return null;
    return normalizePlace(data);
  } catch {
    return null;
  }
}

export function writePlace(storage, value) {
  const place = normalizePlace(value);
  if (!place) return null;
  try {
    storage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    return null;
  }
  emit(place);
  return place;
}

export function clearPlace(storage) {
  try {
    storage.removeItem(PLACE_KEY);
  } catch {
    /* lagring kan være stengt */
  }
  emit(null);
}

function withBase(src) {
  const raw = String(src ?? "");
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  const url = new URL(raw || "https://card.invalid/api/weather", absolute ? undefined : "https://card.invalid/dir/");
  return { raw, absolute, url };
}

/** Vær-URL med avrundet lat/lon. Ingen name, q, label eller loc. Uten sted: src urørt. */
export function weatherQuery(src, place) {
  const raw = String(src ?? "");
  if (!place) return raw;
  const point = roundPlace(place.lat, place.lon);
  if (!point || raw === "") return raw;
  const { absolute, url } = withBase(raw);
  for (const key of ["name", "q", "label", "loc", "lat", "lon"]) url.searchParams.delete(key);
  url.searchParams.set("lat", formatCoord(point.lat));
  url.searchParams.set("lon", formatCoord(point.lon));
  if (absolute) return url.toString();
  const path = `${url.pathname}${url.search}${url.hash}`.replace(/^\/dir\//, "");
  return path;
}

export function geocodeQuery(weatherSrc, query, limit = 8) {
  const q = normalizeQuery(query);
  const cap = Math.min(8, Math.max(1, Number(limit) || 8));
  const { absolute, url: weather } = withBase(weatherSrc || "https://card.invalid/api/weather");
  let path = weather.pathname;
  if (/\/weather\/?$/.test(path)) path = path.replace(/\/weather\/?$/, "/geocode");
  else path = "/api/geocode";
  const origin = absolute ? weather.origin : "https://card.invalid";
  const url = new URL(path, `${origin}/`);
  url.searchParams.set("q", q);
  url.searchParams.set("limit", String(cap));
  if (!absolute) return `${url.pathname}${url.search}`;
  return url.toString();
}

export function parseGeocode(data) {
  if (!data || typeof data !== "object" || data.contract !== "geocode-1.0") return null;
  if (!Array.isArray(data.results)) return null;
  const results = [];
  for (const row of data.results) {
    if (!row || typeof row !== "object") continue;
    if (typeof row.name !== "string" || typeof row.context !== "string") continue;
    const point = roundPlace(row.lat, row.lon);
    if (!point) continue;
    if (row.source !== "kartverket" && row.source !== "nominatim") continue;
    const item = {
      name: cleanName(row.name, ""),
      context: row.context.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 160),
      lat: point.lat,
      lon: point.lon,
      source: row.source,
    };
    if (!item.name) continue;
    if (typeof row.type === "string" && row.type.trim()) {
      item.type = row.type.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
    }
    results.push(item);
    if (results.length === 8) break;
  }
  const attribution = Array.isArray(data.attribution)
    ? data.attribution
      .filter((item) => typeof item === "string" && item.trim() !== "")
      .map((item) => item.replace(/[\u0000-\u001f]/g, "").trim())
    : [];
  return { results, attribution };
}

export function hitText(hit) {
  const name = cleanName(hit?.name, "");
  const context = String(hit?.context ?? "").trim();
  return context ? `${name}, ${context}` : name;
}

export function attributionText(list) {
  if (!Array.isArray(list)) return "";
  return list.filter((item) => typeof item === "string" && item.trim()).join("\n");
}

export function geocodeMessage(status, error) {
  if (status === 400 && error === "invalid_query") return "Skriv minst to tegn.";
  if (status === 400) return "Søket kunne ikke sendes.";
  if (status === 429) return "For mange søk. Vent litt og prøv igjen.";
  return "Stedsøk er ikke tilgjengelig.";
}

export function geoMessage(code) {
  if (code === 1) return "Posisjon er ikke tillatt.";
  if (code === 2) return "Posisjon er ikke tilgjengelig.";
  if (code === 3) return "Posisjon tok for lang tid.";
  return "Posisjon er ikke tilgjengelig.";
}

const GEAR_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" opacity="0.62" d="M11.18 3.4Q10.7 3.4 10.63 2.92L10.36 1.15Q10.29 0.68 10.77 0.68L13.23 0.68Q13.71 0.68 13.64 1.15L13.37 2.92Q13.3 3.4 12.82 3.4ZM15.59 4.14Q15.17 3.9 15.35 3.45L16 1.79Q16.18 1.34 16.59 1.58L18.73 2.81Q19.14 3.05 18.84 3.43L17.73 4.83Q17.43 5.2 17.01 4.96ZM19.04 6.99Q18.8 6.57 19.17 6.27L20.57 5.16Q20.95 4.86 21.19 5.27L22.42 7.41Q22.66 7.82 22.21 8L20.55 8.65Q20.1 8.83 19.86 8.41ZM20.6 11.18Q20.6 10.7 21.08 10.63L22.85 10.36Q23.32 10.29 23.32 10.77L23.32 13.23Q23.32 13.71 22.85 13.64L21.08 13.37Q20.6 13.3 20.6 12.82ZM19.86 15.59Q20.1 15.17 20.55 15.35L22.21 16Q22.66 16.18 22.42 16.59L21.19 18.73Q20.95 19.14 20.57 18.84L19.17 17.73Q18.8 17.43 19.04 17.01ZM17.01 19.04Q17.43 18.8 17.73 19.17L18.84 20.57Q19.14 20.95 18.73 21.19L16.59 22.42Q16.18 22.66 16 22.21L15.35 20.55Q15.17 20.1 15.59 19.86ZM12.82 20.6Q13.3 20.6 13.37 21.08L13.64 22.85Q13.71 23.32 13.23 23.32L10.77 23.32Q10.29 23.32 10.36 22.85L10.63 21.08Q10.7 20.6 11.18 20.6ZM8.41 19.86Q8.83 20.1 8.65 20.55L8 22.21Q7.82 22.66 7.41 22.42L5.27 21.19Q4.86 20.95 5.16 20.57L6.27 19.17Q6.57 18.8 6.99 19.04ZM4.96 17.01Q5.2 17.43 4.83 17.73L3.43 18.84Q3.05 19.14 2.81 18.73L1.58 16.59Q1.34 16.18 1.79 16L3.45 15.35Q3.9 15.17 4.14 15.59ZM3.4 12.82Q3.4 13.3 2.92 13.37L1.15 13.64Q0.68 13.71 0.68 13.23L0.68 10.77Q0.68 10.29 1.15 10.36L2.92 10.63Q3.4 10.7 3.4 11.18ZM4.14 8.41Q3.9 8.83 3.45 8.65L1.79 8Q1.34 7.82 1.58 7.41L2.81 5.27Q3.05 4.86 3.43 5.16L4.83 6.27Q5.2 6.57 4.96 6.99ZM6.99 4.96Q6.57 5.2 6.27 4.83L5.16 3.43Q4.86 3.05 5.27 2.81L7.41 1.58Q7.82 1.34 8 1.79L8.65 3.45Q8.83 3.9 8.41 4.14Z"/><path fill="currentColor" fill-rule="evenodd" d="M12 2.8A9.2 9.2 0 1 1 12 21.2A9.2 9.2 0 1 1 12 2.8ZM12 5.8A6.2 6.2 0 1 0 12 18.2A6.2 6.2 0 1 0 12 5.8Z"/><path fill="currentColor" d="M12.25 9.85Q13.15 9.85 13.15 8.95L13.15 6.05Q13.15 5.15 12.25 5.15L11.75 5.15Q10.85 5.15 10.85 6.05L10.85 8.95Q10.85 9.85 11.75 9.85ZM13.74 13.29Q13.29 14.07 14.07 14.52L16.58 15.97Q17.36 16.42 17.81 15.64L18.06 15.21Q18.51 14.43 17.73 13.98L15.22 12.53Q14.44 12.08 13.99 12.86ZM10.01 12.86Q9.56 12.08 8.78 12.53L6.27 13.98Q5.49 14.43 5.94 15.21L6.19 15.64Q6.64 16.42 7.42 15.97L9.93 14.52Q10.71 14.07 10.26 13.29Z"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/></svg>`;

let placeSeq = 0;

function safeStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/**
 * Tannhjul og panel. Lager ingenting når kalleren ikke monterer.
 * onChange kalles ikke her; lagring varsler subscribePlace.
 */
export function mountPlaceControls(host, options = {}) {
  const storage = safeStorage(options.storage);
  const fetchFn = options.fetchImpl || globalThis.fetch.bind(globalThis);
  const geo = options.geolocation || globalThis.navigator?.geolocation;
  const weatherSrc = options.weatherSrc || (() => "");
  const panelId = `wim-place-${++placeSeq}`;
  const gear = document.createElement("button");
  gear.type = "button";
  gear.className = "wim-gear";
  gear.setAttribute("aria-label", "Velg sted");
  gear.setAttribute("aria-expanded", "false");
  gear.setAttribute("aria-controls", panelId);
  gear.innerHTML = GEAR_SVG;

  const panel = document.createElement("div");
  panel.id = panelId;
  panel.className = "wim-place-panel";
  panel.hidden = true;
  panel.innerHTML = `
    <p class="wim-place-current"></p>
    <button type="button" class="wim-place-geo">Bruk min posisjon</button>
    <form class="wim-place-form">
      <label class="wim-place-field">Sted
        <input class="wim-place-q" type="search" name="q" autocomplete="off" enterkeyhint="search" spellcheck="false">
      </label>
      <button type="submit">Søk</button>
    </form>
    <p class="wim-place-msg" role="status"></p>
    <div class="wim-place-hits"></div>
    <p class="wim-place-credit"></p>
    <button type="button" class="wim-place-reset">Tilbakestill</button>
  `;
  host.append(gear, panel);

  const current = panel.querySelector(".wim-place-current");
  const form = panel.querySelector(".wim-place-form");
  const input = panel.querySelector(".wim-place-q");
  const message = panel.querySelector(".wim-place-msg");
  const hits = panel.querySelector(".wim-place-hits");
  const credit = panel.querySelector(".wim-place-credit");
  const geoButton = panel.querySelector(".wim-place-geo");
  const resetButton = panel.querySelector(".wim-place-reset");
  let retryTimer = 0;
  let searchToken = 0;

  function syncTheme() {
    const link = host.querySelector("a.card");
    if (!link) return;
    const style = getComputedStyle(link);
    const scrim = style.getPropertyValue("--scene-scrim").trim();
    const text = style.getPropertyValue("--scene-text").trim();
    const muted = style.getPropertyValue("--scene-muted").trim();
    if (scrim) panel.style.background = scrim;
    if (text) {
      panel.style.color = text;
      gear.style.color = text;
    }
    if (muted) panel.style.setProperty("--wim-place-muted", muted);
  }

  function showCurrent() {
    const place = storage ? readPlace(storage) : null;
    current.textContent = place?.name ? `Valgt: ${place.name}` : "";
  }

  function setMessage(text) {
    message.textContent = text || "";
  }

  function close() {
    panel.hidden = true;
    gear.setAttribute("aria-expanded", "false");
  }

  function open() {
    syncTheme();
    showCurrent();
    panel.hidden = false;
    gear.setAttribute("aria-expanded", "true");
    input.focus();
  }

  function toggle() {
    if (panel.hidden) open();
    else close();
  }

  function showHits(parsed) {
    hits.replaceChildren();
    const lines = attributionText(parsed?.attribution);
    credit.textContent = lines;
    if (!parsed || parsed.results.length === 0) {
      if (!message.textContent) setMessage("Ingen treff.");
      return;
    }
    setMessage("");
    for (const hit of parsed.results) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wim-place-hit";
      button.textContent = hitText(hit);
      button.addEventListener("click", () => {
        if (!storage) return;
        writePlace(storage, { lat: hit.lat, lon: hit.lon, name: hit.name });
        close();
        gear.focus();
      });
      hits.append(button);
    }
  }

  async function search() {
    const q = normalizeQuery(input.value);
    if (queryLength(q) < 2 || queryLength(q) > 80) {
      setMessage("Skriv minst to tegn.");
      hits.replaceChildren();
      credit.textContent = "";
      return;
    }
    const token = ++searchToken;
    setMessage("Søker …");
    let res;
    try {
      res = await fetchFn(geocodeQuery(weatherSrc(), q, 8), { method: "GET", credentials: "omit" });
    } catch {
      if (token === searchToken) {
        setMessage(geocodeMessage(0));
        hits.replaceChildren();
        credit.textContent = "";
      }
      return;
    }
    if (token !== searchToken) return;
    if (!res.ok) {
      let code = "";
      try {
        code = (await res.json())?.error || "";
      } catch {
        code = "";
      }
      setMessage(geocodeMessage(res.status, code));
      hits.replaceChildren();
      credit.textContent = "";
      const wait = Number(res.headers?.get?.("retry-after"));
      if (res.status === 429 && Number.isFinite(wait) && wait > 0 && wait < 120) {
        window.clearTimeout(retryTimer);
        form.querySelector("[type=submit]").disabled = true;
        retryTimer = window.setTimeout(() => {
          form.querySelector("[type=submit]").disabled = false;
        }, wait * 1000);
      }
      return;
    }
    let body;
    try {
      body = await res.json();
    } catch {
      setMessage(geocodeMessage(503));
      return;
    }
    const parsed = parseGeocode(body);
    if (!parsed) {
      setMessage(geocodeMessage(503));
      hits.replaceChildren();
      credit.textContent = "";
      return;
    }
    showHits(parsed);
  }

  function onGeo(pos) {
    const point = roundPlace(pos?.coords?.latitude, pos?.coords?.longitude);
    if (!point || !storage) {
      setMessage(geoMessage(2));
      return;
    }
    writePlace(storage, { ...point, name: "Min posisjon" });
    close();
    gear.focus();
  }

  gear.addEventListener("click", toggle);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    search();
  });
  geoButton.addEventListener("click", () => {
    if (!geo?.getCurrentPosition) {
      setMessage(geoMessage(2));
      return;
    }
    setMessage("Henter posisjon …");
    geo.getCurrentPosition(onGeo, (error) => setMessage(geoMessage(error?.code)), {
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 60000,
    });
  });
  resetButton.addEventListener("click", () => {
    if (storage) clearPlace(storage);
    hits.replaceChildren();
    credit.textContent = "";
    setMessage("");
    input.value = "";
    close();
    gear.focus();
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      gear.focus();
      return;
    }
    const buttons = [...hits.querySelectorAll("button")];
    if (!buttons.length || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    const index = buttons.indexOf(document.activeElement);
    if (index === -1 && event.target !== input) return;
    event.preventDefault();
    const next = event.key === "ArrowDown"
      ? (index < 0 ? 0 : (index + 1) % buttons.length)
      : (index < 0 ? buttons.length - 1 : (index - 1 + buttons.length) % buttons.length);
    buttons[next]?.focus();
  });
  gear.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      event.preventDefault();
      close();
    }
  });

  const unsub = subscribePlace(() => {
    showCurrent();
    requestAnimationFrame(syncTheme);
  });
  showCurrent();

  return {
    syncTheme,
    destroy() {
      window.clearTimeout(retryTimer);
      searchToken += 1;
      unsub();
      gear.remove();
      panel.remove();
    },
  };
}
