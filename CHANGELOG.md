# Endringslogg

Formatet følger [Keep a Changelog](https://keepachangelog.com/nb/1.1.0/),
og prosjektet følger [semver](https://semver.org/lang/nb/).

## [Unreleased]

### Lagt til

- Værkortet kan vise passerende fly. URL-en utledes fra `src` ved å bytte `/weather` med `/aircraft`, med samme `?lat=&lon=` som været. Kortet poller hvert 30. sekund, bare mens fanen er synlig, og henter på nytt når den blir synlig. `prefers-reduced-motion: reduce` slår av både fly og polling. Silhuettene er egne, fly og helikopter (ADS-B `A7`). Etiketten viser kallesignal og høyde. Om natten blinker rødt, grønt og hvitt lys. Kondensstripe tegnes fra 8 000 m og opp (`CONTRAIL_ALT_M`). Feil, `stale` og tomt svar gir et tomt lag uten feilmelding. `attribution` vises ved siden av MET-linjen når det finnes fly, ellers i `?debug=1`. `/api/aircraft` er en mock til WimBack er ferdig. Koordinater vises ikke.
- Værkortet har en glassfas langs kanten. Fasen bøyer kortets egen scene (stjerner, skyer og himmel) i shaderen, én gang per piksel, uten ny tekstur. Snøen samples på pikselen selv, så fasen ikke drar små flak ut til streker. En tynn lyslinje og en svak indre kant gir tykkelse. Glasset vises også over 0 °C. Frost legges oppå når det er 0 °C eller kaldere. Uten WebGL er kanten en statisk CSS-linje, uten brytning. Ved høyere kontrast eller redusert gjennomsiktighet blir scrimen sterkere og brytningen slås av.
- Værkortet tegner snøflak og frostrand. Snø når symbolet er snø eller sludd, eller når nedbør er over 0 og temperaturen er under 0 °C. Frost når temperaturen er 0 °C eller lavere. Frosten ligger i kanten, utenpå teksten. Uten WebGL eller ved redusert bevegelse brukes en stillestående CSS-kant og faste flak. Skjult fane og kort utenfor bildet tegnes ikke.

### Endret

- Snøen på værkortet er fire dybdelag. Fjerne flak er små og svake, nære er større og har skarp kant. Bare det nærmeste laget får krystallform. Ingen bokeh. Hvert flak svaier og roterer. Vinden heller banen, og kast kommer fra gust. Bygesymboler pulserer i tetthet. Under teksten dempes flakene til 40 %. På dagtid er flakene blågrå. Smale kort tegnes i 1,5× og får litt større ruter. SVG-reserven har tre størrelser og noen krystaller, og står stille ved redusert bevegelse.
- Stedvelgeren på værkortet bruker et tydeligere tannhjul, med korte tenner, tykk ring og tre eiker, så knappen ikke ligner et snøfnugg.

### Fikset

- Månen på værkortet ligger lenger til høyre og er litt lysere, med en moderat glød. Tekstscrimen slipper tidligere i øvre del av kortet, mens fotlinjen beholder scrim. Det gjelder shader, SVG-reserve og redusert bevegelse.
- Værkortet følger nettleserens skriftstørrelse. Fotlinjen bruker hele innholdsbredden, kan brytes før «·», og «Data fra MET Norway / Yr» holdes på én linje, også når rotskriften er 14 px. Skilletegnet har mellomrom på begge sider. `html` får ikke låst `font-size`.
- Stjernene er tilbake til uv-rutenettet. De klippes til kortets radius, på lerret og i SVG, og shaderen slipper dem ikke ut i glasskanten. Ingen stjerner ligger i kantlinjen eller utenfor buen.
- Glasskanten ligger innenfor alfa-rampen og er minst 1,75 enhetspiksler bred, så den synes ved DPR 2 også når kortet er mindre.
- `?debug=1` viser DPR, `innerWidth`, skriftstørrelse, om WebGL er på, renderer, canvas-størrelse og fps-gate.
- Værkortets fragment kaller ikke lenger smoothstep med fallende kanter. I GLSL ES 1.00 er resultatet udefinert når den første kanten er større enn den andre. Hvert slikt kall er 1,0 minus smoothstep med stigende kanter, samme kurve.
- Glasskanten på værkortet ble en hvit stripe og et lyst slør på Windows, i både Chrome og Firefox (ANGLE/D3D11). Shaderen skrev rett alfa, så rgb kunne være større enn alfa i kanten og utenfor radius. Den skriver nå premultiplisert farge, og WebGL-konteksten er merket deretter. NaN og Inf klampes til 0. Ikke-heltalls DPR bruker bufferens faktiske pikselforhold.
- Snøflak vises for snø- og sluddsymboler, også byger og suffiksene `_day`, `_night` og `_polartwilight`, og når det allerede faller nedbør under 0 °C. Byger beholder et eget flagg gjennom mappingen. Etter stedsbytte eller posisjon tegnes scenen på nytt med det nye været.
- Frostranden er en myk rimkant på 12 px, uten kornete pikselstøy. Teksten ligger fortsatt innenfor kanten. Det gjelder lys og mørk himmel, og CSS-kanten når shaderen ikke kjører. Randen følger kortets avrundede hjørner.
- Bunnen etter et værkall sier «Hentet» og klokken da kortet tok svaret i bruk. `updated` er modellkjøringen og kan være lik for flere steder. Er den eldre enn 90 minutter, står også «varsel» med den tiden.
- Frost, snø og kantlys på værkortet klippes til kortets radius. Lerretet får samme radius og `clip-path`.

## [0.1.0] - 2026-12-03

### Lagt til

- Temaet Skumring, med tre lag: primitive, semantisk og komponent.
- `dist/0x2a.css` med variabler, `.panel`, `.cards` og ett felles `.card`.
- Generator for `dist/design.ts`, utvidet med `shadowLift`, `page` og `cardMinH`.
- Statisk katalog som viser tokens og komponenter i lyst og mørkt tema.
- CI som sjekker bygg, kontrast, sjekksum og katalog-HTML.
- IBM Plex Sans og IBM Plex Mono (variabel roman) med OFL-lisens.
- Manuell publiseringsflyt for git-tag, GitHub Release og npm. Flyten er ikke kjørt.

[0.1.0]: https://github.com/mileypewpew/0x2a-theme/releases/tag/v0.1.0
