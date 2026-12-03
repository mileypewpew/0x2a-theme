import { leaves } from './tokens.mjs';

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function formatLeaf(value) {
  if (Array.isArray(value)) return value.join(' · ');
  return String(value);
}

function formatResolved(value, resolve) {
  if (Array.isArray(value)) return value.join(' · ');
  if (typeof value !== 'string') return formatLeaf(value);
  try {
    const resolved = resolve(value);
    if (resolved && typeof resolved === 'object' && 'light' in resolved) {
      return `${resolved.light} / ${resolved.dark}`;
    }
    if (typeof resolved === 'string') return resolved;
  } catch {
    return value;
  }
  return String(value);
}

function table(rows) {
  const body = rows.map(([label, ...cells]) => {
    const tds = cells.map((cell) => `<td><code>${esc(cell)}</code></td>`).join('');
    return `            <tr><th scope="row"><code>${esc(label)}</code></th>${tds}</tr>`;
  }).join('\n');
  return `        <div class="table-wrap">
          <table>
            <thead>
              <tr><th scope="col">Token</th><th scope="col">Verdi</th></tr>
            </thead>
            <tbody>
${body}
            </tbody>
          </table>
        </div>`;
}

function layerSection(id, title, comment, rows) {
  return `      <section aria-labelledby="${id}">
        <h2 id="${id}">${esc(title)}</h2>
        <p class="note">${esc(comment)}</p>
${table(rows)}
      </section>`;
}

function chipClass(mode, name) {
  return `chip-${mode}-${name}`;
}

function swatch(name, light, dark) {
  return `          <li class="swatch">
            <span class="chips" aria-hidden="true">
              <span class="chip ${chipClass('light', name)}"></span>
              <span class="chip ${chipClass('dark', name)}"></span>
            </span>
            <span class="swatch-text">
              <span class="token">--${esc(name)}</span>
              <span class="hex">Lyst ${esc(light)}</span>
              <span class="hex">Mørkt ${esc(dark)}</span>
            </span>
          </li>`;
}

function chipCss(colors) {
  const rules = [];
  for (const name of Object.keys(colors.light)) {
    rules.push(`.${chipClass('light', name)} { background-color: ${colors.light[name]}; }`);
    rules.push(`.${chipClass('dark', name)} { background-color: ${colors.dark[name]}; }`);
  }
  return rules.join('\n');
}

export function renderCatalog(theme) {
  const { version, primitive: p, semantic, component, color, resolve } = theme;
  const swatches = Object.keys(color.light).map((key) => swatch(key, color.light[key], color.dark[key])).join('\n');

  const primitiveRows = leaves(p).map(([path, value]) => [path, formatLeaf(value)]);
  const semanticRows = leaves(semantic).map(([path, value]) => [path, formatLeaf(value), formatResolved(value, resolve)]);
  const componentRows = leaves(component).map(([path, value]) => [path, formatLeaf(value)]);

  const semanticTable = semanticRows.map(([label, source, resolved]) => {
    return `            <tr><th scope="row"><code>${esc(label)}</code></th><td><code>${esc(source)}</code></td><td><code>${esc(resolved)}</code></td></tr>`;
  }).join('\n');

  const html = `<!DOCTYPE html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Skumring — 0x2a-theme</title>
    <meta name="description" content="Katalog for 0x2a-theme ${esc(version)}, temaet Skumring.">
    <link rel="stylesheet" href="../dist/0x2a.css">
    <link rel="stylesheet" href="catalog.css">
    <style>
${chipCss(color)}
    </style>
  </head>
  <body>
    <header class="wrap">
      <p class="kicker">0x2a-theme ${esc(version)}</p>
      <h1>Skumring</h1>
      <p class="scheme">Aktivt tema: <span class="only-light">lyst</span><span class="only-dark">mørkt</span></p>
      <p class="intro">Katalog over tokens og komponenter. Teksten under er nøytralt eksempelinnhold.</p>
    </header>
    <main>
      <div class="wrap">
        <section aria-labelledby="panel-tittel">
          <div class="panel">
            <h2 id="panel-tittel">Eksempelpanel</h2>
            <ul class="cards">
              <li>
                <a class="card" href="https://example.org/">
                  <h3>Første kort</h3>
                  <p class="summary">En kort beskrivelse av eksempelet.</p>
                  <span class="url">example.org</span>
                </a>
              </li>
              <li>
                <a class="card" href="https://example.com/">
                  <h3>Andre kort</h3>
                  <p class="summary">En litt lengre beskrivelse som går over to linjer, så rutenettet kan vise ulik mengde tekst.</p>
                  <span class="url">example.com</span>
                </a>
              </li>
              <li>
                <a class="card" href="https://example.net/">
                  <h3>Tredje kort</h3>
                  <p class="summary">Domenet ligger rett under teksten, i grått og uten understrek.</p>
                  <span class="url">example.net</span>
                </a>
              </li>
            </ul>
          </div>
          <p class="note">Hviletilstand. Hover løfter kortet ${esc(p.motion['hover-lift'].replace(/^-/, ''))} (${esc(p.motion.duration)}) og legger en aksentring med skygge-løft. Fokus er ${esc(p.space['3'])} aksent, ${esc(p.space['3'])} utenfor. Redusert bevegelse slår av løftet. Hele kortet er én lenke, med tittel og domene i navnet.</p>
        </section>

        <section aria-labelledby="farger">
          <h2 id="farger">Farger</h2>
          <p class="note">Hver flis viser lyst og mørkt, uavhengig av aktivt tema. Domenetekst bruker samme farge som muted.</p>
          <ul class="swatches">
${swatches}
          </ul>
        </section>

        <section aria-labelledby="typografi">
          <h2 id="typografi">Typografi</h2>
          <p class="type-sample type-body">IBM Plex Sans, vekt ${esc(p.fontWeight.regular)}. Skriftprøve: æ, ø, å og ÆØÅ.</p>
          <p class="type-sample type-title">IBM Plex Sans, vekt ${esc(p.fontWeight.medium)}. Titler bruker denne vekten.</p>
          <p class="type-sample type-small">Dempet tekst i ${esc(p.fontSize.sm)}, samme størrelse som beskrivelse og domene.</p>
          <p class="type-sample type-mono">--mono: ui-monospace, SFMono-Regular, Cascadia Mono, Menlo, Consolas.</p>
          <p class="type-sample type-plex-mono">IBM Plex Mono, vekt ${esc(p.fontWeight.regular)} og ${esc(p.fontWeight.medium)}. Filen ligger i repoet. Variabelen --mono peker fortsatt på systemstakken.</p>
        </section>

        <section aria-labelledby="form">
          <h2 id="form">Radius og skygge</h2>
          <div class="specimens">
            <figure class="specimen">
              <div class="specimen-box"></div>
              <figcaption>Radius ${esc(p.radius.lg)}. Høyden er kortets minsteverdi fra ${esc(p.breakpoint['card-min-h'])}.</figcaption>
            </figure>
            <figure class="specimen">
              <div class="specimen-box specimen-shadow"></div>
              <figcaption>Skygge, aktivt tema.</figcaption>
            </figure>
            <figure class="specimen">
              <div class="specimen-box specimen-lift"></div>
              <figcaption>Skygge-løft, aktivt tema.</figcaption>
            </figure>
          </div>
        </section>

${layerSection('primitive', 'Primitive tokens', semanticPrimitiveComment(p), primitiveRows)}

        <section aria-labelledby="semantisk">
          <h2 id="semantisk">Semantiske tokens</h2>
          <p class="note">${esc(semantic._comment)}</p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th scope="col">Token</th><th scope="col">Kilde</th><th scope="col">Verdi</th></tr>
              </thead>
              <tbody>
${semanticTable}
              </tbody>
            </table>
          </div>
        </section>

${layerSection('komponent', 'Komponent-tokens', component._comment, componentRows)}
      </div>
    </main>
    <footer class="wrap">
      <p>IBM Plex Sans og IBM Plex Mono er lisensiert under <a href="../fonts/OFL.txt">SIL Open Font License</a>. Koden i repoet er MIT. Tema-CSS har ingen @font-face.</p>
    </footer>
  </body>
</html>
`;

  for (const [path] of [...primitiveRows, ...semanticRows, ...componentRows]) {
    if (!html.includes(`<code>${esc(path)}</code>`)) {
      throw new Error(`Katalogen mangler token ${path}`);
    }
  }
  return html;
}

function semanticPrimitiveComment(primitive) {
  return primitive._comment;
}
