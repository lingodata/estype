/**
 * @estype/ajv: Ajv 8 plugin for ESType 0.2.0. Registers the `estype`
 * vocabulary, compiles every schema before Ajv compiles it, loads the
 * definitions document and validates with conversion to native values. See
 * the package README.
 *
 * @packageDocumentation
 */
import {
  DEFAULT_BASE,
  EstypeError,
  JSON_SCHEMA_2020_12,
  compile,
  definitions,
  dialectMetaSchema,
  isObject,
  toPointer,
  vocabularyMetaSchema,
  type Schema,
} from '@estype/core';
import { EcsonError, createConverter, type Converter, type EcsonCodec } from '@estype/core/convert';
import type * as AjvCoreModule from 'ajv/dist/core.js';
import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv/dist/core.js';

/** Any Ajv instance (Ajv, Ajv2019, Ajv2020). */
type AjvCore = AjvCoreModule.default;

export interface EstypeAjvOptions {
  /**
   * Adds the formats of the default plain schemas (`date-time`, `date`) as
   * annotations (always valid) when Ajv does not know them yet, so that strict
   * mode accepts them. Add `ajv-formats` before the plugin to assert them.
   * Default `true`.
   */
  formats?: boolean;
}

const STATE = Symbol.for('@estype/ajv');

interface State {
  /** Original schema object to compiled schema (and compiled to itself). */
  readonly compiled: WeakMap<object, Schema>;
  /** Keys under which roots without `$id` are registered, for `getSchema` of their subschemas. */
  readonly keys: WeakMap<object, string>;
  /** Converters by compiled root, with the default codec. */
  readonly converters: WeakMap<object, Converter>;
  counter: number;
}

type Internal = AjvCore & { [STATE]?: State };

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function compiledOf(state: State, schema: AnySchema): AnySchema {
  if (!isObject(schema)) return schema;
  let compiled = state.compiled.get(schema);
  if (compiled === undefined) {
    compiled = compile(schema as Schema);
    state.compiled.set(schema, compiled);
    if (isObject(compiled)) state.compiled.set(compiled, compiled);
  }
  return compiled as AnySchema;
}

/**
 * Ajv plugin: `estype(new Ajv2020())`. Returns the same instance.
 *
 * - registers the `estype` keyword (an annotation in compiled schemas);
 * - with Ajv2020, adds the vocabulary and dialect meta-schemas
 *   (`$schema: "https://lingodata.dev/estype/schema/0.1"` validates `estype`
 *   values in every subschema);
 * - compiles (spec section 2) every schema added to or compiled by Ajv,
 *   except meta-schemas, before Ajv sees it: a macro keyword would add to the
 *   schema instead of replacing it, and keywords such as `type: "string"`
 *   next to `estype` would reject the ECSON form;
 * - adds the definitions document, so `$ref` to its entries works
 *   (`DEFS_EQUIVALENT`).
 *
 * Schema errors (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`,
 * `ESTYPE_CONFLICT`, `COMPILE_NO_DEFAULT`) are thrown as `EstypeError` by `ajv.compile`,
 * `ajv.addSchema` and `ajv.validate`.
 */
export function estype<T extends AjvCore>(ajv: T, options: EstypeAjvOptions = {}): T {
  const internal = ajv as unknown as Internal;
  if (internal[STATE] !== undefined) return ajv;
  const state: State = { compiled: new WeakMap(), keys: new WeakMap(), converters: new WeakMap(), counter: 0 };
  Object.defineProperty(internal, STATE, { value: state });

  ajv.addKeyword({ keyword: 'estype', schemaType: 'string' });
  const has2020 = ajv.getSchema(JSON_SCHEMA_2020_12) !== undefined;
  if (has2020) {
    ajv.addMetaSchema(clone(vocabularyMetaSchema));
    ajv.addMetaSchema(clone(dialectMetaSchema));
  }
  if (options.formats !== false) {
    for (const format of ['date-time', 'date']) if (ajv.formats[format] === undefined) ajv.addFormat(format, true);
  }

  // Every path that adds a schema (compile, addSchema, validate, compileAsync,
  // schemas loaded for $ref) goes through _addSchema.
  const addSchema = internal._addSchema;
  internal._addSchema = function (this: AjvCore, schema, meta, ...rest) {
    return addSchema.call(this, meta === true ? schema : compiledOf(state, schema), meta, ...rest);
  } as AjvCore['_addSchema'];
  const removeSchema = ajv.removeSchema;
  ajv.removeSchema = function (this: AjvCore, ref?: AnySchema | string | RegExp) {
    return removeSchema.call(this, isObject(ref) ? ((state.compiled.get(ref) as AnySchema | undefined) ?? ref) : ref);
  } as AjvCore['removeSchema'];

  const defs: Record<string, unknown> = clone(definitions);
  // Ajv classes without 2020-12 (draft-07, 2019-09) read the document without $schema.
  if (!has2020) delete defs.$schema;
  ajv.addSchema(defs as AnySchema);
  return ajv;
}

export default estype;

/** Result of `validateAndConvert`. */
export type ConvertResult = { valid: true; value: unknown; errors: null } | { valid: false; value: undefined; errors: ErrorObject[] };

export interface ValidateAndConvertOptions {
  /** ECSON codec that knows the types to convert (default: `@ecson/core`, core type set). */
  codec?: EcsonCodec;
}

const encodePointer = (pointer: string): string => pointer.split('/').map(encodeURIComponent).join('/');

/** The `$id` of a root without its fragment, as Ajv registers it, or `undefined`. */
function idKey(root: Schema): string | undefined {
  if (!isObject(root) || typeof root.$id !== 'string') return undefined;
  const id = root.$id.split('#')[0] as string;
  return id === '' ? undefined : id;
}

/**
 * Key under which Ajv knows the document of `root`, for the subschemas that
 * the index places in `DEFAULT_BASE`: the `$id` of the root when the index
 * could not resolve it (a relative `$id` such as `order`, which Ajv keeps
 * relative), the key the caller used, or a key registered here for a root
 * without `$id`.
 */
function documentKey(ajv: Internal, state: State, root: Schema, key: string | undefined): string | undefined {
  if (isObject(root) && typeof root.$id === 'string') return idKey(root);
  if (key !== undefined) return key;
  if (!isObject(root)) return undefined;
  let anon = state.keys.get(root);
  if (anon === undefined) {
    anon = `urn:estype:anon:${++state.counter}`;
    ajv.addSchema(root as AnySchema, anon);
    state.keys.set(root, anon);
  }
  return anon;
}

function converterFor(ajv: Internal, state: State, root: Schema, key: string | undefined, codec: EcsonCodec | undefined): Converter {
  const cached = codec === undefined && isObject(root) ? state.converters.get(root) : undefined;
  if (cached !== undefined) return cached;
  // A key with a fragment (`<id>#/$defs/u`, `<id>#anchor`) names a subschema
  // of another document. The converter indexes that document first, so the
  // subschemas get their place in it and the hook builds references that Ajv
  // knows (`<id>#/$defs/u/oneOf/0`).
  const hash = key?.indexOf('#') ?? -1;
  const documentRef = key !== undefined && hash > 0 ? key.slice(0, hash) : undefined;
  const parent = documentRef === undefined ? undefined : (ajv.getSchema(documentRef)?.schema as Schema | undefined);
  const enclosing = parent !== undefined && parent !== root && isObject(parent) ? parent : undefined;
  const docKey = enclosing === undefined ? documentKey(ajv, state, root, key) : (idKey(enclosing) ?? documentRef);
  const converter = createConverter(root, {
    codec,
    schemas: enclosing === undefined ? [] : [enclosing],
    load: (uri) => ajv.getSchema(uri)?.schema as Schema | undefined,
    validate(_schema, value, location) {
      if (location === undefined) return undefined;
      const doc = location.document === DEFAULT_BASE ? docKey : location.document;
      if (doc === undefined) return undefined;
      try {
        const fn = ajv.getSchema(`${doc}#${encodePointer(location.pointer)}`);
        return fn === undefined ? undefined : fn(value) === true;
      } catch {
        return undefined;
      }
    },
  });
  if (codec === undefined && isObject(root)) state.converters.set(root, converter);
  return converter;
}

const toAjvError = (error: EstypeError | EcsonError): ErrorObject => ({
  instancePath: toPointer(error.path),
  schemaPath: '',
  keyword: 'estype',
  params: error.rule === undefined ? { rule: error.code } : { rule: error.code, ecsonRule: error.rule },
  message: error.message,
});

/**
 * Validates `data` with Ajv and, when valid, converts every value under
 * `estype` (or a `$ref` to the definitions document) to its native value
 * (spec section 4), from the ECSON form or the plain JSON form. `schema` is a
 * schema object or a key or `$id` known to Ajv. `anyOf`, `oneOf`, `if` and
 * `contains` are decided by Ajv. A value that cannot be converted is
 * reported as not valid (`CONVERT_FAIL`, or `TYPEDEF_VALIDATE` for a
 * malformed ECSON form: `CONVERT_MALFORMED_ECSON`), with an Ajv error whose
 * `instancePath` is the path of the value and `keyword` is `estype`. The input
 * is never changed. Synchronous schemas only.
 */
export function validateAndConvert(ajv: AjvCore, schema: AnySchema | string, data: unknown, options: ValidateAndConvertOptions = {}): ConvertResult {
  const internal = ajv as unknown as Internal;
  const state = internal[STATE];
  if (state === undefined) throw new Error('apply the estype plugin to this Ajv instance first: estype(ajv)');
  const validate: ValidateFunction | undefined = typeof schema === 'string' ? ajv.getSchema(schema) : ajv.compile(schema);
  if (validate === undefined) throw new Error(`no schema with key or ref "${String(schema)}"`);
  if (validate(data) !== true) return { valid: false, value: undefined, errors: [...(validate.errors ?? [])] };
  const root = validate.schema as Schema;
  const converter = converterFor(internal, state, root, typeof schema === 'string' ? schema : undefined, options.codec);
  try {
    return { valid: true, value: converter(data), errors: null };
  } catch (error) {
    if (error instanceof EstypeError && error.code === 'CONVERT_FAIL') return { valid: false, value: undefined, errors: [toAjvError(error)] };
    // CONVERT_MALFORMED_ECSON: a malformed ECSON form is the ECSON error TYPEDEF_VALIDATE.
    if (error instanceof EcsonError && error.code === 'TYPEDEF_VALIDATE') return { valid: false, value: undefined, errors: [toAjvError(error)] };
    throw error;
  }
}
