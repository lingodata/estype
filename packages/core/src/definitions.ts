import { compile } from './compile.ts';
import { DEFINITIONS_ID, ES_TYPES, JSON_SCHEMA_2020_12, deepFreeze } from './constants.ts';
import { escapePointer, type SchemaObject } from './json.ts';

/**
 * `DEFS_DOCUMENT`: the definitions document (spec section 3), a JSON Schema
 * 2020-12 document whose `$defs` hold, for each ES type of the table of
 * section 2.1, the compilation of `{ "estype": T }`. Its `$id` is provisional.
 */
export const definitions: Readonly<SchemaObject> = deepFreeze({
  $schema: JSON_SCHEMA_2020_12,
  $id: DEFINITIONS_ID,
  title: 'ESType definitions',
  $defs: Object.fromEntries(ES_TYPES.map((type) => [type, compile({ estype: type })])),
});

/** URI of the entry of an ES type in the definitions document, for `$ref`. */
export const definitionRef = (type: string): string => `${DEFINITIONS_ID}#/$defs/${escapePointer(type)}`;
