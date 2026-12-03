# Prototype: `<wim-weather-card>`

Utkast av værkortet som webkomponent. Teksten ligger i lys DOM. Three.js er et valgfritt bakgrunnslag. Prototypen bruker 0x2a-theme 0.1.0 (`dist/0x2a.css`) og endrer verken tokens eller den fila.

Dette er ikke en pakke og ikke en release. Ingen stedsnavn, koordinater eller interne vertsnavn. Demo-lenker peker på `example.org`.

## Åpne demoen

Fra rota av repoet, med en statisk filserver:

```bash
python3 -m http.server 8765
```

- [Demo, alle tilstander](http://127.0.0.1:8765/components/weather-card/index.html)
- [Måleside](http://127.0.0.1:8765/components/weather-card/bench.html)

Siden må serveres fra rota, fordi demoen lenker til `dist/0x2a.css` og fonten i `fonts/`. `file://` holder ikke: modulen lastes med `import()`.

Bytt mellom lyst og mørkt sidetema i nettleseren. Selve været har eget lys, så et dagkort forblir lyst også når siden er mørk.

## Hva kortet gjør

`<wim-weather-card>` er ett custom element. Hele kortet er én lenke, med tilgjengelig navn og synlig fokusring (3 px aksent, offset 3 px, fra temaet).

Uten JavaScript er innholdet vanlig HTML: tittel, temperatur, beskrivelse, grått domene rett under beskrivelsen, og tidspunkt. Himmel kommer fra CSS. Uten WebGL, eller når `prefers-reduced-motion: reduce` gjelder, tegnes en SVG i kortet. Three.js lastes ikke i de tilfellene.

Med WebGL og bevegelse tillatt lastes Three.js **én gang** med dynamisk `import()` fra den lokale fila. Det er ingen CDN og ingen bygging av siden. Scenen er bare bakgrunn (`aria-hidden`), bak en scrim, bak teksten. Teksten blir liggende i lys DOM.

3D krever WebGL2 og en grov kapasitetsskår. Ellers brukes shaderen, som også er himmelen under klossene. `prefers-reduced-motion` gir SVG. `saveData` eller `2g` gir shaderen. Programvareraster (SwiftShader, llvmpipe, Microsoft Basic Render Driver, GDI Generic) gir shaderen. Render-strengen logges ikke. Hukommelse under 4 GB er hard stopp. Færre enn 4 kjerner er hard stopp bare når hukommelsen også er under 4 GB eller mangler. Mangler begge signalene, blir skåren 0 og 3D av. 3D krever skår minst 2. Etter omtrent 2,5 s oppvarming bytter en snitt-FPS under 30 i 4 s til shaderen for resten av økten. Tapt WebGL-kontekst gjør det samme. Innlasting over 3 s blir også shader. `devicePixelRatio` er taket 2, og 1,5 på smale flater eller lav skår.

`?scene=3d`, `shader` eller `svg` tvinger ett lag, og det samme gjør attributten `render-mode`. Redusert bevegelse vinner over tvangen. Tvungen 3D hopper over programvare-stoppen, skåren og `failIfMajorPerformanceCaveat`, så en VM kan vise riggen. Den automatiske stien gjør ikke det.

Én delt WebGL-renderer tegner shader-kvadet først, og deretter et midlertidig kloss-landskap i perspektiv når laget er 3D. Nedbør i 3D er `Points`, ett draw call for regn og ett for snø, og de faller nedover. Resultatet blit-es til hvert korts eget canvas. Kort utenfor skjermen pauseres med `IntersectionObserver`. Skjult fane pauseres med `visibilitychange`. `disconnectedCallback` kobler fra observatøren og kaster rendereren når siste WebGL-kort er borte.

Scenen styres av `symbol_code`, `is_night` og temperatur. Minst klart, lettskyet/skyet, regn, snø og natt (måne og stjerner). Varmere temperatur trekker himmelen mot gult, kaldere mot blått. Regn ved 0 °C og kaldere blir sludd, og ved −2 °C og kaldere snø. Et symbol som allerede er snø smeltes ikke.

Målene følger v0.1-kortet: 20 px padding, 20 px radius, `--card-min-h: 8.75rem` fra 640 px, ingen min-høyde under det.

## Filer

```
components/weather-card/
  index.html              demo, lys og mørk, alle tilstander
  bench.html              måleside til egen laptop
  bench.js
  wim-weather-card.js     element, shader, SVG, delt renderer
  wim-weather-card.css
  scene-rig.js            midlertidig kloss-landskap og 3D-nedbør
  capability.js           kapasitetsskår, uten å returnere render-streng
  weather-data.js         ren mapping, uten DOM
  weather-data.test.mjs
  capability.test.mjs
  demo.css
  fixtures/now.json
  fixtures/unavailable.json
  vendor/three@0.187.0/   lokal Three.js, se mappens README
```

## Datakontrakt

Prototypen bruker lokale fixtures. Attributten `src` kan peke på en URL med samme form, men demoen gjør det ikke mot et ekte vær-endepunkt.

`GET https://wim.fm/api/weather` skal gi:

```json
{
  "temp": 4.6,
  "symbol_code": "partlycloudy_day",
  "updated": "2026-12-03T19:40:00.000Z",
  "is_night": false
}
```

- `temp` er °C med ett desimal.
- `symbol_code` er en MET-kode. Den kan ha suffiks `_day`, `_night` eller `_polartwilight`.
- `updated` er ISO-tid i UTC.
- `is_night` er sannheten for dag og natt. Suffikset brukes til skumring, og som reserve når `is_night` mangler.
- `sun_azimuth` og `sun_elevation` er valgfrie tall i grader. Begge må være endelige tall, ellers brukes et fast nøytralt lys. Feil type blir `null`, ikke en hard feil. Klienten regner ikke ut sola, og en offentlig side legger ikke breddegrad eller lengdegrad i `src`. Vind og nedbørsmengde leses ikke i denne omgangen.

Ved feil svarer endepunktet 503 med `{"error":"unavailable"}`. Kortet viser da den vanlige kortflaten uten scene: «Værdata er ikke tilgjengelig.»

`src` hentes med `GET` og `credentials: "omit"`, uten egne headere. Teksten «Data fra MET Norway / Yr» vises bare når vertsnavnet i `src` er `wim.fm`. Eldre enn 90 minutter merkes som sist oppdatert. `updated="now"` på et attributt holdes ferskt. Klokken er nettleserens lokale sone.

Et kort kan stå ferdig i HTML, slik at det kan leses før skriptet kjører:

```html
<wim-weather-card symbol-code="clearsky_day" temp="22" is-night="false" updated="now">
  <a class="card wim-card" href="https://example.org/vaer" aria-label="Vær. Klart, 22,0 °C. example.org">
    <div class="wim-copy">
      <h3>Vær</h3>
      <p class="wim-temp">22,0 °C</p>
      <p class="summary wim-condition">Klart</p>
      <span class="url">example.org</span>
      <p class="wim-meta">Oppdatert nå</p>
    </div>
  </a>
</wim-weather-card>
```

Skriptet oppdaterer teksten fra attributtene eller fra `src`. Det finner lenken som allerede ligger der.

## Three.js

Versjon **0.187.0** (REVISION 187), MIT. Pakken publiserer ikke én minifisert modulfil. `vendor/three@0.187.0/three.module.min.js` er `build/three.module.js` og `build/three.core.js` samlet med esbuild 0.24.2:

```bash
esbuild build/three.module.js --bundle --format=esm --minify --legal-comments=inline --outfile=three.module.min.js
```

sha256 (`sha256sum`):

```
e0df03ddbddcf65926df5b79a04724d1a05af235d6af8b4113767f9107a8c233  three.module.min.js
```

## Målinger

Gzip under er `gzip -9` (`gzip.compress` nivå 9). Målesiden bruker `CompressionStream`, som gir litt større tall. De to skal ikke blandes.

| Fil | Rå | gzip -9 |
| --- | ---: | ---: |
| `vendor/three@0.187.0/three.module.min.js` | 748 829 byte (748,8 kB) | 189 462 byte (189,5 kB) |
| `wim-weather-card.js` | 38 350 byte | 10 822 byte (10,8 kB) |
| `weather-data.js` | 8 619 byte | 2 817 byte (2,8 kB) |
| `scene-rig.js` | 5 515 byte | 2 143 byte (2,1 kB) |
| `capability.js` | 2 316 byte | 974 byte (1,0 kB) |
| `wim-weather-card.css` | 7 962 byte | 2 322 byte (2,3 kB) |
| Kortkode til sammen (js + css, sum av gzip) | 62 762 byte | 19 078 byte (19,1 kB) |
| Samme filer gzip-et som én blob | | 18 125 byte (18,1 kB) |

Kjørt headless i denne virtuelle maskinen, Chrome med SwiftShader. **Dette er ikke en vanlig laptop.** Åpne `bench.html` på egen maskin for tall som gjelder den. Render-strengen skrives ikke ut av kortet.

Tabellen under er shader-prototypen før kloss-riggen, samme VM, to synlige kort og ett utenfor skjermen. Én renderer, ett draw call, `devicePixelRatio` 1, buffer 504 × 180. 3D-tallene fra samme VM ligger i målefilen for riggen, og den automatiske stien her er shader fordi programvareraster er en hard stopp.

| Mål | Verdi i VM-en |
| --- | --- |
| Første visning av tekst (FCP) | 96 ms |
| JS har sett teksten (`wim-weather-text`) | 26 ms |
| Første scene (`wim-weather-scene`) | 180 ms |
| FPS, snitt | 60,0 |
| Frametime, snitt | 16,67 ms |
| Frametime, p95 | 16,70 ms |
| JS i renderløkken | 9,83 ms/ramme (59 % av frametiden) |
| GPU-tid (`EXT_disjoint_timer_query_webgl2`) | utvidelsen finnes ikke i denne nettleseren |
| Hovedtråd, omtrent | TaskDuration 1,92 s på 3,01 s vegg, 64 % av én tråd. ScriptDuration 1,84 s. Målt mens de to kortene allerede animerte. |

FPS ligger i 60 fordi `requestAnimationFrame` er låst til oppdateringen. De 10 ms JavaScript per ramme er den reelle kostnaden her: to blit av shaderen. På en laptop med ekte GPU bør JS-tiden falle, og GPU-tiden komme fram på målesiden hvis utvidelsen finnes.

Demoen med alle kortene (første gangs visning, samme VM): FCP 72 ms, tekstmerket 46 ms, scene 219 ms. Three.js-fila kom fra lokal disk på omtrent 6 ms, og `import()` kjørte én gang.

Etter at alle kortene på målesiden ble fjernet, var rendereren borte (`rendererAlive: false`, 0 kort). Det usynlige kortet talte ikke som synlig (2 av 3).

## Plassering og vendorering

Kortet ligger i `components/weather-card/`, adskilt fra `dist/0x2a.css`. En side som bare vil ha tema-CSS, kopierer ikke denne mappen.

En side som bruker kortet, kopierer en versjonsmerket mappe. Ingenting hentes fra CDN eller GitHub i runtime:

```
vendor/0x2a-theme@VERSION/
  0x2a.css
  0x2a.css.sha256
  components/weather-card/
    wim-weather-card.js
    wim-weather-card.css
    weather-data.js
    vendor/three@0.187.0/
    SHA256SUMS
```

`VERSION` følger semver i 0x2a-theme. En oppgradering er en ny mappe og en ny endring på siden, og den gamle mappen slettes i samme endring. `?v=` bumpes når filene endres.

`SHA256SUMS` dekker alle filene i mappen unntatt seg selv. CI i dette repoet lager fila på nytt og avviser avvik. Siden sjekker den etter kopiering:

```bash
(cd vendor/0x2a-theme@VERSION/components/weather-card && sha256sum -c SHA256SUMS)
node scripts/weather-card-sums.mjs --check
```

## Kjente svakheter

- Tallene over er fra SwiftShader i en VM, ikke fra en laptop. GPU-tiden lot seg ikke lese her.
- Den automatiske stien på en programvareraster er shaderen. Klossene er en midlertidig rigg, ikke en landskapsmodell. Ankergruppene `hook-window` og `hook-sensor` er tomme. Skygger er av.
- Den delte bufferen får ny størrelse når kortene har ulik høyde. Størrelsen kvantiseres til 4 px.
- `fixtures/now.json` har et fast tidsstempel og blir eldre enn 90 minutter. `updated="now"` på demo-kortene holdes ferskt.
- Temperatur fryser regn til sludd eller snø. Den gjør ikke et snøsymbol om til regn.
- MET-attribusjon vises bare for vertsnavnet `wim.fm`.
- Klokken er nettleserens sone, ikke en fast sone.
- SVG-månen er enklere enn sigden i WebGL.
- `CompressionStream` på målesiden er ikke gzip -9.
- Chrome kan føre samme `import()` både som `script` og `fetch` i ressurstidslinjen. Det er fortsatt ett kall.
- Tekstfargen i scenen er fast hex for værlyset, ikke `var(--text)`. Den følger ikke sidetemaet, med vilje, så dagtekst forblir mørk på mørk side.
