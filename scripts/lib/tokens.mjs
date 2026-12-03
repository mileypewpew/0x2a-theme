import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const themeDir = join(root, 'tokens', 'themes', 'skumring');

export function repoRoot() {
  return root;
}

function readJson(name) {
  return JSON.parse(readFileSync(join(themeDir, name), 'utf8'));
}

function getPath(obj, path) {
  let acc = obj;
  for (const key of path.split('.')) {
    if (acc == null || typeof acc !== 'object' || !(key in acc)) return undefined;
    acc = acc[key];
  }
  return acc;
}

function lookupRaw(path, primitive, semantic) {
  const fromSemantic = getPath(semantic, path);
  if (fromSemantic !== undefined) return fromSemantic;
  const fromPrimitive = getPath(primitive, path);
  if (fromPrimitive !== undefined) return fromPrimitive;
  throw new Error(`Ukjent tokenreferanse {${path}}`);
}

/** Løser {sti} og «lys | mørk». Par blir { light, dark }. */
export function resolveValue(value, primitive, semantic, stack = []) {
  if (typeof value !== 'string') return value;
  const whole = value.match(/^\{([^}]+)\}$/);
  if (whole) {
    const path = whole[1];
    if (stack.includes(path)) throw new Error(`Syklus i {${path}}`);
    const raw = lookupRaw(path, primitive, semantic);
    return resolveValue(raw, primitive, semantic, [...stack, path]);
  }
  if (value.includes(' | ')) {
    const parts = value.split(' | ');
    if (parts.length !== 2) throw new Error(`Ugyldig par: ${value}`);
    return {
      light: resolveValue(parts[0].trim(), primitive, semantic, stack),
      dark: resolveValue(parts[1].trim(), primitive, semantic, stack),
    };
  }
  if (value.includes('{')) {
    return value.replace(/\{([^}]+)\}/g, (_, path) => {
      const resolved = resolveValue(`{${path}}`, primitive, semantic, stack);
      if (typeof resolved !== 'string') {
        throw new Error(`Par-token {${path}} kan ikke settes inn i en streng`);
      }
      return resolved;
    });
  }
  return value;
}

export function leaves(obj, prefix = '') {
  const out = [];
  for (const [key, value] of Object.entries(obj)) {
    if (key === '_comment') continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) {
      out.push([path, value]);
    } else if (value && typeof value === 'object') {
      out.push(...leaves(value, path));
    } else {
      out.push([path, value]);
    }
  }
  return out;
}

function pair(value, label) {
  if (!value || typeof value !== 'object' || typeof value.light !== 'string' || typeof value.dark !== 'string') {
    throw new Error(`${label} må løses til lys og mørk`);
  }
  return value;
}

export function loadTheme() {
  const primitive = readJson('primitive.json');
  const semantic = readJson('semantic.json');
  const component = readJson('component.json');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const resolve = (value) => resolveValue(value, primitive, semantic);

  const color = { light: {}, dark: {} };
  for (const [key, raw] of Object.entries(semantic.color)) {
    const resolved = pair(resolve(raw), `color.${key}`);
    color.light[key] = resolved.light;
    color.dark[key] = resolved.dark;
  }

  if (color.light.domain !== color.light.muted || color.dark.domain !== color.dark.muted) {
    throw new Error('color.domain skal være samme verdi som color.muted');
  }

  const version = pkg.version;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('package.json mangler semver-versjon');
  }

  return { version, primitive, semantic, component, color, resolve };
}
