/**
 * Lager og sjekker components/weather-card/SHA256SUMS.
 * Alle filer i mappen unntatt SHA256SUMS selv. Stier sortert, LF.
 *
 *   node scripts/weather-card-sums.mjs
 *   node scripts/weather-card-sums.mjs --check
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../components/weather-card/", import.meta.url));
const sumsPath = join(root, "SHA256SUMS");

function filesIn(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...filesIn(abs));
    else out.push(abs);
  }
  return out;
}

function digest(abs) {
  return createHash("sha256").update(readFileSync(abs)).digest("hex");
}

function listing() {
  return filesIn(root)
    .filter((abs) => abs !== sumsPath)
    .map((abs) => relative(root, abs).split("\\").join("/"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((rel) => `${digest(join(root, rel))}  ${rel}`)
    .join("\n")
    .concat("\n");
}

const next = listing();
const check = process.argv.includes("--check");

if (!check) {
  writeFileSync(sumsPath, next);
  process.stdout.write(`skrev ${relative(process.cwd(), sumsPath)}\n`);
} else {
  const current = readFileSync(sumsPath, "utf8");
  if (current !== next) {
    process.stderr.write("SHA256SUMS avviker fra filene i components/weather-card/.\n");
    process.stderr.write("Kjør node scripts/weather-card-sums.mjs og sjekk inn fila.\n");
    process.exit(1);
  }
  process.stdout.write("SHA256SUMS er i synk.\n");
}
