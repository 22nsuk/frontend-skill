import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** @typedef {typeof import('yaml')} Yaml */

const require = createRequire(import.meta.url);
const folder = process.argv[2];
const frontmatterPattern = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
// Without when_to_use, Mixdog lists the description and cuts it at 100 UTF-16 code units.
const DESCRIPTION_MAX = 100;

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
  throw new Error(`Checking requires yaml@${expected}. Run npm ci in the repository root.`);
}

/**
 * @param {string} source
 * @param {Yaml} yaml
 */
function validateSkill(source, yaml) {
  if (source.startsWith('﻿')) throw new Error('Save SKILL.md as UTF-8 without BOM so Codex can discover it');
  const match = frontmatterPattern.exec(source);
  if (!match) throw new Error('SKILL.md must start with YAML frontmatter closed by a --- line');
  const document = yaml.parseDocument(match[1], { prettyErrors: false, strict: true, uniqueKeys: true });
  if (document.errors.length) throw new Error(`Invalid SKILL.md frontmatter: ${document.errors[0].message}`);
  if (!yaml.isMap(document.contents) || document.contents.flow) {
    throw new Error('SKILL.md frontmatter must be a YAML block mapping');
  }
  /** @type {Record<string, unknown>} */
  const fields = document.toJS({ maxAliasCount: 100 });
  if (typeof fields.name !== 'string' || fields.name.trim() !== folder) {
    throw new Error(`SKILL.md name must match the skill folder: ${folder}`);
  }
  const { description } = fields;
  if (typeof description !== 'string' || !description.trim() || description.trim().length > DESCRIPTION_MAX ||
      /[<>]/.test(description)) {
    throw new Error(
      `SKILL.md description must be a nonempty string of at most ${DESCRIPTION_MAX} UTF-16 code units without angle brackets`
    );
  }
}

/**
 * @param {string} source
 * @param {Yaml} yaml
 */
function validateCodex(source, yaml) {
  // Codex rejects raw non-printable characters even inside quotes.
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f￾￿]/u.test(source)) {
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
    if (typeof value !== 'string' || !/[^\p{White_Space}﻿]/u.test(value)) {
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
  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(0));
  if (name === 'SKILL.md') {
    validateSkill(source, yaml);
  } else if (name === 'agents/openai.yaml') {
    validateCodex(source, yaml);
  } else {
    throw new Error('Unknown metadata file');
  }
} catch (error) {
  console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
