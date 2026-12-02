# ESType conformance vectors

Language-independent test vectors for the ESType specification (spec id `estype`, specVersion `0.1.0`). They use the **common format** shared by the LingoData specifications (format `1`), which is owned by ECSON: files, case members, errors, host value description language, capabilities and the coverage report are defined in the [ECSON conformance README](https://github.com/lingodata/ecson/blob/main/conformance/README.md). This document describes only what is specific to ESType.

Every vector cites the rule code it tests (`rule`, a code or an array of codes, the first one being the main rule). A runner in any language reads the vectors, runs each case against its implementation, reports pass, fail or skip per case, and prints a coverage report: rules of the specification (read from `spec/sections/*.md`) that no vector covers.

## 1. Files

All files have `"spec": "estype"` and `"specVersion": "0.1.0"`.

- `keyword.json`: `estype` values (section 1), valid, invalid and excluded.
- `subschema.json`: where `estype` may appear (`ESTYPE_SUBSCHEMA`) and how many apply to one value (`ESTYPE_CONFLICT`); both fail compilation (`COMPILE_INVALID_ESTYPE`).
- `compile.json`: compilation (section 2).
- `definitions.json`: the definitions document (section 3) and `$ref` equivalence.
- `vocabulary.json`: vocabulary URI and the dialect meta-schema.
- `validate.json`: compiled schemas run on a plain JSON Schema 2020-12 validator.
- `convert.json`: conversion to native values (section 4), with the ECSON core type set only (so `oid` and application types are not supported: `CONFORMANCE_UNSUPPORTED`).
- `convert-extension-bson.json`, `convert-extension-references.json`, `convert-extension-error.json`: conversion of types that the ECSON core alone does not convert; each file declares the type set it needs in `typeSets` (section 5).

## 2. Operations

| `op` | `input` | `expect` |
|---|---|---|
| `checkEstype` | any JSON value, taken as the value of an `estype` keyword | `true`, or `error` (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`) |
| `compile` | a schema | the compiled schema, or `error` (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`, `COMPILE_NO_DEFAULT`) |
| `definition` | an ES type (string) | the entry of that type in `$defs` of the definitions document |
| `vocabulary` | `null` | `{ "vocabulary": <vocabulary URI>, "metaSchema": <$id of the vocabulary meta-schema>, "dialect": <$id of the dialect meta-schema>, "definitions": <$id of the definitions document>, "dialectVocabulary": <value of the vocabulary URI in `$vocabulary` of the dialect meta-schema> }` |
| `validate` | `{ "schema": <schema>, "instance": <JSON> }` | boolean: the instance validates against `compile(schema)` |
| `metaSchema` | a schema | boolean: the schema is valid against the ESType dialect meta-schema |
| `convert` | `{ "schema": <schema>, "value": <JSON> }` | a host value description (ECSON README, section 4), or `error` (`CONVERT_FAIL`, the ECSON code `TYPEDEF_VALIDATE` for a malformed ECSON form, `CONVERT_UNSUPPORTED` for a type the converter does not support, or a schema error such as `ESTYPE_CONFLICT`) |

Notes per operation:

- `compile`: the compiled schema is compared as JSON: object members in any order, array elements in order (the order of `oneOf` branches matters: ECSON branch first). The input schema must not be changed.
- `definition`: besides the entry, the runner checks that the document has `$id` `https://lingodata.dev/estype/defs/0.1` and `$schema` `https://json-schema.org/draft/2020-12/schema`.
- `vocabulary`: `dialectVocabulary` is `false` (`ESTYPE_DIALECT_VOCABULARY`): a validator that does not know ESType still processes schemas of the dialect.
- `validate`: a fresh, plain JSON Schema 2020-12 validator per case, without ESType support and without format validation (`format` is an annotation). The definitions document is registered under its `$id`, so schemas may `$ref` it. Vectors cover the ECSON form with the default plain schema of `rel` and with declared schemas without `type`: the plain branch excludes the ECSON form, so it matches exactly one `oneOf` branch.
- `metaSchema`: validates against the dialect meta-schema (JSON Schema 2020-12 plus the ESType vocabulary). `estype` is checked in nested subschemas too (the meta-schemas use `$dynamicAnchor`).
- `convert`: `value` is JSON already read; the result is a host value, so the expectation uses the host value description language (a plain object is `{ "type": "object", "value": { ... } }`). Runners whose implementation does not provide conversion skip these files (the Compiler level of section 5.1 of the specification does not need them). The runner also checks that `value` is not changed. For `CONVERT_NESTED`, a `Set` is the array of its members and a `Map` the array of its `[key, value]` pairs; the declared schema applies to them after conversion, in the ECSON form too.

## 3. Errors

The format of the common README is extended with `error.path`, `error.pointer` and `error.formPath`:

```json
{ "rule": "CONVERT_FAIL", "category": "malformed", "path": ["items", 1], "pointer": "/items/1" }
{ "rule": "TYPEDEF_VALIDATE", "category": "malformed", "path": ["v"], "formPath": ["$set", 1, "$bigint"] }
```

- `rule` is the code of the violated rule and `category` one of the categories of the common format. Messages are never compared.
- `path` is optional: an array of object keys (strings) and array indexes (numbers). When present it is compared exactly, in order. For schema errors it is the path of the subschema in the schema (`[]` for the root); for `CONVERT_FAIL` and `TYPEDEF_VALIDATE` it is the path of the value in the input (for `TYPEDEF_VALIDATE`, the path of the value in the ECSON form, not a path inside the form). A member of an ECSON form converted by a nested subschema (`CONVERT_NESTED`) has the tag in its path (`["v", "$set", 1]`). The array is the JSON Pointer of `CONVERT_FAIL` split in tokens (`/v/$set/1`).
- `pointer` is optional: the path as a JSON Pointer (RFC 6901), the form `CONVERT_PATH_POINTER` recommends (`/a~1b/m~0n` for `["a/b", "m~n"]`). Vectors give it only for `CONVERT_FAIL`; the TypeScript implementation reports `TYPEDEF_VALIDATE` with the ECSON error, whose path is an array only (see `docs/spec-issues.md`).
- `formPath` is optional: the path inside the ECSON form, starting with the tag (`CONVERT_MALFORMED_DETAIL`, a MAY). The TypeScript implementation reports it as the path of the ECSON error in `cause`. Runners of implementations that do not add this detail ignore the member.

Categories used:

- `malformed`: `ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`, `CONVERT_FAIL`. In `compile`, the first four are the failures of `COMPILE_INVALID_ESTYPE`, which the vectors cite next to the rule broken.
- `malformed`, ECSON error: `TYPEDEF_VALIDATE` (`CONVERT_MALFORMED_ECSON`). It is the error of the ECSON implementation (in TypeScript, `EcsonError`), not an ESType error; the `rule` of the expected error is the ECSON code.
- `unsupported`: `COMPILE_NO_DEFAULT` (the type has no default plain schema and the declared schema has no keyword).
- `unsupported`: `CONVERT_UNSUPPORTED` (`CONFORMANCE_UNSUPPORTED`): the converter does not support the ES type of the value (in TypeScript, the ECSON codec does not know its tag). It is an implementation code, like `TYPEDEF_VALIDATE` for `CONVERT_MALFORMED_ECSON`; the vectors cite the rule in `rule` and the code in `error.rule`.

## 4. Rules without vectors

Reported as **not testable** by the coverage report, never as failures:

| Rule | Why |
|---|---|
| `SPEC_SEMVER` | Versioning of the specification document itself, not behavior of implementations. |
| `CONFORMANCE_DECLARE` | A statement in the documentation and in an export (`conformance`), not behavior; checked by unit tests. |

## 5. Type sets (`typeSets`)

An ECSON implementation with only the core type set converts only the core types. Conversion of other ES types needs ECSON type sets, so the vectors that use them live in separate files with `typeSets`, and a runner that does not have the sets skips the file and reports it. The TypeScript runner loads `@ecson/bson` and the References and Error sets of `@ecson/core`, and converts these files with a codec that knows the declared sets (`createCodec({ types })`, passed as the `codec` option). Since `@ecson/core` 0.2.0, every codec of the reference implementation, the default one included, also has References and Error; no vector depends on their absence.

- `bson`: `oid`, `numberDecimal`, `timestamp`, `binary`. Descriptions: `bson.objectId`, `bson.decimal128`, `bson.timestamp`, `bson.binary` (ECSON README, section 4).
- `references`: `rel`. Description: `{ "type": "rel", "value": <JSON> }`.
- `error`: `error`. Description: `{ "type": "error", "name": <string>, "message": <string>, "cause"?: <description> }` (ECSON README, section 4).

Application types (namespaced, such as `acme.money`) need a type definition made by the application, so no vector converts them; their compilation is covered by `compile.json`.

## 6. Running (TypeScript)

```sh
bun run conformance        # Bun
npm run conformance:node   # Node 24 (npm uses the Node pinned by Volta; `bun run` may pick another node from PATH)
bun run conformance --write   # also writes conformance/coverage.md
```

The vectors of `@estype/core/read` (section 4 through an ECSON reader, `CONVERT_ECSON_WITH_SCHEMA`) are in [`read/`](read/README.md), with their own runner (`bun run conformance:read`) and report (`read/coverage.md`).

The runner is `scripts/conformance.ts` (the host value description language is in `scripts/conformance/host.ts`, copied from the ECSON reference implementation; the descriptions of the type sets are in `scripts/conformance/sets.ts`, adapted from the ECSON runner). It prints failures, skip reasons and the coverage report, and exits with a non-zero code when a case fails. `conformance/coverage.md` is generated: do not edit by hand.
