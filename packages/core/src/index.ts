/**
 * @estype/core: reference implementation of ESType 0.1.0 (ECMAScript types
 * for JSON Schema), Compiler level: validation of `estype` values, schema
 * compilation, vocabulary meta-schema and definitions document. See the
 * package README for the API guide.
 *
 * @packageDocumentation
 */
export {
  DEFAULT_PLAIN_SCHEMAS,
  DEFINITIONS_ID,
  DIALECT_URI,
  ES_TYPES,
  EXCLUDED_TYPES,
  JSON_SCHEMA_2020_12,
  META_SCHEMA_URI,
  OUTSIDE_KEYWORDS,
  SPEC_VERSION,
  VOCABULARY_URI,
} from './constants.ts';
export { EstypeError } from './errors.ts';
export type { EstypeErrorCategory, EstypeErrorCode, EstypeErrorOptions } from './errors.ts';
export { isObject, jsonEqual, toPointer } from './json.ts';
export type { JsonValue, Path, Schema, SchemaObject } from './json.ts';
export { checkEstype, isApplicationType, isEstype, tagOf } from './keyword.ts';
export { checkSchema, definitionType } from './check.ts';
export type { CheckOptions } from './check.ts';
export { compile, ecsonBranch, isCompiledEstype, plainBranch } from './compile.ts';
export { definitionRef, definitions } from './definitions.ts';
export { dialectMetaSchema, vocabularyMetaSchema } from './meta.ts';
export { DEFAULT_BASE, createIndex, indexDocument, resolveRef, resolveUri } from './resolve.ts';
export type { Resolved, SchemaIndex, SchemaLocation } from './resolve.ts';
export { ARRAY_KEYWORDS, MAP_KEYWORDS, SINGLE_KEYWORDS, children, isSchema } from './schema-walk.ts';
export type { Child } from './schema-walk.ts';
export { conformance } from './conformance.ts';
export type { Conformance } from './conformance.ts';
