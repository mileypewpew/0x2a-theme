# Endringslogg

Formatet følger [Keep a Changelog](https://keepachangelog.com/nb/1.1.0/),
og prosjektet følger [semver](https://semver.org/lang/nb/).

## [Unreleased]

### Lagt til

- Værkortet tegner snøflak og frostrand. Snø når symbolet er snø eller sludd, eller når nedbør er over 0 og temperaturen er under 0 °C. Frost når temperaturen er 0 °C eller lavere. Flakene er små og faller rolig. Frosten ligger i kanten, utenpå teksten. Uten WebGL eller ved redusert bevegelse brukes en stillestående CSS-kant og faste flak. Smale kort får færre flak. Skjult fane og kort utenfor bildet tegnes ikke.

### Endret

- Stedvelgeren på værkortet bruker et tydeligere tannhjul, med korte tenner, tykk ring og tre eiker, så knappen ikke ligner et snøfnugg.

### Fikset

- Frost, snø og kantlys på værkortet følger kortets avrundede hjørner. Randen regnes mot en avrundet rektangel, og lerretet klippes med samme radius.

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
