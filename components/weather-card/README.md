# Prototype: `<wim-weather-card>`

Utkast av værkortet som webkomponent. Teksten ligger i lys DOM. Bakgrunnen er en rå WebGL1-shader, uten Three.js. Prototypen bruker 0x2a-theme 0.1.0 (`dist/0x2a.css`) og endrer verken tokens eller den fila.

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

Uten JavaScript er innholdet vanlig HTML: tittel, temperatur, beskrivelse, grått domene rett under beskrivelsen, og tidspunkt. Himmel kommer fra CSS. Uten WebGL1, ved `prefers-reduced-motion: reduce`, ved `saveData`, eller når økten er låst til reserven, tegnes en SVG. Snø er da faste, små sirkler. Frost er en CSS-gradient langs kanten, 12 px, smalere enn kortets 20 px padding, så den ikke ligger oppå teksten. Gradienten er klippet til kortets radius. Lav FPS etter 2,5 s oppvarming låser statisk SVG for resten av økten når både snitt og median i et 4 s-vindu ligger under 30. Skjult fane, kort utenfor skjermen og pause mates ikke inn. Vinduet nullstilles etter pause og etter ett hopp på 250 ms eller mer. Ekte tapt WebGL-kontekst gjør det samme. Å kaste rendereren når siste kort kobles fra gjør det ikke. Det er ingen vei tilbake til shaderen i samme økt etter en ekte lås.

Med WebGL1 og bevegelse tillatt tegnes ett fullskjerms-kvad. Det er ingen CDN, ingen Three.js og ingen bygging av siden. Fragmentet er GLSL ES 1.00. `highp` brukes når kortet har det, ellers `mediump`. Scenen er bare bakgrunn (`aria-hidden`), bak en scrim, bak teksten.

Én delt WebGL-renderer tegner ett fullskjerms-kvad og blitter resultatet til hvert korts eget canvas. Kort utenfor skjermen pauseres med `IntersectionObserver`. Skjult fane pauseres med `visibilitychange`. `disconnectedCallback` kobler fra observatøren og kaster rendereren når siste WebGL-kort er borte.

Scenen styres av `symbol_code`, `is_night` og temperatur. Minst klart, lettskyet/skyet, regn, snø og natt (måne og stjerner). Varmere temperatur trekker himmelen mot gult, kaldere mot blått. Regn ved 0 °C og kaldere blir sludd, og ved −2 °C og kaldere snø. Et symbol som allerede er snø smeltes ikke.

Snøflak tegnes når symbolet er en snø- eller sluddvariant, også `snowshowers`, `lightsnow`, `heavysnow` og `sleet` med suffiks `_day`, `_night` eller `_polartwilight`, eller når det allerede er nedbør, mengden er over 0 og temperaturen er under 0 °C. Et tørt symbol får ikke flak, selv om `precipitation.amount` er satt. Snøen er fire dybdelag i samme shader. Fjerne flak er små og svake. Nære flak er større, faller raskere og har skarp kant. Bare det nærmeste laget får sekskantet krystall, og bare når flaket dekker noen piksler. Ingen bokeh. Hvert flak svaier og roterer, med periode 3–9 s. Vinden heller banen, tan θ = 1,6 · vindens x, og kast kommer fra gust. Bygesymboler pulserer i tetthet, med en front som går sideveis. Lett snø har færre flak enn kraftig snø. Under tekstsonen, fra 150 til 280 CSS-px, dempes flakene fra 40 % til full styrke. På dagtid er flakene blågrå, så de synes mot lys himmel. Under 480 px blir rutene 18 % større. DPR klemmes til 1,5 der og til 2 ellers. Feltet `flakes` (48 / 16) står igjen i budsjettet, men snøen bruker rutenettene. Snøen samples på pikselen selv, ikke på det brutte punktet i glassfasen. Uten WebGL, og ved redusert bevegelse, brukes SVG med tre størrelser og noen krystaller, og bevegelsen stopper. Frost tegnes når temperaturen er 0 °C eller lavere: en myk rimkant i shaderen, uten kornete støy, og den samme 12 px kanten i CSS når shaderen ikke kjører. Randen ligger bak teksten. Avstanden til randen er avstanden til en avrundet rektangel, med radius fra kortets brukte `border-radius` ganger bufferens pikselforhold, og omtrent 1 px myk kant. Lerretet klippes med `overflow: hidden`, samme radius og `clip-path`. Glassdråper er ikke med.

Kanten er en glassfas på 16 CSS-px, også når det er varmere enn 0 °C. Shaderen regner scenen én gang, på et punkt forskjøvet langs normalen til den avrundede rektangelen. Forskyvningen er størst ytterst og 0 der fasen slutter. Midten er uforskyvet. En lyslinje på omtrent 1–2 px ligger ytterst, sterkest mot øvre venstre, med en svak mørk linje like innenfor. Frost ligger oppå fasen, innenfor lyslinjen. Kortet er ikke gjennomsiktig mot panelet bak. Teksten ligger i DOM, over scrimen, og bøyes ikke. Uten WebGL, ved redusert bevegelse, eller når økten er låst til SVG, tegnes lyslinjen og den mørke linjen i CSS, uten brytning. `prefers-contrast: more` og `prefers-reduced-transparency: reduce` gir sterkere scrim og slår av brytningen. Det brukes ikke `backdrop-filter: url()`.

Målene følger v0.1-kortet: 20 px padding, 20 px radius, `--card-min-h: 8.75rem` fra 640 px, ingen min-høyde under det.

## Filer

```
components/weather-card/
  index.html              demo, lys og mørk, alle tilstander
  bench.html              måleside til egen laptop
  bench.js
  wim-weather-card.js     element, shader, SVG, delt renderer
  wim-weather-card.css
  aircraft.js             passerende fly, polling og projeksjon
  aircraft.test.mjs
  weather-data.js         ren mapping, uten DOM
  weather-data.test.mjs
  weather-place.js        stedvalg, avrunding og søk
  weather-place.test.mjs
  fps-gate.js             lås til SVG ved lav FPS
  fps-gate.test.mjs
  demo.css
  fixtures/moon-below.json
  fixtures/moon-first-quarter.json
  fixtures/moon-full.json
  fixtures/moon-new.json
  fixtures/moon-waning-crescent.json
  fixtures/moon-waxing-crescent.json
  fixtures/now.json
  fixtures/frost.json
  fixtures/rain-night.json
  fixtures/snow-frost.json
  fixtures/snow-frost-night.json
  fixtures/snow-showers-night.json
  fixtures/snow-warm.json
  fixtures/geo-snow.json
  fixtures/geocode-1.0.json
  fixtures/unavailable.json
  fixtures/aircraft.json
  gl-quad.js              rå WebGL1-kvad, uten Three.js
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
- `updated` er ISO-tid i UTC. På et MET-svar er det `properties.meta.updated_at`, modellkjøringen, og den kan være lik for ulike steder.
- `is_night` er sannheten for dag og natt, også for teksten. Suffikset brukes til skumring, og som reserve når `is_night` mangler.
- `sun_azimuth` og `sun_elevation` er valgfrie tall i grader. Begge må være endelige tall, ellers står sola fast oppe til høyre som før. Feil type blir `null`. Klienten regner ikke ut sola. Solskive bare når høyden er over 0. Nær 0° blir himmelen skumringsfarget. Mørketid er natt med høyde under 0: ingen skive og kald lav himmel. Midnattssol er dag med lav høyde over 0: skiven står lavt og lyset er varmt.
- Kontrakt 1.1, lest fra wim.fm `docs/weather-contract.md` og `apps/web/lib/weather/types.ts`. De flate feltene er som før. `contract`, `source`, `wind`, `precipitation`, `humidity` og `pressure` er additive. Et manglende objekt, `null` eller feil type behandles som fraværende, ikke som feil. Ukjente felt ignoreres.
- `wind.speed` er m/s og kreves for at objektet skal brukes. `wind.gust` er m/s eller `null`. `wind.from` er grader vinden kommer fra, 0 er nord, med klokka, eller `null`. Fart klemmes til 20 m/s. Den styrer nedbørens helling og fart, og skyenes drift. Uten `from` blir fallet litt raskere, uten sideveis helling. Uten `wind` er utseendet som før. Gust gir bare en liten, klemt variasjon i farten.
- `precipitation.amount` er mm i intervallet og kreves for at objektet skal brukes. `interval_hours` er `1` eller `6`; seks timer deles på seks til mm per time. Annet intervall brukes som oppgitt, uten omregning. `kind` er `rain`, `sleet`, `snow` eller `null`. Mengden justerer tettheten, klemt så den ikke hopper langt fra symbolnivået. `kind` kan flytte regn mot sludd eller snø nær frysepunktet. Snø blir ikke regn, og et tørt symbol får ikke nedbør. Uten objektet brukes symbolet og temperaturen som før.
- `humidity` er prosent. Over 90, og bare når symbolet ikke allerede er tåke, legges et svakt dis-slør. Ellers ignoreres den. `pressure` (hPa) leses ikke inn i modellen.
- `source`, inkludert `source.location`, kopieres ikke. Det vises ikke, logges ikke, og skrives ikke til DOM eller attributter. Krediteringen «Data fra MET Norway / Yr» følger fortsatt vertsnavnet `wim.fm`, ikke feltet `source.attribution`.
- Kontrakt 1.2, valgfritt `moon`. Uten objektet, eller når ett felt er feil, ser kortet ut som før: nattsigden fra `skyDisc`. `phase` er 0–360 (0 nymåne, 90 første kvarter, 180 full, 270 siste kvarter). `illumination` er 0–1 og er den belyste andelen. `phase_key` er en kort kode, for eksempel `new`, `waxing_crescent`, `first_quarter`, `waxing_gibbous`, `full`, `waning_gibbous`, `last_quarter`, `waning_crescent`. `age_days` er 0–31. `azimuth` er 0–360 og `elevation` er −90–90. Høyden følger sola. Asimut legger månen lenger til høyre, klemt til 0,70–0,87 av kortbredden, så skiven holder seg unna den tette tekstscrimen og innenfor glasskanten. `limb` er posisjonsvinkelen til den lyse randen, grader mot klokka fra rett opp: 0 er opp, positiv er mot venstre, negativ er mot høyre. `north` er månens nordpol, samme nullpunkt, og roterer overflaten. Begge er −360–360. Skiven tegnes bare når `elevation` er minst 0. Urotert er høyre side lys og teksturens nord peker opp. Skjermvinkelen med klokka er `-(limb + 90)` for randen og `-north` for overflaten. SVG `rotate` er med klokka fordi y peker ned. Shaderen, med y opp, roterer prøvepunktet den andre veien. `moon: null` er det samme som utelatt. Tynn sigd får et svakt jordskinn. Overflaten er prosedyrisk: støy i shaderen, ellipser og ringer i SVG. Ingen bildefil, og ikke `assets/moon.png`.
- SVG-reserven roterer nedbørsgruppen med `--wim-lean` (maks 18°). Skyene i SVG driver ikke med vinden. Uten vind er rotasjonen 0.
- Stedvelgeren er tannhjulet i hjørnet. Det er synlig ved hover og fokus. Uten hover, altså berøring, er det alltid synlig men svakt. `no-location-picker` tegner verken knapp eller panel. Valget lagres i `localStorage` under nøkkelen `wim-weather-place.v1` som `{"v":1,"lat":60.12,"lon":10,"name":"Examplefjell"}`. Bredde og lengde rundes til to desimaler før lagring og før spørringen. Rå GPS forlater ikke nettleseren. Værkallet får bare `?lat=&lon=`, aldri `?name=`. Navnet vises på kortet. Søket går til `/api/geocode` først når leseren sender skjemaet, med inntil åtte treff og all tekst i `attribution`. 400, 429, 503 og nettverksfeil får en kort melding. «Tilbakestill» sletter valget og henter `src` uten koordinater.

Ved feil svarer endepunktet 503 med `{"error":"unavailable"}`. Kortet viser da den vanlige kortflaten uten scene: «Værdata er ikke tilgjengelig.»

`src` hentes med `GET` og `credentials: "omit"`, uten egne headere og uten egen vær-cache. Nettleseren kan følge `Cache-Control` på hver URL. Stedvalget endrer `lat` og `lon`, så to steder ikke deler adresse. Svaret lagres ikke i `localStorage` eller `sessionStorage`. Teksten «Data fra MET Norway / Yr» vises bare når vertsnavnet i `src` er `wim.fm`. Etter et værkall viser bunnen «Hentet HH:MM», klokken da kortet tok svaret i bruk, i nettleserens lokale sone. `updated` brukes ikke som den klokken. Er `updated` eldre enn 90 minutter, legges «varsel HH:MM» til, og kortet merkes utdatert. Uten `src` er teksten som før: «Oppdatert» eller «Sist oppdatert» fra attributtet. `updated="now"` på et attributt holdes ferskt.

`?debug=1` på sideadressen, eller attributtet `data-debug` på elementet, tegner et lite lag oppå kortet. Av som standard, og da lages ikke laget. Det viser modus (`shader` eller `svg`), grunn (`no-webgl`, `reduced-motion`, `context-lost`, `low-fps`), målt fps, presisjon, `symbol_code`, `is_night`, `sun_elevation`, `wind.speed`, `wind.from`, `precipitation.amount`, `precipitation.interval_hours` og `precipitation.kind`. For fly viser det antall og hentestatus (`ok`, `stale`, `error`, `hidden`, `reduced-motion`). Ingenting fra `source` skrives dit, og heller ikke koordinater eller `center`.

Passerende fly hentes fra samme vert som været. Kortet bytter `/weather` i `src` til `/aircraft`, med samme `?lat=&lon=` som `weatherQuery` når et sted er valgt, og uten parametere ellers. Kallet er `GET` med `credentials: "omit"`. Det polles hvert 30. sekund, bare når `document.visibilityState` er `visible`. Skjult fane stopper timeren og henter på nytt med en gang fanen blir synlig. `prefers-reduced-motion: reduce` tegner ingen fly og poller ikke, heller ikke om innstillingen endres mens kortet står oppe. `disconnectedCallback` stopper timeren.

Svaret kan ha `aircraft`, `radius_km`, `attribution` og `stale`. Kategori `A7` tegnes som helikopter, alt annet som fly. Silhuettene er egne SVG-stier, uten bilder. Laget ligger over scenen og under teksten, både i WebGL og i SVG-reserven. Posisjonen bruker bearing og avstand fra sentrum av kortet. Nærmeste kant tilsvarer radiusen, med lik skala i begge retninger, så kursen på skjermen er den samme som `track_deg`. Mellom svarene flyttes flyet med `gs_kmh`. Etiketten er kallesignal og høyde, for eksempel «DEMO101 · 11 300 m». Om natten (`data-period="night"`) blinker rødt lys på venstre ving, grønt på høyre og et hvitt lys. Kondensstripe tegnes fra 8 000 m og opp. Terskelen er `CONTRAIL_ALT_M` i `aircraft.js`. Smale kort, under 480 px, tegner silhuetten i 0,68 og etiketten mindre. I tekstsonen tones flyet ned, så teksten blir liggende lesbar.

Tom liste, `stale: true`, HTTP-feil, nettverksfeil og ugyldig JSON gir et tomt lag og ingen feilmelding. `attribution` vises diskret ved siden av «Data fra MET Norway / Yr» når det finnes fly. Ellers står den i feilsøkingslaget. Koordinater, `center` og `source.location` logges ikke og skrives ikke til DOM. `/api/aircraft` er ikke ferdig i WimBack. Inntil det svarer, ser kortet ut som før.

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

## WebGL

Ett delt WebGL1-kvad i `gl-quad.js`. Fragmentet er det samme GLSL ES 1.00-programmet som før. Three.js er fjernet. Før byttet var Three.js 748 829 byte rå og 189 462 byte gzip -9 (189,5 kB).

## Målinger

Gzip under er `gzip -9` (`gzip.compress` nivå 9). Målesiden bruker `CompressionStream`, som gir litt større tall. De to skal ikke blandes.

| Fil | Rå | gzip -9 |
| --- | ---: | ---: |
| `wim-weather-card.js` | 64 858 byte | 18 420 byte (18,4 kB) |
| `aircraft.js` | 14 996 byte | 4 926 byte (4,9 kB) |
| `gl-quad.js` | 5 944 byte | 2 039 byte (2,0 kB) |
| `weather-data.js` | 24 867 byte | 7 710 byte (7,7 kB) |
| `weather-place.js` | 16 254 byte | 5 357 byte (5,4 kB) |
| `fps-gate.js` | 3 913 byte | 1 607 byte (1,6 kB) |
| `wim-weather-card.css` | 20 199 byte | 4 629 byte (4,6 kB) |
| Kortkode til sammen (js + css, sum av gzip) | 151 031 byte | 44 688 byte (44,7 kB) |
| Samme filer gzip-et som én blob | | 43 096 byte (43,1 kB) |

Før rå WebGL var Three.js 189 462 byte gzip -9. Etter rå WebGL, før kontrakt 1.1, var kortkoden 16,5 kB summert. Med vind og nedbør er den 20,5 kB. Med månefase er den 24,3 kB. Med stedvelger er den 29,8 kB. Med snøflak og frostrand er den 31,4 kB. Med tydeligere tannhjul er den 32,2 kB. Med synlige flak, myk rim og hentetid er den 33,0 kB. Med glassfas er den 35,4 kB. Med snø v2 er den 36,1 kB. Med passerende fly er den 44,7 kB. Three.js er fortsatt borte. Overflaten er støy og noen ellipser, ikke et bilde.

Kjørt headless i denne virtuelle maskinen, Chrome med SwiftShader. **Dette er ikke en vanlig laptop.** Render-strengen skrives ikke ut. Åpne `bench.html` på egen maskin for tall som gjelder den. Tabellen under er den eldre Three.js-kjøringen. `?freeze=2` holder shader-tiden stille, til sammenligning.

Målesiden, to synlige kort (klart på dagen, snø om natten) og ett kort utenfor skjermen. Én renderer, ett draw call, `devicePixelRatio` 1, buffer 504 × 180.

| Mål | Verdi i VM-en |
| --- | --- |
| Første visning av tekst (FCP) | 96 ms |
| JS har sett teksten (`wim-weather-text`) | 26 ms |
| Første scene (`wim-weather-scene`) | 180 ms |
| FPS, snitt | 60,0 |
| Frametime, snitt | 16,67 ms |
| Frametime, p95 | 16,70 ms |
| JS i renderløkken | 9,83 ms/ramme (59 % av frametiden) |
| GPU-tid (`EXT_disjoint_timer_query`) | utvidelsen brukes ikke her. WebGL1 har `createQueryEXT`, og målesiden lot den stå. |
| Hovedtråd, omtrent | TaskDuration 1,92 s på 3,01 s vegg, 64 % av én tråd. ScriptDuration 1,84 s. Målt mens de to kortene allerede animerte. |

FPS ligger i 60 fordi `requestAnimationFrame` er låst til oppdateringen. De 10 ms JavaScript per ramme er den reelle kostnaden her: to blit av shaderen. På en laptop med ekte GPU bør JS-tiden falle, og GPU-tiden komme fram på målesiden hvis utvidelsen finnes.

Demoen med alle kortene på rå WebGL måles på nytt på målesiden. Three.js lastes ikke.

Etter at alle kortene på målesiden ble fjernet, var rendereren borte (`rendererAlive: false`, 0 kort). Det usynlige kortet talte ikke som synlig (2 av 3).

## Plassering og vendorering

Kortet ligger i `components/weather-card/`, adskilt fra `dist/0x2a.css`. En side som bare vil ha tema-CSS, kopierer ikke denne mappen.

En side som bruker kortet, kopierer en versjonsmerket mappe. Ingenting hentes fra CDN eller GitHub i runtime:

Runtime-filene ligger flatt i `components/weather-card/`. Ingen undermapper. Tillatte endelser er `.js`, `.css`, `.glsl`, `.json`, `.woff2`, `.txt` og `.md`, pluss `SHA256SUMS`. Det som kopieres er:

```
aircraft.js
fps-gate.js
gl-quad.js
weather-data.js
weather-place.js
wim-weather-card.css
wim-weather-card.js
SHA256SUMS
```

En server som bare godtar `vendor/0x2a-theme@<hex 7-40>/components/weather-card/` med filer som slutter på `.js`, `.css`, `.glsl`, `.json`, `.woff2`, `.txt` eller `.md`, pluss `SHA256SUMS`, kan kopiere akkurat denne lista. Demo, tester og `fixtures/` hører ikke med.

```
vendor/0x2a-theme@<hex>/
  0x2a.css
  0x2a.css.sha256
  components/weather-card/
    aircraft.js
    fps-gate.js
    gl-quad.js
    weather-data.js
    weather-place.js
    wim-weather-card.css
    wim-weather-card.js
    SHA256SUMS
```

`VERSION` i eldre notater følger semver i 0x2a-theme. En oppgradering er en ny mappe og en ny endring på siden, og den gamle mappen slettes i samme endring. `?v=` bumpes når filene endres.

`SHA256SUMS` dekker alle filene i mappen unntatt seg selv. CI i dette repoet lager fila på nytt og avviser avvik. Siden sjekker den etter kopiering:

```bash
(cd vendor/0x2a-theme@VERSION/components/weather-card && sha256sum -c SHA256SUMS)
node scripts/weather-card-sums.mjs --check
```

## Kjente svakheter

- Tallene over er fra SwiftShader i en VM, ikke fra en laptop. GPU-tiden lot seg ikke lese her.
- Scenen er ett shader-kvad (himmel, sol, måne, stjerner, skyer, nedbør, tåke, lyn), ikke en modellert 3D-verden.
- Den delte bufferen får ny størrelse når kortene har ulik høyde. Størrelsen kvantiseres til 4 px.
- `fixtures/now.json` har et fast tidsstempel. Etter henting vises «Hentet» pluss «varsel» når `updated` er eldre enn 90 minutter. `updated="now"` på et attributt holdes ferskt.
- Temperatur fryser regn til sludd eller snø. Den gjør ikke et snøsymbol om til regn. Snøflak følger symbolet eller nedbør under null. Frost følger temperaturen, også når det er opphold.
- Glassdråper på ruten er ikke med.
- MET-attribusjon vises bare for vertsnavnet `wim.fm`. Flykreditering vises bare når svaret har fly og et `attribution`-felt.
- `/api/aircraft` finnes ikke før WimBack leverer det. Kortet spør likevel, og tegner ingen fly når kallet feiler.
- Klokken er nettleserens sone, ikke en fast sone.
- Uten `moon` er nattsigden den samme i shader og SVG, valgt med `skyDisc`. Med `moon` har begge fase, rotasjon og plassering. SVG-teksturen er ellipser, ikke shader-støyen. SVG-nedbør heller med vinden, men SVG-skyene driver ikke.
- `pressure` brukes ikke. Fukt gir bare et svakt dis-slør over 90 %, og ikke når symbolet allerede er tåke.
- `CompressionStream` på målesiden er ikke gzip -9.
- Chrome kan føre samme `import()` både som `script` og `fetch` i ressurstidslinjen. Det er fortsatt ett kall.
- Tekstfargen i scenen er fast hex for værlyset, ikke `var(--text)`. Den følger ikke sidetemaet, med vilje, så dagtekst forblir mørk på mørk side.
