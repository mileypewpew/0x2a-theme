# 0x2a-theme

Delt designtema for sidene. Versjon 0.1.0 inneholder ett tema, **Skumring**: IBM Plex Sans, 20 px radius, lyst og mørkt.

Pakkenavnet er `0x2a-theme`. Temanavnet ligger ikke i pakkenavnet, så repoet kan få flere tema senere. De ligger i hver sin mappe under `tokens/themes/`. Denne versjonen har bare `tokens/themes/skumring/`.

Det finnes ingen felles URL og ingen CDN. En side kopierer filene inn i eget repo.

## Innhold

```
tokens/themes/skumring/   primitive, semantisk og komponent
scripts/build.mjs         tokens → dist og katalog
scripts/generate-design-ts.mjs
scripts/check-contrast.mjs
dist/0x2a.css             innsjekket, generert
dist/0x2a.css.sha256
dist/design.ts            generert referanse
catalog/index.html        statisk katalog
fonts/                    IBM Plex Sans og Mono, OFL
```

`dist/` er sjekket inn, slik at en side kan kopiere fra en git-tag uten å bygge.

## Bygg

Krever Node 22. Bygget har ingen avhengigheter. `html-validate` er bare et utviklingsverktøy for katalogen.

```bash
node scripts/build.mjs
node scripts/build.mjs --check
node scripts/check-contrast.mjs
(cd dist && sha256sum -c 0x2a.css.sha256)
npx html-validate catalog/index.html
```

`--check` bygger til en midlertidig mappe og feiler hvis innchecket `dist/` eller `catalog/index.html` avviker fra tokens. Ikke rediger de genererte filene for hånd.

## Bruk på en side

Kopier fra tag `v0.1.0` inn i siden, i en versjonsmerket mappe:

```
vendor/0x2a-theme@0.1.0/0x2a.css
vendor/0x2a-theme@0.1.0/0x2a.css.sha256
```

Ikke hent filene i runtime. En senere versjon er en ny mappe, for eksempel `vendor/0x2a-theme@0.1.1/`, i en ny endring. Slett den gamle mappen i samme endring.

Last temaet før sidens egen CSS:

```html
<link rel="stylesheet" href="vendor/0x2a-theme@0.1.0/0x2a.css?v=DATO">
<link rel="stylesheet" href="styles.css?v=DATO">
```

Cloudflare cacher statiske filer. Mappenavnet inneholder versjonen, men `?v=` skal likevel bumpes når filen endres, både på temafilen og på sidens egne filer.

Sjekk summen i sidens CI, uten å laste ned noe utenfra:

```bash
(cd vendor/0x2a-theme@0.1.0 && sha256sum -c 0x2a.css.sha256)
```

Værkortet er ikke en del av CSS-fila. Det ligger i `components/weather-card/` og kopieres bare av sider som bruker kortet:

```
vendor/0x2a-theme@VERSION/components/weather-card/
```

Se `components/weather-card/README.md` for sjekksum og innhold.

`dist/0x2a.css` har ikke `@font-face`. Siden beholder sin egen fontregel og sin egen sti. Temafilen setter bare `--sans`.

Variablene har samme navn som sidene allerede bruker (`--bg`, `--surface-2`, `--radius`, `--shadow-lift`, `--page`, `--card-min-h`, …). Ekstra variabler (`--good`, `--mono`, `--maxw`, `--card-border`, …) endrer ingenting så lenge ingen regel bruker dem.

### Kort og panel

Ett felles `.card` for alle sider. Det finnes ingen portal-variant. `--card-border-portal` er bare en variabel, så `design.ts` kan bære verdien videre.

- Padding 20 px, gap 8 px, radius 20 px.
- `--card-min-h` er `0px` under 640 px og `8.75rem` fra 640 px.
- `.url` er grå muted-tekst rett under beskrivelsen, uten understrek, ikke skjøvet til bunnen.
- Panel: radial `--accent-soft` på `--surface`, `2rem 1rem`, fra 960 px `3rem 2rem`.
- Hover: løft 2 px, aksentring og `--shadow-lift`.
- Fokus på kort: 3 px aksent, offset 3 px.
- Hele kortet er én lenke. Tilgjengelig navn bør inneholde tittel og domene.

`.card h3` setter selv vekt 560, tettere sperring og linjehøyde 1.2. En felles heading-regel på siden som kommer etter temafilen, må ikke overskrive linjehøyden.

## design.ts

`node scripts/generate-design-ts.mjs` skriver `dist/design.ts`. Filen har samme form som `design.ts` i wim.fm, og er utvidet med:

- `shadowLift` (lys og mørk)
- `page` (`--page`, `68rem`)
- `cardMinH` (`--card-min-h`: `0px` under 640 px, `8.75rem` fra 640 px)

Skygger i TypeScript-filen skrives uten ledende null (`.06`), slik filen gjør i dag. CSS-filen bruker ledende null (`0.06`). Verdien er den samme.

Tema-CSS bruker sans-stakken uten next/font-variabelen. wim.fm kan fortsette å sette sitt eget prefiks i egen CSS. Verdien med prefiks ligger i primitive som `fontFamily.sansWimFm`, men er ikke en CSS-variabel.

## Tokens

Tre lag:

| Lag | Fil | Innhold |
|---|---|---|
| Primitive | `primitive.json` | Rå verdier: farge, skrift, radius, skygge, mål, knekkpunkt |
| Semantisk | `semantic.json` | Mening. Referanser skrives `{color.light.muted}`. Par er `lys \| mørk` |
| Komponent | `component.json` | `.panel`, `.cards` og `.card` |

Bygget skriver CSS-variablene sidene allerede bruker. Lys ligger på `:root`. Mørkt ligger i `prefers-color-scheme: dark`.

Domenetekst er bevisst samme farge som `--muted`. I CSS er `--domain` et alias til `var(--muted)`.

## Kontrast

Tekst, inkludert muted og domene, skal være minst 4,5:1 mot flaten den står på.

Domene på kort (`--muted` på `--surface-2`) er 5,71:1 lyst og 6,48:1 mørkt.

Kjent unntak: `--border` på `--surface-2` er under 3:1 (2,88 lyst, 2,93 mørkt). Det er en hårstrek, ikke tekst. Tegn hårstreker på `--bg` eller `--surface`. CI godtar bare dette paret som unntak.

## Fonter

| Fil | Akser | Vekter temaet bruker |
|---|---|---|
| `fonts/IBMPlexSans-Var-Roman.woff2` | wght 100–700, wdth 85–100 | 400 og 560 |
| `fonts/IBMPlexMono-Var-Roman.woff2` | wght 100–700 | 400 og 560 |

Kursiv er ikke med. Lisensen er `fonts/OFL.txt` (SIL Open Font License 1.1, reservert navn Plex).

`--mono` er systemstakken (`ui-monospace`, SFMono, Cascadia Mono, Menlo, Consolas). IBM Plex Mono ligger i repoet så en side kan hoste den selv, men variabelen peker ikke på den.

## Katalog

`catalog/index.html` viser farger, skrift, radius, skygge, panel og kort. Åpne filen via en statisk server fra repo-roten, så fontstiene treffer. Siden følger systemets lyse eller mørke tema. Flisene viser begge palettene uansett.

Eksempelinnholdet er nøytralt (`example.org` og liknende). Ikke legg inn private adresser, vertsnavn eller steder.

## Versjoner

Følg semver. En endring som påvirker `dist/0x2a.css` krever ny versjon.

- Patch (0.1.x): retting uten visuell endring, for eksempel sjekksum eller dokumentasjon.
- Minor (0.x.0): nye tokens eller komponenter som er bakoverkompatible.
- Major (1.0.0 og opp): brudd, for eksempel endret variabelnavn eller kortmål som endrer utseendet.

## Utgivelse

Ikke publiser fra en arbeidsgren. Etter merge til `main`:

1. Kjør workflowen `publish` manuelt fra `main` (bare `workflow_dispatch`). Skriv versjonen fra `package.json` for å bekrefte.
2. Workflowen krever hemmeligheten `NPM_TOKEN`, publiserer `0x2a-theme` til npm med provenance, tagger `vX.Y.Z` og lager en GitHub Release med `dist/0x2a.css` og sjekksummen.

Samme steg kan gjøres for hånd:

```bash
git tag -a v0.1.0 -m "v0.1.0"
git push origin v0.1.0
gh release create v0.1.0 dist/0x2a.css dist/0x2a.css.sha256 --title "v0.1.0" --notes "Se CHANGELOG.md."
npm publish --provenance
```

Denne versjonen er ikke tagget, ikke gitt ut og ikke publisert til npm.

## Lisens

Koden er [MIT](LICENSE). Wim kan bytte kodelisens før første utgivelse. Fontene forblir OFL, også når de følger med pakken. Se `fonts/OFL.txt`.

## Ikke med i 0.1.0

- Værscene og stedsspesifikke farger.
- `@font-face` med hardkodet sti i tema-CSS.
- Flere tema enn Skumring.
- Portal-variant av kortet.
