import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** @typedef {typeof import('yaml')} Yaml */

const require = createRequire(import.meta.url);
const folder = process.argv[2];
const frontmatterPattern = /^(?:\uFEFF)?---[ \t]*(\r?\n)([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** @returns {Yaml} */
function loadYaml() {
  /** @type {{ packages: { 'node_modules/yaml': { version: string } } }} */
  const lockfile = require('../package-lock.json');
  const expected = lockfile.packages['node_modules/yaml'].version;
  try {
    /** @type {{ version: string }} */
    const installed = require('../node_modules/yaml/package.json');
    if (installed.version === expected) return require('../node_modules/yaml');
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'MODULE_NOT_FOUND') throw error;
  }
  throw new Error(`Packaging requires yaml@${expected}. Run npm ci in the repository root.`);
}

/**
 * @param {Yaml} yaml
 * @param {string} header
 */
function parseFrontmatter(yaml, header) {
  const lines = new yaml.LineCounter();
  const document = yaml.parseDocument(header, { lineCounter: lines, prettyErrors: false, strict: true, uniqueKeys: true });
  if (document.errors.length) throw new Error(`Invalid SKILL.md frontmatter: ${document.errors[0].message}`);
  if (!yaml.isMap(document.contents) || document.contents.flow) {
    throw new Error('SKILL.md frontmatter must be a YAML block mapping');
  }
  const indent = lines.linePos(document.contents.range[0]).col - 1;
  /** @type {Record<string, unknown>} */
  const fields = document.toJS({ maxAliasCount: 100 });
  return { fields, indent };
}

/**
 * @param {string} source
 * @param {unknown} trigger
 * @param {Yaml} yaml
 */
function generate(source, trigger, yaml) {
  const match = frontmatterPattern.exec(source);
  if (!match) throw new Error('SKILL.md must start with YAML frontmatter closed by a --- line');
  const [, newline, header] = match;
  const { fields, indent } = parseFrontmatter(yaml, header);
  if (Object.hasOwn(fields, 'when_to_use')) {
    throw new Error(`Remove when_to_use from skills/${folder}/SKILL.md; the package sets it from TRIGGER in scripts/package-mixdog.py`);
  }
  const added = `${' '.repeat(indent)}when_to_use: ${JSON.stringify(trigger)}${newline}`;
  // Check the header as the host will read it, including the inserted line.
  const packaged = parseFrontmatter(yaml, added + header).fields;
  if (typeof packaged.name !== 'string' || packaged.name.trim() !== folder) {
    throw new Error(`SKILL.md name must match the packaged folder: ${folder}`);
  }
  const { description, when_to_use: listing } = packaged;
  if (typeof description !== 'string' || !description.trim() || description.trim().length > 1024 || /[<>]/.test(description)) {
    throw new Error('SKILL.md description must be a nonempty string of at most 1024 UTF-16 code units without angle brackets');
  }
  if (typeof listing !== 'string' || !listing.trim() || listing.trim().length > 60 || /[<>]/.test(listing)) {
    throw new Error('TRIGGER must have 1-60 UTF-16 code units and no angle brackets');
  }
  const start = source.indexOf('\n') + 1;
  return source.slice(0, start) + added + source.slice(start);
}

/**
 * @param {string} source
 * @param {Yaml} yaml
 */
function checkYamlCharacters(source, yaml) {
  // YAML 1.2 §5.1 allows tab, LF and CR among the raw C0 controls.
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(source)) {
    throw new Error('YAML contains a non-printable character; use an escape in a double-quoted scalar');
  }
  // For JSON compatibility, these characters are allowed inside quoted scalars.
  const onlyInQuotes = /[\x7f-\x84\x86-\x9f\ufffe\uffff]/u;
  if (!onlyInQuotes.test(source)) return;
  let scalarContent = false;
  for (const token of new yaml.Lexer().lex(source)) {
    const type = scalarContent ? 'scalar' : yaml.CST.tokenType(token);
    if (onlyInQuotes.test(token) && type !== 'double-quoted-scalar' && type !== 'single-quoted-scalar') {
      throw new Error('YAML contains a non-printable character outside a quoted scalar');
    }
    scalarContent = token === yaml.CST.SCALAR;
  }
}

/**
 * @param {string} source
 * @param {Yaml} yaml
 */
function validateCodex(source, yaml) {
  checkYamlCharacters(source, yaml);
  const document = yaml.parseDocument(source);
  if (document.errors.length) throw document.errors[0];
  for (const warning of document.warnings) {
    // An unresolved tag can otherwise become an ordinary string in toJS().
    if (warning.code === 'TAG_RESOLVE_FAILED') throw warning;
    process.emitWarning(warning);
  }
  const fields = document.toJS()?.interface;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
    throw new Error('interface must be a mapping');
  }
  for (const key of ['display_name', 'short_description', 'default_prompt']) {
    const value = fields[key];
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`interface.${key} must be a nonempty string`);
    }
  }
}

const name = process.argv[3];
try {
  const yaml = loadYaml();
  const input = readFileSync(0);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  if (name === 'agents/openai.yaml') {
    validateCodex(decoder.decode(input), yaml);
  } else {
    const separator = input.indexOf(0x0a);
    /** @type {unknown} */
    const trigger = JSON.parse(input.toString('ascii', 0, separator));
    process.stdout.write(generate(decoder.decode(input.subarray(separator + 1)), trigger, yaml));
  }
} catch (error) {
  console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
