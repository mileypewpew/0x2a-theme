/**
 * Skumring-tokens fra 0x2a-theme 0.1.0.
 * Generert av scripts/generate-design-ts.mjs. Ikke rediger for hånd.
 * Samme form som design.ts i wim.fm, utvidet med shadowLift, page (--page)
 * og cardMinH (--card-min-h).
 *
 * Skygge-strenger bruker skrivemåten uten ledende null (`.06`).
 * CSS-filen bruker ledende null (`0.06`). Verdien er den samme.
 *
 * `--border` på `--surface-2` er under 3:1 i begge tema.
 * Tegn hårstreker på `--bg` eller `--surface`.
 */
export const design = {
  name: 'Skumring',
  fontFamily: 'IBM Plex Sans',
  fontDisplay: 'swap',
  radius: '20px',
  shadow: {
    light: '0 1px 2px rgb(25 26 46 / .06)',
    dark: '0 1px 2px rgb(0 0 0 / .35)',
  },
  shadowLift: {
    light: '0 2px 6px rgb(25 26 46 / .05), 0 12px 32px rgb(25 26 46 / .08)',
    dark: '0 2px 6px rgb(0 0 0 / .3), 0 12px 32px rgb(0 0 0 / .35)',
  },
  mono: 'ui-monospace, "SFMono-Regular", "Cascadia Mono", Menlo, Consolas, monospace',
  sans: '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  maxWidth: '860px',
  maxWidthPortal: '900px',
  page: '68rem',
  cardMinH: {
    base: '0px',
    from640: '8.75rem',
    breakpoint: '640px',
  },
  cardBorder: '1px',
  cardBorderStrong: '2px',
  cardBorderPortal: '2px',
  light: {
    bg: '#f5f5fa',
    surface: '#ffffff',
    surface2: '#ecebf5',
    text: '#191a2e',
    muted: '#575a72',
    border: '#868aa3',
    accent: '#5a4bd1',
    accentText: '#ffffff',
    accentSoft: '#e8e5fc',
    good: '#1d6b45',
    goodSoft: '#e0f2e8',
    bad: '#b42335',
    badSoft: '#fbe4e7',
    mid: '#8a5100',
  },
  dark: {
    bg: '#11131c',
    surface: '#181b27',
    surface2: '#212534',
    text: '#e8e9f3',
    muted: '#a4a8c0',
    border: '#666b8a',
    accent: '#a9a2ff',
    accentText: '#16123d',
    accentSoft: '#2a2752',
    good: '#7bd8a4',
    goodSoft: '#173426',
    bad: '#ff8d9c',
    badSoft: '#3c1b23',
    mid: '#f3c06b',
  },
} as const;

export const colorVars = {
  bg: '--bg',
  surface: '--surface',
  surface2: '--surface-2',
  text: '--text',
  muted: '--muted',
  border: '--border',
  accent: '--accent',
  accentText: '--accent-text',
  accentSoft: '--accent-soft',
  good: '--good',
  goodSoft: '--good-soft',
  bad: '--bad',
  badSoft: '--bad-soft',
  mid: '--mid',
} as const;

export type ThemeName = 'light' | 'dark';
export type ColorToken = keyof typeof design.light;
