import type { SchemaObject } from './json.ts';

/** Version of the ESType specification this package follows. */
export const SPEC_VERSION = '0.1.0';

/** `ESTYPE_VOCABULARY_URI`: URI of the vocabulary (provisional, spec section 1). */
export const VOCABULARY_URI = 'https://lingodata.dev/estype/vocab/0.1';

/** `ESTYPE_META_SCHEMA_URI`: URI of the vocabulary meta-schema (only the `estype` keyword; provisional). */
export const META_SCHEMA_URI = 'https://lingodata.dev/estype/meta/0.1';

/** `ESTYPE_DIALECT_URI`: URI of the dialect meta-schema, JSON Schema 2020-12 plus ESType (provisional). */
export const DIALECT_URI = 'https://lingodata.dev/estype/schema/0.1';

/** `DEFS_DOCUMENT`: `$id` of the definitions document (provisional, spec section 3). */
export const DEFINITIONS_ID = 'https://lingodata.dev/estype/defs/0.1';

/** URI of the JSON Schema 2020-12 meta-schema. */
export const JSON_SCHEMA_2020_12 = 'https://json-schema.org/draft/2020-12/schema';

const dateTime = { type: 'string', format: 'date-time' };
const str = { type: 'string' };

/** Default plain schemas (spec section 2.1), by ES type, in the order of the table. */
export const DEFAULT_PLAIN_SCHEMAS: Readonly<Record<string, SchemaObject>> = deepFreeze({
  date: dateTime,
  instant: dateTime,
  plaindate: { type: 'string', format: 'date' },
  zoneddatetime: str,
  plaindatetime: str,
  plaintime: str,
  plainyearmonth: str,
  plainmonthday: str,
  duration: str,
  bigint: { type: 'integer' },
  number: { type: 'number' },
  regexp: str,
  symbol: str,
  set: { type: 'array' },
  map: { type: 'array' },
  bytes: { type: 'string', contentEncoding: 'base64' },
  binary: { type: 'string', contentEncoding: 'base64' },
  error: { type: 'object', required: ['name', 'message'] },
  oid: str,
  numberDecimal: str,
  timestamp: { type: 'object', required: ['t', 'i'] },
  rel: { type: ['string', 'object', 'array'] },
});

/** ES types without namespace that `estype` accepts: the types of the table of section 2.1. */
export const ES_TYPES: readonly string[] = Object.freeze(Object.keys(DEFAULT_PLAIN_SCHEMAS));

/** `ESTYPE_EXCLUDED`: ECSON tags that are not types of values a field holds. */
export const EXCLUDED_TYPES: readonly string[] = Object.freeze(['undefined', 'minKey', 'maxKey', 'class']);

/** `COMPILE_OUTSIDE_KEYWORDS`: keywords that stay outside the `oneOf`. */
export const OUTSIDE_KEYWORDS: readonly string[] = Object.freeze([
  'estype',
  '$schema',
  '$vocabulary',
  '$id',
  '$anchor',
  '$dynamicAnchor',
  '$defs',
  '$comment',
  'title',
  'description',
  'default',
  'deprecated',
  'readOnly',
  'writeOnly',
  'examples',
]);

/** Freezes a JSON value and everything inside it. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}
