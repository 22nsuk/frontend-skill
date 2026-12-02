import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** @typedef {typeof import('yaml')} Yaml */

const require = createRequire(import.meta.url);
const folder = process.argv[2];
const frontmatterPattern = /^---[ \t]*(\r?\n)([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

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
  if (source.startsWith('\uFEFF')) throw new Error('Save the source SKILL.md as UTF-8 without BOM so Codex can discover it');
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
function validateCodex(source, yaml) {
  // Codex rejects raw non-printable characters even inside quotes.
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\ufffe\uffff]/u.test(source)) {
    throw new Error('YAML contains a non-printable character');
  }
  // Codex resolves aliases but does not import fields through merge keys.
  // Omit the implicit YAML 1.1 merge tag and keep explicit !!merge as an inert scalar.
  const mergeTag = { tag: 'tag:yaml.org,2002:merge', resolve: Symbol };
  const document = yaml.parseDocument(source, {
    customTags: tags => [
      ...tags.filter(tag => typeof tag === 'string' ? tag !== 'merge' : tag.tag !== mergeTag.tag),
      mergeTag
    ]
  });
  if (document.errors.length) throw document.errors[0];
  const hasUnresolvedTag = document.warnings.some(warning => warning.code === 'TAG_RESOLVE_FAILED');
  yaml.visit(document, {
    Scalar(_, node) {
      if (node.type === yaml.Scalar.QUOTE_DOUBLE && node.range) {
        // A decoded JS string cannot distinguish a literal emoji from two surrogate escapes.
        const quoted = source.slice(node.range[0], node.range[1]);
        const surrogateEscape = /\\(?:u|U0000)[dD][89a-fA-F][0-9a-fA-F]{2}/u;
        if (surrogateEscape.test(quoted.replace(/\\\\/g, ' '))) {
          throw new Error('Codex cannot read a surrogate escape; write the character directly in UTF-8');
        }
      }
      // A parser fallback must not satisfy a required string, including through an alias.
      if (hasUnresolvedTag && typeof node.value === 'string' &&
          node.tag && node.tag !== '!' && node.tag !== 'tag:yaml.org,2002:str') {
        node.value = null;
      }
    }
  });
  const fields = document.toJS()?.interface;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
    throw new Error('interface must be a mapping');
  }
  for (const key of ['display_name', 'short_description', 'default_prompt']) {
    const value = fields[key];
    if (typeof value !== 'string' || !/[^\p{White_Space}\uFEFF]/u.test(value)) {
      throw new Error(`interface.${key} must be a nonempty string`);
    }
  }
  if (Object.hasOwn(fields, 'brand_color') && typeof fields.brand_color !== 'string') {
    throw new Error('interface.brand_color must be a string when provided');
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
