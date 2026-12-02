/**
 * @estype/core/convert: conversion of `estype` fields to native values (ESType
 * 0.1.0, section 4), from the ECSON form and from the plain JSON form, with
 * `@ecson/core` (peer dependency). See the package README for the API guide.
 *
 * @packageDocumentation
 */
import { ES_TYPES, SPEC_VERSION, type Conformance } from '../index.ts';

export { EstypeError, toPointer } from '../index.ts';
// The consumer's copy (peer dependency): a malformed ECSON form fails with this class (`CONVERT_MALFORMED_ECSON`).
export { EcsonError } from '@ecson/core';
export type { EstypeErrorCode, Path, Schema, SchemaObject } from '../index.ts';
export { convertValue, defaultCodec, isEcsonForm, isJsonValue } from './value.ts';
export type { ConvertValueOptions, EcsonCodec } from './value.ts';
export { convert, createConverter } from './convert.ts';
export type { ConvertOptions, Converter, ValidateHook } from './convert.ts';

/**
 * ES types that the default codec converts: the default codec of `@ecson/core`, with the core,
 * References and Error type sets (the BSON types need `@ecson/bson`).
 */
export const CORE_CONVERT_TYPES: readonly string[] = Object.freeze(ES_TYPES.filter((t) => !['binary', 'oid', 'numberDecimal', 'timestamp'].includes(t)));

/**
 * `CONFORMANCE_DECLARE`: `@estype/core` with this subpath meets Converter for
 * the ES types of the default codec of `@ecson/core` (core, References and
 * Error type sets); BSON and application types convert when the codec knows them.
 */
export const conformance: Conformance = Object.freeze({
  spec: 'estype',
  specVersion: SPEC_VERSION,
  level: 'Converter',
  types: CORE_CONVERT_TYPES,
  applicationTypes: true,
  notes: Object.freeze([
    'Every ES type compiles (@estype/core); conversion of binary, oid, numberDecimal, timestamp and application types needs a codec with their type set or definition (options.codec); rel and error convert with the default codec of @ecson/core.',
    'Values that are not JSON (already native) pass when the codec encodes them with the tag of the type, and fail with CONVERT_FAIL otherwise.',
    'CONVERT_NESTED applies to the members of set and map (as the array of members and the array of [key, value] pairs), in the ECSON form, the plain JSON form and native values.',
    'Without options.validate, anyOf, oneOf, if and contains are decided by an approximate check.',
  ]),
});
