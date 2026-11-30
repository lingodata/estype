# @estype/convert

Conversion of fields with `estype` to native values (ESType 0.1.0, section 4), from the ECSON form and the plain JSON form, with [`@ecson/core`](https://github.com/lingodata/ecson). Together with `@estype/core`, it reaches the **Converter** level.

Runtime independent TypeScript, tested on Node 24 and Bun. ESM only, Node >= 24.

## Install

```sh
npm install @estype/convert @ecson/core
```

`@ecson/core` is a peer dependency: install it too, so the converter and your application use the same copy. `@estype/core` comes along.

## Conformance

```ts
import { conformance } from '@estype/convert';
conformance.level; // 'Converter'
conformance.types; // date, instant, plaindate, zoneddatetime, plaindatetime, plaintime,
                   // plainyearmonth, plainmonthday, duration, bigint, number, regexp,
                   // symbol, set, map, bytes
```

`@ecson/core` is a peer dependency: the conversion uses the ECSON copy of whoever consumes it (the codec passed in `options.codec` and the recognition of `EcsonError` and `UnknownTag` must come from the same copy). `EstypeError` and the types `Schema`, `SchemaObject` and `Path` are re-exported from `@estype/core`.

All ES types compile (`@estype/core`). `binary`, `oid`, `numberDecimal`, `timestamp` (BSON), `rel` (References), `error` and application types convert when the ECSON codec passed in `options.codec` knows the type; otherwise the conversion fails with `CONVERT_UNSUPPORTED`. In runtimes without native `Temporal` (Node 24, Bun), the Temporal types become `OpaqueTemporal` from `@ecson/core`.

## API

### `convert(schema, value, options?)`

```ts
import { convert } from '@estype/convert';

const schema = { properties: { total: { estype: 'bigint' }, at: { estype: 'date' } } };

convert(schema, { total: 42, at: '2026-11-13T10:00:00.000Z' });
// { total: 42n, at: Date }
convert(schema, { total: { $bigint: '42' }, at: { $date: '2026-11-13T10:00:00.000Z' } });
// { total: 42n, at: Date }
convert(schema, { total: { $bigint: '42' }, at: '2026-11-13T10:00:00.000Z' });
// { total: 42n, at: Date }: the form is decided per field (CONVERT_FORM_PER_FIELD)
convert(schema, { total: 'x' });
// EstypeError CONVERT_FAIL, path ['total']
convert(schema, { at: { $date: 'yesterday' } });
// EcsonError TYPEDEF_VALIDATE, path ['at'] (CONVERT_MALFORMED_ECSON)
```

- `schema` may be compiled or not (`estype` is kept in both).
- `value` is a value already read as JSON (for example, from `JSON.parse`). Only the values under a subschema with `estype` (or with `$ref` to an entry of the definitions document, `DEFS_EQUIVALENT`) change; the rest stays as it is, including keys with `$`. The input is never changed.
- The form is decided per value, only by the value's own form: a document may mix fields in the ECSON form and in the plain JSON form (`CONVERT_FORM_PER_FIELD`).
- ECSON form (`{ "$bigint": "42" }`, a single key equal to the type's tag): decoded by the codec. A malformed ECSON form is an ECSON error, not `CONVERT_FAIL` (`CONVERT_MALFORMED_ECSON`).
- Nested subschemas (`CONVERT_NESTED`): the declared schema applies to the members after the conversion, whether the value comes in the ECSON form, in the plain JSON form or already native. A `Set` is seen as the array of its members and a `Map` as the array of `[key, value]` pairs (its plain JSON form), so `items` of a `set` and `items: { prefixItems: [<key>, <value>] }` of a `map` convert the members. In the ECSON form, the members are read first by ECSON (`$$` keys unescaped, typed values decoded) and the error path of a member includes the tag: `{ "days": { "$set": ["x"] } }` fails at `/days/$set/0`. The `Set` or `Map` is rebuilt only when a member changes; other types have no members to convert.
- Plain JSON form: converted to the tag's serialized form and decoded by the codec, which validates (ECSON's `TYPEDEF_VALIDATE`). Besides ECSON's plain JSON form, the serialized form from inside the tag (`CONVERT_ACCEPTED_FORMS`): `bigint` as a digit string, `date` as an epoch integer (and expanded year), `number` as `"NaN"`/`"Infinity"`/`"-Infinity"`/`"-0"`, `regexp` as `{ source, flags }`, `bytes` as `{ type, data }`, `binary` as `{ base64, subType }`. The reading is the inverse of ECSON's plain JSON form (`CONVERT_PLAIN_READ`): a value already in the serialized form stays as it is, and a form that ECSON rejects gives `CONVERT_FAIL`. Forms with loss (`CONVERT_PLAIN_LOSS`): `symbol` becomes a new symbol with the description, outside the global registry, `bytes` in Base64 becomes `Uint8Array` and `binary` in Base64 uses subtype `00`.
- `null` is never converted and stays `null` (`CONVERT_NULL`), including as a `set` member; it is valid when the declared schema accepts it. Values that are not JSON (already native, for example read by an ECSON decoder, as `@ecson/schema` does) pass unchanged when they are native to the type, that is, when the codec encodes them with the type's tag; a native of another type (a `Date` in an `instant` field, a `bigint` in a `date` field) fails with `CONVERT_FAIL`.
- `$ref` (`CONVERT_REF`): a value whose subschema reaches a subschema with `estype` through `$ref` (local, by `$anchor`, chained or in another document of `options.schemas`) is converted as by that subschema; a `$ref` to the definitions document follows `DEFS_EQUIVALENT`.
- Errors: `EstypeError` with `code` `CONVERT_FAIL` and the value's `path` (keys and indices; `pointer` gives the same path as a JSON Pointer, RFC 6901, the form that `CONVERT_PATH_POINTER` recommends); `rule` carries the ECSON rule when the failure comes from ECSON's validation (for example `TYPE_BIGINT`). Malformed ECSON form: `EcsonError` (from the consumer's `@ecson/core` copy, re-exported by the package) with the ECSON code (`TYPEDEF_VALIDATE`), the value's `path` (the path inside the form, which `CONVERT_MALFORMED_DETAIL` allows attaching, is in the `path` of the error in `cause`, for example `['$set', 1, '$bigint']`) and ECSON's `rule`; this error has no `pointer` (use `toPointer(error.path)`; a gap of `CONVERT_PATH_POINTER`, `docs/spec-issues.md` item 16). `CONVERT_UNSUPPORTED` (`CONFORMANCE_UNSUPPORTED`) when the codec does not know the value's type, including a codec with `unknownTags: 'error'`: the value never passes without conversion. `REF_UNRESOLVED` when a `$ref` points to an unknown document.
- Invalid schema: the schema is checked when the converter is created, as in compilation (`checkSchema`, `COMPILE_INVALID_ESTYPE`). An invalid `estype`, or two different `estype` values that apply to the same value (`ESTYPE_CONFLICT`, for example `allOf: [{ estype: 'date' }, { estype: 'bigint' }]`), throws `EstypeError` before any value, with the subschema's path.

Options:

| Option | Use |
|---|---|
| `codec` | ECSON codec with the types to convert (default: `@ecson/core`, core type set). For example `createCodec({ types: [moneyType] })`. |
| `schemas` | Other documents (with `$id`) that `$ref` may point to. The definitions document is always available. |
| `load(uri)` | Called for documents that are not in the index; returns the schema or `undefined`. |
| `validate(schema, value, location)` | Decides `anyOf`, `oneOf`, `if`/`then`/`else` and `contains`. `location` is the subschema's `{ document, pointer }`. Returning `undefined` falls back to the approximate check. |

Without `validate`, the conditional applicators use an approximate check (`type`, `const`, `enum`, `required`, `properties`, `additionalProperties: false`, `items`, `prefixItems`, `allOf`, `anyOf`, `oneOf`, `$ref` and ECSON form), enough for nullable fields, unions discriminated by `const` and simple `if`. The `oneOf` produced by compilation is decided by the value's form. The `@estype/ajv` plugin passes Ajv as `validate`.

### `createConverter(schema, options?)`

Checks and indexes the schema once and returns `(value) => converted value`, to convert several values with the same schema. The check (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`) follows `$ref` into the documents of `options.schemas`, but not into those that `options.load` would bring in later.

### `convertValue(type, value, options?)`

Converts a single value to an ES type (ECSON or plain form), without a schema. Options: `codec`, `path` (for the error).

```ts
import { convertValue } from '@estype/convert';
convertValue('date', '2026-11-13T10:00:00.000Z');   // Date
convertValue('bigint', { $bigint: '9007199254740993' }); // 9007199254740993n
convertValue('set', [1, 2]);                        // Set { 1, 2 }
```

Also exported: `isEcsonForm(value, type)`, `isJsonValue(value)`, `toPointer(path)`, `defaultCodec`, `CORE_CONVERT_TYPES`.

## For schema-based reading in ECSON (`CONVERT_ECSON_WITH_SCHEMA`)

This API was made to be reused by ECSON's schema-based reading (another agent). Suggested path, without a circular dependency (`@estype/convert` receives the codec as a parameter):

1. Read the text as a JSON tree (`parsePlain` from `@ecson/core`, which does not interpret typed values).
2. `createConverter(schema, { codec })(tree)`: converts the positions with `estype`, in the ECSON or plain form, with the caller's codec (which may have BSON, References and application types).
3. Positions without `estype` remain a JSON tree. If the reading also needs to decode typed values outside these positions, decode those subtrees with `codec.decode` beforehand, or walk the tree with the same index (`createIndex`, `indexDocument`, `resolveRef` from `@estype/core`). Do not `decode` the whole tree before the conversion: the plain form of a position with `estype` must arrive as JSON.

Points of attention: `null` stays `null`; nested subschemas also apply to the members of an already native `Set` or `Map` (decoded beforehand by ECSON), rebuilt when a member changes; errors have `path` in keys and indices (`toPointer` gives the JSON Pointer).

## License

Apache 2.0. Copyright 2026 Gustavo Gondim. See [LICENSE](LICENSE).
