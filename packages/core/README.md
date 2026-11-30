# @estype/core

Reference implementation of [ESType](../../spec/) 0.1.0 (ECMAScript types for JSON Schema), level **Compiler**: validation of `estype` values, schema compilation (section 2), vocabulary meta-schema and definitions document (section 3).

Runtime-independent TypeScript (standard APIs only), tested on Node 24 and Bun. No dependencies. ESM only, Node >= 24.

## Conformance

```ts
import { conformance } from '@estype/core';
conformance.level;            // 'Compiler'
conformance.types;            // the 22 ES types of table 2.1
conformance.applicationTypes; // true: namespaced types, such as 'acme.money'
```

With `@estype/convert`, the level becomes **Converter** (see the README of that package).

## Installation

```sh
npm install @estype/core
# or: bun add @estype/core
```

The npm package contains only `dist/` (JS and `.d.ts`), this README and the license. To develop in this repository, tools that understand the `@estype/source` condition (for example `bun --conditions=@estype/source`, `node --conditions=@estype/source` or `customConditions` in `tsconfig.json`) read the TypeScript directly, without a build. The condition points to `src/`, which is not published, so it only works inside the monorepo.

## API

### Compile

```ts
import { compile } from '@estype/core';

compile({ title: 'Created at', type: 'string', format: 'date-time', estype: 'date' });
// {
//   title: 'Created at',
//   estype: 'date',
//   oneOf: [
//     { type: 'object', required: ['$date'], properties: { $date: true }, additionalProperties: false },
//     { allOf: [
//       { type: 'string', format: 'date-time' },
//       { not: { type: 'object', required: ['$date'], properties: { $date: true }, additionalProperties: false } }
//     ] }
//   ]
// }

compile({ estype: 'bigint' });                // plain branch: allOf of the default { type: 'integer' } and the exclusion of the ECSON form
compile({ estype: 'bigint', type: 'integer', minimum: 0 }); // the declared schema replaces the default
compile(compile(schema));                     // same as compile(schema) (COMPILE_IDEMPOTENT)
compile({ estype: 'acme.money' });            // EstypeError COMPILE_NO_DEFAULT: declare the plain form
```

The compiled schema is ordinary JSON Schema 2020-12: any validator accepts the ECSON form and the declared plain form without knowing ESType. The plain branch is an `allOf` of the declared schema (or the default) with `{ not: <ECSON branch> }` (`COMPILE_PLAIN_BRANCH`), so the ECSON form matches exactly one branch of the `oneOf`, even with a declared schema that has no `type`. `compile` never changes its input.

Keywords that stay outside the `oneOf`: `estype`, `$id`, `$anchor`, `$dynamicAnchor`, `$defs`, `$comment`, `title`, `description`, `default`, `deprecated`, `readOnly`, `writeOnly`, `examples`, `$schema` and `$vocabulary` (`COMPILE_OUTSIDE_KEYWORDS`).

A subschema with an already compiled `estype` (`COMPILE_DETECT`) is left as it is: a `oneOf` of exactly two branches, the ECSON branch of T and an `allOf` of a schema with `{ not: <ECSON branch of T> }`, and no keywords other than the ones that stay outside. Any other `oneOf` belongs to the author and goes to the plain branch.

Compilation moves the declared schema inside the `oneOf`, so a `$ref` with a JSON Pointer into a subschema with `estype` (for example `#/properties/a/items`) no longer resolves; use `$defs` or `$anchor` as the target, which stay outside (note in section 2).

### Validate `estype` values and schemas

```ts
import { checkEstype, checkSchema, isEstype } from '@estype/core';

isEstype('date');          // true
isEstype('acme.money');    // true: namespaced application type
checkEstype('$date');      // EstypeError ESTYPE_KEYWORD (without the "$")
checkEstype('class');      // EstypeError ESTYPE_EXCLUDED
checkSchema({ estype: 'date', $ref: 'https://lingodata.dev/estype/defs/0.1#/$defs/date' }); // ESTYPE_SUBSCHEMA
checkSchema({ allOf: [{ estype: 'date' }, { estype: 'bigint' }] });   // ESTYPE_CONFLICT
checkSchema({ anyOf: [{ estype: 'date' }, { estype: 'bigint' }] });   // ok: alternative branches
checkSchema(schema, { schemas: [other] });  // follows $ref to other documents (by $id), without checking them
```

`compile` runs the same `checkSchema` and fails for an invalid `estype` (`COMPILE_INVALID_ESTYPE`): a value that does not name an ES type, an excluded type, `estype` next to a `$ref` whose target has `estype`, and two different `estype` values that apply to the same value (`ESTYPE_CONFLICT`: the subschema itself and the ones reached through `allOf` and `$ref`, repeatedly; the branches of `anyOf`, `oneOf` and `not` are left out). A `$ref` to the definitions document counts as the `estype` of the entry.

### Definitions document and meta-schemas

```ts
import { definitions, definitionRef, vocabularyMetaSchema, dialectMetaSchema } from '@estype/core';

definitions.$id;              // 'https://lingodata.dev/estype/defs/0.1' (provisional)
definitions.$defs.date;       // compile({ estype: 'date' })
definitionRef('date');        // 'https://lingodata.dev/estype/defs/0.1#/$defs/date'
vocabularyMetaSchema.$id;     // 'https://lingodata.dev/estype/meta/0.1' (provisional)
dialectMetaSchema.$id;        // 'https://lingodata.dev/estype/schema/0.1': 2020-12 + ESType, to use in $schema
dialectMetaSchema.$vocabulary['https://lingodata.dev/estype/vocab/0.1']; // false (ESTYPE_DIALECT_VOCABULARY)
```

Both meta-schemas declare the vocabulary with `false` in `$vocabulary`: a validator that does not know ESType still processes schemas of the dialect and treats `estype` as an annotation.

### Errors

Every failure is an `EstypeError` with `code` (rule code: `ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`, `COMPILE_NO_DEFAULT`, `CONVERT_FAIL`; or implementation codes: `SCHEMA_INVALID`, `REF_UNRESOLVED`, `CONVERT_UNSUPPORTED`), `category` (`malformed` or `unsupported`), `path` (keys and indexes down to the subschema, or down to the value in conversion) and `pointer` (the `path` as a JSON Pointer, `CONVERT_PATH_POINTER`).

### Constants and utilities

`SPEC_VERSION`, `VOCABULARY_URI`, `META_SCHEMA_URI`, `DIALECT_URI`, `DEFINITIONS_ID`, `DEFAULT_PLAIN_SCHEMAS`, `ES_TYPES`, `EXCLUDED_TYPES`, `OUTSIDE_KEYWORDS`; `ecsonBranch(T)`, `plainBranch(T, plain)`, `isCompiledEstype(S)`, `definitionType(uri)`; `$ref` index and resolution (`createIndex`, `indexDocument`, `resolveRef`), used by conversion.

## License

Apache 2.0. Copyright 2026 Gustavo Gondim. See [LICENSE](LICENSE).
