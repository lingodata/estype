// Conformance runner: runs conformance/vectors/**/*.json against the implementation
// and writes the coverage report (conformance/coverage.md). See conformance/README.md.
// Adapted from the ECSON runner (scripts/conformance.ts of ecson-core).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import AjvModule from 'ajv/dist/2020.js';
import {
  DEFINITIONS_ID,
  DIALECT_URI,
  EstypeError,
  JSON_SCHEMA_2020_12,
  VOCABULARY_URI,
  checkEstype,
  compile,
  definitions,
  dialectMetaSchema,
  vocabularyMetaSchema,
} from '@estype/core';
import { EcsonError, createCodec, type TypeSet } from '@ecson/core';
import { SkipCase, compare, type HostExtension } from './conformance/host.ts';
import { loadSets } from './conformance/sets.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };

interface ExpectedError {
  rule: string;
  category?: string;
  path?: Array<string | number>;
  /** `CONVERT_PATH_POINTER`: the path as a JSON Pointer. */
  pointer?: string;
  /** `CONVERT_MALFORMED_DETAIL`: the path inside the ECSON form, starting with the tag. */
  formPath?: Array<string | number>;
}
interface Case {
  name: string;
  rule: string | string[];
  op: string;
  input: Json;
  expect?: Json;
  error?: ExpectedError;
  options?: Obj;
  requires?: string[];
  note?: string;
}
interface VectorFile {
  format: number;
  spec: string;
  specVersion: string;
  title: string;
  typeSets?: string[];
  cases: Case[];
}

/** Error codes of ECSON that conversion reports (conformance/README.md, "Errors"). */
const ECSON_ERRORS = new Set(['TYPEDEF_VALIDATE']);
const CASE_KEYS = new Set(['name', 'rule', 'op', 'input', 'expect', 'error', 'options', 'requires', 'note']);
const OPS = new Set(['checkEstype', 'compile', 'definition', 'vocabulary', 'validate', 'metaSchema', 'convert']);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VECTORS = join(ROOT, 'conformance', 'vectors');

/** conformance/README.md, "Rules without vectors". */
const NOT_TESTABLE: Record<string, string> = {
  CONFORMANCE_DECLARE: 'statement in documentation and in the `conformance` export; checked by unit tests',
  SPEC_SEMVER: 'versioning of the specification document, not implementation behavior',
};

// --- Ajv ------------------------------------------------------------------------

// `ajv/dist/2020.js` is CommonJS: depending on the runtime the default import is the class or the module object.
const Ajv2020 = ((AjvModule as unknown as { default?: unknown }).default ?? AjvModule) as typeof AjvModule.default;

/** A new plain Ajv 2020-12 per case: no ESType plugin, no ajv-formats (`format` is an annotation). */
const newAjv = () => new Ajv2020({ strict: false, validateFormats: false, logger: false });

// --- type sets -------------------------------------------------------------------

/**
 * Type sets that files may declare (`typeSets`): `@ecson/bson`, and the References and Error sets
 * of `@ecson/core` (scripts/conformance/sets.ts). The cases of a file run with a codec made by
 * `createCodec({ types })` of `@ecson/core` with the declared sets, passed as `options.codec` to
 * `convert`. Since `@ecson/core` 0.2.0 every codec, the default one included, also has References
 * and Error; no vector depends on their absence. A set that does not load skips its files with the reason.
 */
type ConvertCodec = ReturnType<typeof createCodec>;

// --- structural comparison of JSON -------------------------------------------------

/** JSON comparison: object members in any order, arrays in order. Returns a description of the first difference. */
function jsonDiff(actual: unknown, expected: unknown, path = '$'): string | undefined {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return `${path}: expected array, got ${safeJson(actual)}`;
    if (actual.length !== expected.length) return `${path}: expected ${expected.length} elements, got ${actual.length}`;
    for (let i = 0; i < expected.length; i++) {
      const d = jsonDiff(actual[i], expected[i], `${path}[${i}]`);
      if (d) return d;
    }
    return undefined;
  }
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) return `${path}: expected object, got ${safeJson(actual)}`;
    const ka = Object.keys(actual).sort();
    const ke = Object.keys(expected).sort();
    if (ka.join('\u0000') !== ke.join('\u0000')) return `${path}: expected members ${JSON.stringify(ke)}, got ${JSON.stringify(ka)}`;
    for (const k of ke) {
      const d = jsonDiff((actual as Obj)[k], (expected as Obj)[k], `${path}.${k}`);
      if (d) return d;
    }
    return undefined;
  }
  return Object.is(actual, expected) ? undefined : `${path}: expected ${safeJson(expected)}, got ${safeJson(actual)}`;
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? `${x}n` : x)) ?? String(v);
  } catch {
    return String(v);
  }
}

// --- running cases ------------------------------------------------------------------

type Outcome = { status: 'pass' } | { status: 'fail'; reason: string } | { status: 'skip'; reason: string };

type ConvertFn = (schema: unknown, value: unknown, options?: { codec?: ConvertCodec }) => unknown;
let convertFn: ConvertFn | undefined;
let convertSkip = '@estype/core/convert not loaded';

async function loadConvert(): Promise<void> {
  try {
    const m = (await import('@estype/core/convert' as string)) as { convert?: ConvertFn };
    if (typeof m.convert !== 'function') throw new Error('@estype/core/convert does not export convert');
    convertFn = m.convert;
  } catch (error) {
    convertSkip = `@estype/core/convert not available: ${(error as Error).message.split('\n')[0]}`;
  }
}

const CAPABILITIES: Record<string, () => boolean> = {
  'temporal-native': () => typeof (globalThis as { Temporal?: unknown }).Temporal !== 'undefined',
  float16array: () => typeof (globalThis as { Float16Array?: unknown }).Float16Array === 'function',
  buffer: () => typeof (globalThis as { Buffer?: unknown }).Buffer === 'function',
  'exact-json-numbers': () => false,
};

const jsonCopy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function execute(c: Case, codec: ConvertCodec | undefined): unknown {
  switch (c.op) {
    case 'checkEstype':
      checkEstype(c.input);
      return true;
    case 'compile':
      return compile(c.input as Obj);
    case 'definition': {
      // DEFS_DOCUMENT: the identity of the document is checked in every case.
      if (definitions.$id !== 'https://lingodata.dev/estype/defs/0.1' || DEFINITIONS_ID !== definitions.$id) throw new Error(`definitions $id is ${String(definitions.$id)}`);
      if (definitions.$schema !== JSON_SCHEMA_2020_12) throw new Error(`definitions $schema is ${String(definitions.$schema)}`);
      const defs = definitions.$defs as Obj;
      if (typeof c.input !== 'string' || !Object.hasOwn(defs, c.input)) throw new Error(`definitions document has no entry ${safeJson(c.input)}`);
      return defs[c.input];
    }
    case 'vocabulary': {
      // ESTYPE_DIALECT_VOCABULARY: the value of the vocabulary in $vocabulary of the dialect meta-schema.
      const dialectVocabulary = (dialectMetaSchema.$vocabulary as Record<string, boolean>)[VOCABULARY_URI];
      return { vocabulary: VOCABULARY_URI, metaSchema: vocabularyMetaSchema.$id as string, dialect: dialectMetaSchema.$id as string, definitions: DEFINITIONS_ID, dialectVocabulary };
    }
    case 'validate': {
      const { schema, instance } = c.input as { schema: Obj; instance: Json };
      const ajv = newAjv();
      ajv.addSchema(definitions as object);
      return ajv.compile(compile(schema))(instance);
    }
    case 'metaSchema': {
      const ajv = newAjv();
      ajv.addMetaSchema(vocabularyMetaSchema as object);
      ajv.addMetaSchema(dialectMetaSchema as object);
      return ajv.validate(DIALECT_URI, c.input) === true;
    }
    case 'convert': {
      if (!convertFn) throw new SkipCase(convertSkip);
      const { schema, value } = c.input as { schema: Obj; value: Json };
      const before = jsonCopy(value);
      const result = convertFn(schema, value, codec === undefined ? undefined : { codec });
      // The input is never changed.
      const mutated = jsonDiff(value, before);
      if (mutated) throw new Error(`convert changed its input value (${mutated})`);
      return result;
    }
    default:
      throw new SkipCase(`unknown op ${c.op}`);
  }
}

function runCase(c: Case, ext: Record<string, HostExtension>, codec: ConvertCodec | undefined): Outcome {
  for (const cap of c.requires ?? []) {
    const has = CAPABILITIES[cap];
    if (!has) return { status: 'skip', reason: `unknown capability ${cap}` };
    if (!has()) return { status: 'skip', reason: `requires ${cap}` };
  }
  let result: unknown;
  try {
    result = execute(c, codec);
  } catch (error) {
    if (error instanceof SkipCase) return { status: 'skip', reason: error.message };
    if (!c.error) return { status: 'fail', reason: `unexpected error: ${(error as Error).message}` };
    // TYPEDEF_VALIDATE is an ECSON error (CONVERT_MALFORMED_ECSON); every other code is an EstypeError.
    const ecson = ECSON_ERRORS.has(c.error.rule);
    if (!(ecson ? error instanceof EcsonError : error instanceof EstypeError)) {
      return { status: 'fail', reason: `expected ${ecson ? 'EcsonError' : 'EstypeError'} ${c.error.rule}, got ${String(error)}` };
    }
    const err = error as EstypeError | EcsonError;
    if (err.code !== c.error.rule) return { status: 'fail', reason: `expected error ${c.error.rule}, got ${err.code} (${err.message})` };
    if (c.error.category !== undefined && err.category !== c.error.category) {
      return { status: 'fail', reason: `expected category ${c.error.category}, got ${err.category}` };
    }
    if (c.error.path !== undefined) {
      const d = jsonDiff([...err.path], c.error.path);
      if (d) return { status: 'fail', reason: `error path: ${d}` };
    }
    if (c.error.pointer !== undefined) {
      const pointer = (err as { pointer?: unknown }).pointer;
      if (pointer !== c.error.pointer) return { status: 'fail', reason: `error pointer: expected ${JSON.stringify(c.error.pointer)}, got ${safeJson(pointer)}` };
    }
    if (c.error.formPath !== undefined) {
      // @estype/core/convert reports the path inside the ECSON form as the path of the ECSON error in `cause`.
      const formPath = (err.cause as { path?: unknown } | undefined)?.path;
      const d = jsonDiff(formPath, c.error.formPath);
      if (d) return { status: 'fail', reason: `error formPath: ${d}` };
    }
    return { status: 'pass' };
  }
  if (c.error) return { status: 'fail', reason: `expected error ${c.error.rule}, got success: ${safeJson(result)}` };

  if (c.op === 'convert') {
    const diff = compare(result, c.expect as Json, ext);
    return diff === undefined ? { status: 'pass' } : { status: 'fail', reason: diff };
  }
  const diff = jsonDiff(result, c.expect);
  return diff === undefined ? { status: 'pass' } : { status: 'fail', reason: diff };
}

// --- spec rules and report ----------------------------------------------------------------

interface Rule {
  code: string;
  requirement: string;
  section: string;
}

function readRules(): Rule[] {
  const dir = join(ROOT, 'spec', 'sections');
  const rules: Rule[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
    const text = readFileSync(join(dir, file), 'utf8');
    const section = /^section:\s*"?([^"\n]+)"?/m.exec(text)?.[1] ?? file;
    for (const m of text.matchAll(/```yaml rule\n([\s\S]*?)```/g)) {
      const body = m[1] as string;
      const code = /^code:\s*(\S+)/m.exec(body)?.[1];
      const requirement = /^requirement:\s*(.+)$/m.exec(body)?.[1]?.trim();
      if (code && requirement) rules.push({ code, requirement, section });
    }
  }
  return rules;
}

function listVectorFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listVectorFiles(join(dir, e.name)) : e.name.endsWith('.json') ? [join(dir, e.name)] : [],
  );
}

async function main(): Promise<void> {
  const runtime = typeof (globalThis as { Bun?: { version: string } }).Bun !== 'undefined'
    ? `Bun ${(globalThis as unknown as { Bun: { version: string } }).Bun.version}`
    : typeof (globalThis as { Deno?: unknown }).Deno !== 'undefined'
      ? `Deno ${(globalThis as unknown as { Deno: { version: { deno: string } } }).Deno.version.deno}`
      : `Node ${process.version}`;
  await loadConvert();
  const rules = readRules();
  const counts = new Map<string, number>();
  const failures: string[] = [];
  const skips: string[] = [];
  const unknownRules = new Set<string>();
  let pass = 0;
  let fail = 0;
  let skip = 0;
  const perFile: string[] = [];
  const sets = await loadSets();
  const ext: Record<string, HostExtension> = {};
  for (const s of Object.values(sets)) if (typeof s !== 'string') Object.assign(ext, s.ext);

  for (const path of listVectorFiles(VECTORS).sort()) {
    const rel = relative(ROOT, path);
    const file = JSON.parse(readFileSync(path, 'utf8')) as VectorFile;
    if (file.format !== 1 || !Array.isArray(file.cases)) {
      failures.push(`${rel}: not a format 1 vector file`);
      fail++;
      continue;
    }
    if (file.spec !== 'estype' || file.specVersion !== '0.1.0') {
      failures.push(`${rel}: spec and specVersion must be estype and 0.1.0, got ${file.spec} and ${file.specVersion}`);
      fail++;
    }
    const names = new Set<string>();
    let fileSkip: string | undefined;
    const fileSets: TypeSet[] = [];
    for (const name of file.typeSets ?? []) {
      const loaded = sets[name];
      if (loaded === undefined) fileSkip = `unknown type set ${name}`;
      else if (typeof loaded === 'string') fileSkip = loaded;
      else fileSets.push(loaded.set);
    }
    const codec = fileSets.length > 0 && fileSkip === undefined ? createCodec({ types: fileSets }) : undefined;
    let fp = 0;
    let ff = 0;
    let fs = 0;
    for (const c of file.cases) {
      const ruleList = Array.isArray(c.rule) ? c.rule : [c.rule];
      for (const r of ruleList) if (!rules.some((x) => x.code === r)) unknownRules.add(r);
      const extra = Object.keys(c).filter((k) => !CASE_KEYS.has(k));
      if (extra.length > 0 || typeof c.name !== 'string' || typeof c.op !== 'string' || !('input' in c) || !OPS.has(c.op)) {
        failures.push(`${rel} › ${String(c.name)}: invalid case (members ${JSON.stringify(Object.keys(c))}, op ${String(c.op)})`);
        fail++;
        ff++;
        continue;
      }
      if (names.has(c.name)) {
        failures.push(`${rel}: duplicate case name ${JSON.stringify(c.name)}`);
        fail++;
      }
      names.add(c.name);
      if ((c.expect === undefined) === (c.error === undefined)) {
        failures.push(`${rel} › ${c.name}: needs exactly one of expect and error`);
        fail++;
        ff++;
        continue;
      }
      const outcome: Outcome = fileSkip ? { status: 'skip', reason: fileSkip } : runCase(c, ext, codec);
      // Coverage counts only cases that ran.
      if (outcome.status !== 'skip') for (const r of ruleList) counts.set(r, (counts.get(r) ?? 0) + 1);
      if (outcome.status === 'pass') {
        pass++;
        fp++;
      } else if (outcome.status === 'fail') {
        fail++;
        ff++;
        failures.push(`${rel} › ${c.name} [${ruleList.join(', ')}]: ${outcome.reason}`);
      } else {
        skip++;
        fs++;
        skips.push(`${rel} › ${c.name}: ${outcome.reason}`);
      }
    }
    perFile.push(`| \`${rel}\` | ${file.cases.length} | ${fp} | ${ff} | ${fs} |`);
  }

  // Coverage report.
  const lines: string[] = [];
  lines.push('# Conformance coverage report', '');
  lines.push('Generated by `scripts/conformance.ts`. Do not edit by hand.', '');
  lines.push(`Cases: ${pass + fail + skip} (pass ${pass}, fail ${fail}, skip ${skip}).`, '');
  lines.push('| Vector file | Cases | Pass | Fail | Skip |', '|---|---|---|---|---|', ...perFile, '');
  lines.push('## Rules', '');
  lines.push('| Section | Rule | Requirement | Vectors | Status |', '|---|---|---|---|---|');
  let missing = 0;
  for (const r of rules) {
    const n = counts.get(r.code) ?? 0;
    const status = NOT_TESTABLE[r.code] !== undefined
      ? `not testable: ${NOT_TESTABLE[r.code]}`
      : n > 0
        ? 'covered'
        : r.requirement === 'MAY'
          ? 'missing (MAY)'
          : 'missing';
    if (status.startsWith('missing')) missing++;
    lines.push(`| ${r.section} | \`${r.code}\` | ${r.requirement} | ${n} | ${status} |`);
  }
  const testable = rules.filter((r) => NOT_TESTABLE[r.code] === undefined).length;
  lines.push('', `Rules: ${rules.length}; testable: ${testable}; covered: ${testable - missing}; missing: ${missing}; not testable: ${rules.length - testable}.`);
  if (unknownRules.size > 0) lines.push('', `Vectors cite codes that are not spec rules: ${[...unknownRules].sort().map((r) => `\`${r}\``).join(', ')}.`);
  if (skips.length > 0) lines.push('', '## Skipped cases', '', ...skips.map((s) => `- ${s}`));
  if (failures.length > 0) lines.push('', '## Failures', '', ...failures.map((s) => `- ${s}`));
  const report = lines.join('\n') + '\n';

  if (process.argv.includes('--write')) writeFileSync(join(ROOT, 'conformance', 'coverage.md'), report);
  for (const f of failures) console.log(`FAIL ${f}`);
  for (const s of skips) console.log(`SKIP ${s}`);
  console.log(`\n${runtime}: ${pass} pass, ${fail} fail, ${skip} skip; rules covered ${testable - missing}/${testable} testable (${rules.length - testable} not testable).`);
  if (missing > 0) {
    console.log(`Missing: ${rules.filter((r) => NOT_TESTABLE[r.code] === undefined && !counts.has(r.code)).map((r) => r.code).join(', ')}`);
  }
  if (unknownRules.size > 0) console.log(`Codes that are not spec rules: ${[...unknownRules].join(', ')}`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}

await main();
