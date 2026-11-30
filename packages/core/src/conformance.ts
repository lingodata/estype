import { ES_TYPES, SPEC_VERSION } from './constants.ts';

/** `CONFORMANCE_DECLARE`: conformance level and supported ES types (spec section 5.1). */
export interface Conformance {
  readonly spec: 'estype';
  readonly specVersion: string;
  readonly level: 'Compiler' | 'Converter';
  /** ES types without namespace that the level supports. */
  readonly types: readonly string[];
  /** True when application types with a namespace (such as `acme.money`) are supported. */
  readonly applicationTypes: boolean;
  /** Free notes on how the level is met. */
  readonly notes: readonly string[];
}

/** Conformance declared by `@estype/core`: Compiler, every ES type of section 2.1 and application types. */
export const conformance: Conformance = Object.freeze({
  spec: 'estype',
  specVersion: SPEC_VERSION,
  level: 'Compiler',
  types: ES_TYPES,
  applicationTypes: true,
  notes: Object.freeze([
    'Validates estype values and compiles schemas for every ES type; application types compile when the declared schema has keywords.',
  ]),
});
