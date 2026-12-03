import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderCatalog } from './lib/catalog.mjs';
import { renderCss } from './lib/css.mjs';
import { renderDesignTs } from './lib/design-ts.mjs';
import { loadTheme, repoRoot } from './lib/tokens.mjs';

const outputs = (dir) => ({
  css: join(dir, 'dist', '0x2a.css'),
  sha: join(dir, 'dist', '0x2a.css.sha256'),
  design: join(dir, 'dist', 'design.ts'),
  catalog: join(dir, 'catalog', 'index.html'),
});

function renderAll(theme) {
  const css = renderCss(theme);
  const hash = createHash('sha256').update(css).digest('hex');
  return {
    css,
    sha: `${hash}  0x2a.css\n`,
    design: renderDesignTs(theme),
    catalog: renderCatalog(theme),
  };
}

function firstDiff(actual, expected) {
  const a = actual.split('\n');
  const b = expected.split('\n');
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i += 1) {
    if (a[i] !== b[i]) {
      return `linje ${i + 1}\n  innchecket: ${a[i] ?? '(mangler)'}\n  bygget:     ${b[i] ?? '(mangler)'}`;
    }
  }
  return 'ulikt innhold';
}

function check(theme) {
  const root = repoRoot();
  const dir = mkdtempSync(join(tmpdir(), '0x2a-theme-'));
  try {
    const fresh = renderAll(theme);
    mkdirSync(join(dir, 'dist'), { recursive: true });
    mkdirSync(join(dir, 'catalog'), { recursive: true });
    const built = outputs(dir);
    writeFileSync(built.css, fresh.css);
    writeFileSync(built.sha, fresh.sha);
    writeFileSync(built.design, fresh.design);
    writeFileSync(built.catalog, fresh.catalog);

    const files = [
      ['dist/0x2a.css', outputs(root).css, built.css],
      ['dist/0x2a.css.sha256', outputs(root).sha, built.sha],
      ['dist/design.ts', outputs(root).design, built.design],
      ['catalog/index.html', outputs(root).catalog, built.catalog],
    ];
    const problems = [];
    for (const [label, committed, generated] of files) {
      let actual;
      let expected;
      try {
        actual = readFileSync(committed, 'utf8');
        expected = readFileSync(generated, 'utf8');
      } catch {
        problems.push(`${label} mangler`);
        continue;
      }
      if (actual !== expected) problems.push(`${label} er ikke i synk\n${firstDiff(actual, expected)}`);
    }
    if (problems.length > 0) {
      console.error(problems.join('\n\n'));
      process.exit(1);
    }
    console.log('dist og katalog er i synk med tokens.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function write(theme) {
  const root = repoRoot();
  const fresh = renderAll(theme);
  mkdirSync(join(root, 'dist'), { recursive: true });
  mkdirSync(join(root, 'catalog'), { recursive: true });
  const target = outputs(root);
  writeFileSync(target.css, fresh.css);
  writeFileSync(target.sha, fresh.sha);
  writeFileSync(target.design, fresh.design);
  writeFileSync(target.catalog, fresh.catalog);
  console.log('Skrev dist/0x2a.css');
  console.log('Skrev dist/0x2a.css.sha256');
  console.log('Skrev dist/design.ts');
  console.log('Skrev catalog/index.html');
}

const checkMode = process.argv.includes('--check');
const theme = loadTheme();
if (checkMode) check(theme);
else write(theme);
