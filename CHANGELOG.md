# Endringslogg

Formatet følger [Keep a Changelog](https://keepachangelog.com/nb/1.1.0/),
og prosjektet følger [semver](https://semver.org/lang/nb/).

## [Unreleased]

### Lagt til

- Værkortet har en glassfas langs kanten. Fasen bøyer kortets egen scene (stjerner, snø og himmel) i shaderen, én gang per piksel, uten ny tekstur. En tynn lyslinje og en svak indre kant gir tykkelse. Glasset vises også over 0 °C. Frost legges oppå når det er 0 °C eller kaldere. Uten WebGL er kanten en statisk CSS-linje, uten brytning. Ved høyere kontrast eller redusert gjennomsiktighet blir scrimen sterkere og brytningen slås av.
- Værkortet tegner snøflak og frostrand. Snø når symbolet er snø eller sludd, eller når nedbør er over 0 og temperaturen er under 0 °C. Frost når temperaturen er 0 °C eller lavere. Flakene er små og faller rolig. Frosten ligger i kanten, utenpå teksten. Uten WebGL eller ved redusert bevegelse brukes en stillestående CSS-kant og faste flak. Smale kort får færre flak. Skjult fane og kort utenfor bildet tegnes ikke.

### Endret

- Stedvelgeren på værkortet bruker et tydeligere tannhjul, med korte tenner, tykk ring og tre eiker, så knappen ikke ligner et snøfnugg.

### Fikset

- Snøflak vises for snø- og sluddsymboler, også byger og suffiksene `_day`, `_night` og `_polartwilight`, og når det allerede faller nedbør under 0 °C. Flakene er myke og fordelt over kortet, 48 på brede kort og 16 under 480 px. Etter stedsbytte eller posisjon tegnes scenen på nytt med det nye været.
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
