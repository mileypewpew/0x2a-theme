import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadTheme, repoRoot } from './lib/tokens.mjs';

const TEXT_AA = 4.5;

/** Tekstpar som skal holde WCAG AA. Domenetekst er samme farge som muted. */
const TEXT_PAIRS = [
  ['text', 'bg', 'Brødtekst på side'],
  ['text', 'surface', 'Brødtekst på panelflate'],
  ['text', 'surface-2', 'Brødtekst på kort'],
  ['muted', 'bg', 'Dempet tekst på side'],
  ['muted', 'surface', 'Dempet tekst på flate ved hover'],
  ['muted', 'surface-2', 'Domene og beskrivelse på kort'],
  ['accent', 'bg', 'Aksent på side'],
  ['accent', 'surface', 'Aksent på flate'],
  ['accent', 'surface-2', 'Aksent på kort'],
  ['accent-text', 'accent', 'Tekst på aksent'],
  ['good', 'bg', 'Status god på side'],
  ['good', 'good-soft', 'Status god på god-soft'],
  ['bad', 'bg', 'Status dårlig på side'],
  ['bad', 'bad-soft', 'Status dårlig på bad-soft'],
  ['mid', 'bg', 'Status midt på side'],
  ['mid', 'surface-2', 'Status midt på kort'],
  ['text', 'accent-soft', 'Tekst på accent-soft'],
  ['muted', 'accent-soft', 'Dempet tekst på accent-soft'],
];

/**
 * Eneste tillatte unntak: --border på --surface-2.
 * Det er en hårstrek, ikke tekst, og er under 3:1. Tegn hårstreker på --bg eller --surface.
 */
const EXCEPTIONS = [
  ['border', 'surface-2', 'Hårstrek på kortflate. Kjent unntak, under 3:1.'],
];

const HAIRLINE_INFO = [
  ['border', 'bg', 'Hårstrek på sideflate'],
  ['border', 'surface', 'Hårstrek på panel- og prøveflate'],
];

function channel(value) {
  const s = value / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const n = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(n)) throw new Error(`Ugyldig farge ${hex}`);
  const r = channel(parseInt(n.slice(0, 2), 16));
  const g = channel(parseInt(n.slice(2, 4), 16));
  const b = channel(parseInt(n.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

function fmt(ratio) {
  return ratio.toFixed(2);
}

const theme = loadTheme();
const css = readFileSync(join(repoRoot(), 'dist', '0x2a.css'), 'utf8');
const seen = new Set();
for (const mode of ['light', 'dark']) {
  for (const hex of Object.values(theme.color[mode])) {
    if (!seen.has(hex)) {
      seen.add(hex);
      if (!css.includes(hex)) throw new Error(`dist/0x2a.css mangler ${hex}`);
    }
  }
}

const failures = [];
const rows = [];

for (const [fg, bg, label] of TEXT_PAIRS) {
  const light = contrast(theme.color.light[fg], theme.color.light[bg]);
  const dark = contrast(theme.color.dark[fg], theme.color.dark[bg]);
  const ok = light >= TEXT_AA && dark >= TEXT_AA;
  rows.push({ kind: ok ? 'OK' : 'FEIL', light, dark, fg, bg, label });
  if (!ok) failures.push(`${label}: ${fmt(light)} lyst, ${fmt(dark)} mørkt`);
}

for (const [fg, bg, label] of EXCEPTIONS) {
  const light = contrast(theme.color.light[fg], theme.color.light[bg]);
  const dark = contrast(theme.color.dark[fg], theme.color.dark[bg]);
  rows.push({ kind: 'UNNTAK', light, dark, fg, bg, label });
}

for (const [fg, bg, label] of HAIRLINE_INFO) {
  const light = contrast(theme.color.light[fg], theme.color.light[bg]);
  const dark = contrast(theme.color.dark[fg], theme.color.dark[bg]);
  rows.push({ kind: 'INFO', light, dark, fg, bg, label });
}

const documented = theme.component.card.domain.contrast;
const domainLight = contrast(theme.color.light.muted, theme.color.light['surface-2']);
const domainDark = contrast(theme.color.dark.muted, theme.color.dark['surface-2']);
if (Math.abs(domainLight - documented.light.ratio) > 0.02 || Math.abs(domainDark - documented.dark.ratio) > 0.02) {
  failures.push(`Dokumentert domenekontrast stemmer ikke (${fmt(domainLight)} / ${fmt(domainDark)})`);
}

rows.sort((a, b) => Math.min(a.light, a.dark) - Math.min(b.light, b.dark));

for (const row of rows) {
  console.log(`${row.kind.padEnd(6)} ${fmt(row.light).padStart(5)}  ${fmt(row.dark).padStart(5)}  --${row.fg} på --${row.bg}  ${row.label}`);
}

const textRows = rows.filter((row) => row.kind === 'OK' || row.kind === 'FEIL');
const worst = textRows.reduce((low, row) => (Math.min(row.light, row.dark) < Math.min(low.light, low.dark) ? row : low));
console.log(`VERST  ${fmt(worst.light)} lyst / ${fmt(worst.dark)} mørkt  --${worst.fg} på --${worst.bg}`);

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
