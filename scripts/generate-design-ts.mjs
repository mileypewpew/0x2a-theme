import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDesignTs } from './lib/design-ts.mjs';
import { loadTheme, repoRoot } from './lib/tokens.mjs';

const theme = loadTheme();
const dir = join(repoRoot(), 'dist');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'design.ts'), renderDesignTs(theme));
console.log('Skrev dist/design.ts');
