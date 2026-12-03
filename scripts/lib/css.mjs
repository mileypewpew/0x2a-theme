/** CSS-variabler som temalagets fargenøkler mappes til. */
const COLOR_VAR = {
  bg: '--bg',
  surface: '--surface',
  'surface-2': '--surface-2',
  text: '--text',
  muted: '--muted',
  border: '--border',
  accent: '--accent',
  'accent-text': '--accent-text',
  'accent-soft': '--accent-soft',
  good: '--good',
  'good-soft': '--good-soft',
  bad: '--bad',
  'bad-soft': '--bad-soft',
  mid: '--mid',
  domain: '--domain',
};

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: ventet ${JSON.stringify(expected)}, fikk ${JSON.stringify(actual)}`);
  }
}

function colorBlock(colors, keys, indent) {
  return keys.map((key) => `${indent}${COLOR_VAR[key]}: ${colors[key]};`).join('\n');
}

/**
 * Skriver dist/0x2a.css fra tokenene.
 * Komponentreglene følger de godkjente målene: 20 px padding, radius 20 px,
 * --card-min-h 0 px under 640 px og 8.75rem fra 640 px, grått .url rett under beskrivelsen.
 * Ingen @font-face og ingen portal-variant av kortet.
 */
export function renderCss(theme) {
  const { version, primitive: p, component: c, color } = theme;
  const colorKeys = Object.keys(color.light).filter((key) => key !== 'domain');

  assertEqual(c.card['min-height'].default, '0px', 'card.min-height.default');
  assertEqual(c.card['min-height']['from-640'], p.size['card-min-h'], 'card.min-height.from-640');
  assertEqual(c.card.gap, p.space['8'], 'card.gap');
  assertEqual(c.card.padding, p.space['20'], 'card.padding');
  assertEqual(c.cards.gap, p.space['16'], 'cards.gap');
  assertEqual(c.card.title['font-size'], p.fontSize.md, 'card.title.font-size');
  assertEqual(c.card.title['line-height'], p.lineHeight.title, 'card.title.line-height');
  assertEqual(c.card.summary['font-size'], p.fontSize.sm, 'card.summary.font-size');
  assertEqual(c.card.summary['line-height'], p.lineHeight.snug, 'card.summary.line-height');
  assertEqual(c.card.domain['font-size'], p.fontSize.sm, 'card.domain.font-size');
  assertEqual(c.card.domain['font-weight'], p.fontWeight.regular, 'card.domain.font-weight');
  assertEqual(c.card.domain['line-height'], p.lineHeight.snug, 'card.domain.line-height');
  assertEqual(c.card.domain['css-class'], 'url', 'card.domain.css-class');
  assertEqual(c.card['css-class'], 'card', 'card.css-class');
  assertEqual(c.panel['css-class'], 'panel', 'panel.css-class');
  assertEqual(c.cards['css-class'], 'cards', 'cards.css-class');
  if (!c.cards.columns.includes(p.size['card-min-width'])) {
    throw new Error('cards.columns mangler size.card-min-width');
  }
  assertEqual(
    c.card.hover.transition,
    `transform, background-color, box-shadow; ${p.motion.duration} ${p.motion.easing}`,
    'card.hover.transition',
  );
  assertEqual(c.card.hover.transform, `translateY(${p.motion['hover-lift']})`, 'card.hover.transform');
  assertEqual(c.card['focus-visible'].outline, `${p.space['3']} solid var(--accent)`, 'card.focus-visible.outline');
  assertEqual(c.card['focus-visible']['outline-offset'], p.space['3'], 'card.focus-visible.outline-offset');
  assertEqual(c.card.title['css-selector'], '.card h3', 'card.title.css-selector');
  assertEqual(theme.resolve(c.card.title['font-weight']), p.fontWeight.medium, 'card.title.font-weight');
  assertEqual(theme.resolve(c.card.title['letter-spacing']), p.letterSpacing.tight, 'card.title.letter-spacing');
  assertEqual(theme.resolve(c.panel['title-size']), p.fontSize['panel-title'], 'panel.title-size');
  assertEqual(c.card['reduced-motion'].transition, 'none', 'card.reduced-motion.transition');
  assertEqual(c.card['reduced-motion']['hover-transform'], 'none', 'card.reduced-motion.hover-transform');

  const titleWeight = theme.resolve(c.card.title['font-weight']);
  const titleTracking = theme.resolve(c.card.title['letter-spacing']);
  const panelTitle = theme.resolve(c.panel['title-size']);
  const duration = p.motion.duration;
  const easing = p.motion.easing;

  const css = `/* 0x2a-theme ${version} — Skumring
   Generert av scripts/build.mjs fra tokens/themes/skumring/.
   Ikke rediger for hånd.
   Ingen @font-face: siden hoster skriften selv.
   --border på --surface-2 er under 3:1. Tegn hårstreker på --bg eller --surface. */

:root {
  color-scheme: light;
${colorBlock(color.light, colorKeys, '  ')}
  --domain: var(--muted);
  --radius: ${p.radius.lg};
  --shadow: ${p.shadow.light};
  --shadow-lift: ${p.shadowLift.light};
  --sans: ${p.fontFamily.sans};
  --mono: ${p.fontFamily.mono};
  --maxw: ${p.size.maxw};
  --maxw-portal: ${p.size['maxw-portal']};
  --card-border: ${p.borderWidth.default};
  --card-border-strong: ${p.borderWidth.strong};
  --card-border-portal: ${p.borderWidth.strong};
  --page: ${p.size.page};
  --card-min-h: ${c.card['min-height'].default};
}

@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
${colorBlock(color.dark, colorKeys, '    ')}
    --shadow: ${p.shadow.dark};
    --shadow-lift: ${p.shadowLift.dark};
  }
}

.panel {
  background:
    radial-gradient(120% 140% at 0% 0%, var(--accent-soft) 0%, transparent 55%),
    var(--surface);
  border: var(--card-border) solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: ${c.panel.padding};
}

.panel h2 {
  margin: 0;
  font-size: ${panelTitle};
  font-weight: ${titleWeight};
  letter-spacing: ${titleTracking};
  line-height: ${p.lineHeight.tight};
}

.cards {
  list-style: none;
  display: ${c.cards.display};
  grid-template-columns: ${c.cards.columns};
  align-items: ${c.cards.align};
  gap: ${c.cards.gap};
  margin: ${c.cards.margin};
  padding: ${c.cards.padding};
}

/* Listeelementet er flex, så lenken fyller cellen og kortene blir like høye. */
.cards > li {
  display: flex;
  min-width: 0;
}

.card {
  position: relative;
  display: ${c.card.display};
  flex: 1 1 auto;
  flex-direction: ${c.card.direction};
  align-items: ${c.card.align};
  gap: ${c.card.gap};
  width: 100%;
  height: 100%;
  min-height: var(--card-min-h);
  min-width: 0;
  padding: ${c.card.padding};
  background: ${c.card.background};
  color: ${c.card.color};
  text-decoration: ${c.card['text-decoration']};
  border-radius: var(--radius);
  transition:
    transform ${duration} ${easing},
    background-color ${duration} ${easing},
    box-shadow ${duration} ${easing};
}

.card:hover {
  background: ${c.card.hover.background};
  transform: ${c.card.hover.transform};
  box-shadow: ${c.card.hover['box-shadow']};
}

.card:focus-visible {
  outline: ${c.card['focus-visible'].outline};
  outline-offset: ${c.card['focus-visible']['outline-offset']};
  z-index: 1;
}

.card h3,
.card p {
  margin: 0;
  overflow-wrap: break-word;
}

.card h3 {
  font-size: ${c.card.title['font-size']};
  font-weight: ${titleWeight};
  letter-spacing: ${titleTracking};
  line-height: ${c.card.title['line-height']};
}

.summary {
  color: ${c.card.summary.color};
  font-size: ${c.card.summary['font-size']};
  line-height: ${c.card.summary['line-height']};
}

.card .url {
  color: ${c.card.domain.color};
  font-size: ${c.card.domain['font-size']};
  font-weight: ${c.card.domain['font-weight']};
  line-height: ${c.card.domain['line-height']};
  text-decoration: ${c.card.domain['text-decoration']};
  overflow-wrap: anywhere;
}

@media (min-width: ${p.breakpoint['card-min-h']}) {
  :root {
    --card-min-h: ${c.card['min-height']['from-640']};
  }
}

@media (min-width: ${p.breakpoint.panel}) {
  .panel {
    padding: ${c.panel['padding-from-960']};
  }
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition: ${c.card['reduced-motion'].transition};
  }

  .card:hover {
    transform: ${c.card['reduced-motion']['hover-transform']};
  }
}
`;

  if (/^@font-face\b/m.test(css)) throw new Error('dist/0x2a.css skal ikke ha @font-face');
  if (css.includes('.card-portal')) throw new Error('dist/0x2a.css skal ikke ha en portal-variant');
  for (const selector of ['.panel', '.cards', '.card', '.summary', '.url']) {
    if (!css.includes(selector)) throw new Error(`dist/0x2a.css mangler ${selector}`);
  }
  if (c.panel.background !== 'radial-gradient(120% 140% at 0% 0%, var(--accent-soft) 0%, transparent 55%), var(--surface)') {
    throw new Error('panel.background avviker fra kjent verdi');
  }
  return css;
}
