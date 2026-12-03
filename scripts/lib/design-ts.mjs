/** wim.fm skriver skygge uten ledende null. Verdien er den samme som i CSS. */
export function designShadow(value) {
  return value.replace(/\/ 0\./g, '/ .');
}

function tsString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function firstFamily(stack) {
  const match = stack.match(/^"([^"]+)"/);
  if (!match) throw new Error('Fant ikke skriftfamilien i sans-stakken');
  return match[1];
}

const COLOR_FIELDS = [
  ['bg', 'bg'],
  ['surface', 'surface'],
  ['surface2', 'surface-2'],
  ['text', 'text'],
  ['muted', 'muted'],
  ['border', 'border'],
  ['accent', 'accent'],
  ['accentText', 'accent-text'],
  ['accentSoft', 'accent-soft'],
  ['good', 'good'],
  ['goodSoft', 'good-soft'],
  ['bad', 'bad'],
  ['badSoft', 'bad-soft'],
  ['mid', 'mid'],
];

function colorObject(colors) {
  return COLOR_FIELDS.map(([key, token]) => `    ${key}: ${tsString(colors[token])},`).join('\n');
}

/**
 * Samme form som design.ts i wim.fm, utvidet med shadowLift, page (--page)
 * og cardMinH (--card-min-h).
 */
export function renderDesignTs(theme) {
  const { version, primitive: p, component: c, color } = theme;
  const family = firstFamily(p.fontFamily.sans);
  if (family !== p.themeName && family !== 'IBM Plex Sans') {
    throw new Error(`Uventet skriftfamilie: ${family}`);
  }

  return `/**
 * Skumring-tokens fra 0x2a-theme ${version}.
 * Generert av scripts/generate-design-ts.mjs. Ikke rediger for hånd.
 * Samme form som design.ts i wim.fm, utvidet med shadowLift, page (--page)
 * og cardMinH (--card-min-h).
 *
 * Skygge-strenger bruker skrivemåten uten ledende null (\`.06\`).
 * CSS-filen bruker ledende null (\`0.06\`). Verdien er den samme.
 *
 * \`--border\` på \`--surface-2\` er under 3:1 i begge tema.
 * Tegn hårstreker på \`--bg\` eller \`--surface\`.
 */
export const design = {
  name: ${tsString(p.themeName)},
  fontFamily: ${tsString(family)},
  fontDisplay: ${tsString(p.fontDisplay)},
  radius: ${tsString(p.radius.lg)},
  shadow: {
    light: ${tsString(designShadow(p.shadow.light))},
    dark: ${tsString(designShadow(p.shadow.dark))},
  },
  shadowLift: {
    light: ${tsString(designShadow(p.shadowLift.light))},
    dark: ${tsString(designShadow(p.shadowLift.dark))},
  },
  mono: ${tsString(p.fontFamily.mono)},
  sans: ${tsString(p.fontFamily.sans)},
  maxWidth: ${tsString(p.size.maxw)},
  maxWidthPortal: ${tsString(p.size['maxw-portal'])},
  page: ${tsString(p.size.page)},
  cardMinH: {
    base: ${tsString(c.card['min-height'].default)},
    from640: ${tsString(c.card['min-height']['from-640'])},
    breakpoint: ${tsString(p.breakpoint['card-min-h'])},
  },
  cardBorder: ${tsString(p.borderWidth.default)},
  cardBorderStrong: ${tsString(p.borderWidth.strong)},
  cardBorderPortal: ${tsString(p.borderWidth.strong)},
  light: {
${colorObject(color.light)}
  },
  dark: {
${colorObject(color.dark)}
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
`;
}
