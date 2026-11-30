# Issues found in the spec (ESType 0.1.0)

Log kept by the builder of the reference implementation (2026-11-13). The spec was not changed; each item gives the interpretation followed in the code (marked with the rule code) and a proposal. Items resolved by the author in the spec have a **Status** line.

## 1. `$schema` and `$vocabulary` missing from the list of keywords that stay outside

- File: `spec/sections/02-compilation.md`, `COMPILE_OUTSIDE_KEYWORDS`.
- Problem: the list does not include `$schema` or `$vocabulary`. Followed to the letter, `{ "$schema": "...", "estype": "date" }` moves `$schema` to the plain branch, which is not a resource root; JSON Schema 2020-12 (Core, section 8.1.1) says `$schema` MUST NOT appear outside resource roots. With `$id` outside and `$schema` inside, the resource loses its dialect.
- Interpretation: `$schema` and `$vocabulary` stay outside, like `$id` (`OUTSIDE_KEYWORDS` in `packages/core/src/constants.ts`).
- Proposal: add `$schema` and `$vocabulary` to the list.
- **Status:** resolved by the spec on 2026-11-27 (`COMPILE_OUTSIDE_KEYWORDS` includes `$schema` and `$vocabulary`). The interpretation became a rule; vectors `outside keyword: $schema` and `$vocabulary` in `compile.json`.

## 2. Meta-schema URI not defined

- File: `spec/sections/01-vocabulary.md`, `ESTYPE_VOCABULARY_URI`.
- Problem: the spec defines the URI of the vocabulary and of the definitions document, but not the one of the meta-schema that describes `estype`, nor the one of a dialect (2020-12 + ESType) that schemas can declare in `$schema`.
- Interpretation: vocabulary meta-schema at `https://lingodata.dev/estype/meta/0.1` and dialect at `https://lingodata.dev/estype/schema/0.1`, following the 2020-12 pattern (`.../vocab/...`, `.../meta/...`). Both provisional.
- Proposal: the spec names both URIs (and publishes them together with the vocabulary one).
- **Status:** resolved by the spec on 2026-11-27 (`ESTYPE_VOCABULARY_URI` names the meta-schema `https://lingodata.dev/estype/meta/0.1` and the dialect `https://lingodata.dev/estype/schema/0.1`, the URIs the implementation already used). The `vocabulary` vector checks both. On 2026-11-30 the two URIs got their own rules (`ESTYPE_META_SCHEMA_URI`, `ESTYPE_DIALECT_URI`) and the definitions document moved to `https://lingodata.dev/estype/defs/0.1`.

## 3. "Subschema that describes a value" is not verifiable

- File: `spec/sections/01-vocabulary.md`, `ESTYPE_SUBSCHEMA`.
- Problem: the first part ("MUST appear in a subschema that describes one value") does not say what a subschema that does not describe a value would be. Every subschema describes the instance it is applied to.
- Interpretation: only the second part is checked (`estype` next to a `$ref` whose target, resolvable in the document itself or in the definitions document, also has `estype`). `estype` in positions that are not subschemas (inside `const`, `enum`, `default`, `examples`, or as a property name) is not a keyword and is ignored.
- Proposal: rewrite the first part (for example, "`estype` is a keyword of a schema object") or remove it.
- **Status:** resolved by the spec on 2026-11-27 (`ESTYPE_SUBSCHEMA`: "`estype` is a keyword of a schema object"; only the `$ref` part is verifiable, as before).

## 4. Converting `null` in nullable fields

- File: `spec/sections/04-conversion.md`, `CONVERT_PLAIN_SHOULD`, `CONVERT_FAIL`; ECSON section 5.3.
- Problem: in the plain JSON form of ECSON, `null` is the form of an invalid date and of `NaN`/`Infinity`. A schema `{ "estype": "date", "type": ["string", "null"] }` declares a nullable field; converting `null` into an invalid date would be surprising, and failing with `CONVERT_FAIL` would reject a value the schema accepts.
- Interpretation: `null` is never converted; it stays `null` (`convertValue` in `packages/convert/src/value.ts`).
- Proposal: section 4 says that `null` is kept when the schema accepts it.
- **Status:** resolved by the spec on 2026-11-27 (`CONVERT_NULL`). Vectors in `convert.json`, including `number` (whose plain JSON form of `NaN` is `null`) and `set` members.

## 5. Forms accepted in conversion when the declared schema differs from the default

- File: `spec/sections/04-conversion.md`, `CONVERT_PLAIN_SHOULD`; `spec/sections/02-compilation.md`, `COMPILE_PLAIN_BRANCH`.
- Problem: the author can declare another plain form (for example `bigint` as a digit string, recommended by I-JSON, or `date` as an epoch integer). Section 4 speaks of converting "from its plain JSON form", which in ECSON is only one per type.
- Interpretation: conversion accepts the plain JSON form of ECSON and also the serialized form of the tag (the inner value of the typed value): `bigint` accepts an integer number or a string; `date` accepts an RFC 3339 string, an expanded year or an epoch integer; `number` accepts a number or `"NaN"`, `"Infinity"`, `"-Infinity"`, `"-0"`; `regexp` accepts `"/source/flags"` or `{ source, flags }`; `bytes` accepts Base64 (becomes `Uint8Array`) or `{ type, data }`.
- Proposal: section 4 says which forms a converter accepts (at least the plain JSON form of ECSON and the serialized form of the tag).
- **Status:** resolved by the spec on 2026-11-27 (`CONVERT_ACCEPTED_FORMS`: plain JSON form and serialized form from inside the tag). Vectors in `convert.json` and `convert-extension-bson.json` (`binary` as `{ base64, subType }`).

## 6. Subschemas nested inside the ECSON form

- File: `spec/sections/02-compilation.md` and `04-conversion.md`.
- Problem: in `{ "estype": "set", "items": { "estype": "date" } }`, the ECSON branch only checks the form; `items` stays in the plain branch. With the input `{ "$set": ["2024-01-15T00:00:00.000Z"] }`, the spec does not say whether conversion applies `items` to the members of the `Set`.
- Interpretation: inside the ECSON form only the ECSON rules apply (the `Set` keeps the string); nested subschemas apply only to the plain form.
- Proposal: make it explicit in section 4.
- **Status:** resolved by the spec on 2026-11-27, in the opposite sense to the interpretation (`CONVERT_NESTED`: nested subschemas apply to the members after conversion, also in the ECSON form). Conversion changed (`docs/decisions.md`, "Nested subschemas after conversion"): `{ "$set": ["2024-01-15T00:00:00.000Z"] }` with `items: { estype: "date" }` gives a `Set` with a `Date`.

## 7. Grammar of application tags

- File: `spec/sections/01-vocabulary.md`, `ESTYPE_KEYWORD`; ECSON section 6.
- Problem: ECSON requires `.` in application tags, but does not define the allowed characters or empty segments (`acme.`, `.money`, `a..b`).
- Interpretation: non-empty segments separated by `.`, without a leading `$` (`/^[^$.][^.]*(?:\.[^.]+)+$/`).
- Proposal: ECSON defines the tag grammar; ESType references it.
- **Status:** resolved by the spec on 2026-11-27 (`ESTYPE_KEYWORD` cites the ECSON tag grammar, `TAG_GRAMMAR`, ECSON main `1720161`: two or more non-empty segments separated by `.`, the first without a leading `$`). The implementation's expression already followed this grammar; new vector `acme.$money` (valid).

## 8. Detecting the produced `oneOf` (`COMPILE_IDEMPOTENT`)

- File: `spec/sections/02-compilation.md`, `COMPILE_IDEMPOTENT`.
- Problem: an author can write `estype` with their own `oneOf` whose first branch is equal to the ECSON branch; there is no way to tell it apart from the produced `oneOf`.
- Interpretation: a subschema with `estype`, a `oneOf` of two branches (the first equal to the ECSON branch of T, the second an `allOf` of a schema and of `{ "not": <ECSON branch of T> }`), and no other keyword besides those that stay outside, is treated as compiled. A declared `oneOf` that does not have this shape goes to the plain branch.
- Proposal: accept this definition in the spec.
- **Status:** resolved by the spec on 2026-11-27 (`COMPILE_IDEMPOTENT` adopts the interpretation's definition). Vectors of a declared `oneOf` that does not have this shape in `compile.json`. On 2026-11-30 the definition became its own rule (`COMPILE_DETECT`), with its own vectors (branch order, ECSON branch of another type, keyword next to the `allOf`, three branches, different exclusion).

## 9. JSON pointers into the declared schema

- File: `spec/sections/02-compilation.md`, `COMPILE_REWRITE`.
- Problem: compilation moves the declared schema to `oneOf/1`. A `$ref` such as `#/properties/a/items`, which points inside a subschema with `estype`, stops resolving after compilation (the target becomes `#/properties/a/oneOf/1/allOf/0/items`). `$defs` stays outside, so `#/$defs/...` remains valid.
- Interpretation: no pointer rewriting; documented limitation.
- Proposal: recommend `$defs` and `$anchor` for `$ref` targets, or require compilation to rewrite these pointers.
- **Status:** resolved by the spec on 2026-11-27 ("References into declared schemas" note in section 2: recommends `$defs` and `$anchor`). No pointer rewriting; note in the README of `@estype/core`.

## 10. Referenced ECSON version and types outside the frozen copy

- File: `spec/sections/02-compilation.md` (table 2.1), `05-conformance-and-references.md`.
- Problem: the table includes `error` (Error set, ECSON section 4.3) and `ESTYPE_EXCLUDED` cites `class` (ECSON section 5.4), which entered ECSON 0.2.0 after commit `32d7af2`, used as the frozen copy of `@ecson/core`. The ESType spec does not say which ECSON version it refers to.
- Interpretation: compilation of all types; conversion of `error`, BSON (`binary`, `oid`, `numberDecimal`, `timestamp`), References (`rel`) and application types only with a codec that knows them (`CONVERT_UNSUPPORTED` otherwise). The conformance declaration lists the types converted by the default codec.
- Proposal: section 5.2 cites the ECSON version (or "ECSON 0.2.x").
- Note (2026-11-27): the frozen copy became `c94d306`, which already has `$error` and `$class`. The conformance runner loads the BSON, References and Error sets, and the vectors in `convert-extension-*.json` run. The question of the referenced version remains open.
- **Status:** resolved by the spec on 2026-11-27 (section 5.2 cites ECSON `0.2.x`). The frozen copy `c94d306` is from the 0.2 line.

## 11. Plain forms that lose information

- File: `spec/sections/04-conversion.md`; ECSON section 5.3.
- Problem: some plain JSON forms do not recover the value: registered `symbol` and unique `symbol` have the same form (the string), `bytes` loses the array type (`Float32Array` becomes Base64), `binary` loses the subtype.
- Interpretation: `symbol` becomes a unique symbol with the description; `bytes` becomes `Uint8Array`; `binary` uses subtype `00`. Whoever needs the exact value uses the ECSON form.
- Proposal: informative note in section 4.
- **Status:** resolved by the spec on 2026-11-27 ("Forms with loss" note in section 4, same as the interpretation).

## 12. How to report `CONVERT_FAIL`

- File: `spec/sections/04-conversion.md`, `CONVERT_FAIL`.
- Problem: "reported as not valid against the schema, with the path of the value" does not say the format of the path.
- Interpretation: path as a list of keys and indexes (`EstypeError.path`); in the Ajv plugin, JSON Pointer in `instancePath` of an error with `keyword: "estype"` and `params.rule: "CONVERT_FAIL"`. In the vectors, `error.path` is an array.
- Proposal: accept any form that identifies the value (JSON Pointer recommended).
- **Status:** resolved by the spec on 2026-11-27 (`CONVERT_FAIL`: the path SHOULD be a JSON Pointer). `EstypeError.pointer` and `toPointer` give the JSON Pointer; `path` remains an array, and the Ajv plugin uses JSON Pointer in `instancePath`. On 2026-11-30 the recommendation became `CONVERT_PATH_POINTER` and now also applies to `CONVERT_MALFORMED_ECSON`; the `EcsonError` part is the gap in item 16.

## 13. The default plain branch of `rel` accepts the ECSON form (high severity)

- File: `spec/sections/02-compilation.md`, table 2.1 and "Rationale" note; `COMPILE_PLAIN_BRANCH`.
- Problem: the default of `rel` is `{ "type": ["string", "object", "array"] }`, which accepts any object, including `{ "$rel": "https://example.com/a" }`. The ECSON form matches both branches and the `oneOf` rejects it: `compile({ "estype": "rel" })` does not accept the ECSON form of `rel`. This contradicts the note "the two branches never overlap". Confirmed with Ajv 8.20 (vectors in `conformance/vectors/validate.json` test only the plain form with the default).
- Interpretation: the table is followed to the letter (the `definition` vector of `rel` expects the spec default); conversion decides by the form of the value and is not affected.
- Proposal: a default that excludes objects with a single `$` key, for example `{ "anyOf": [{ "type": ["string", "array"] }, { "type": "object", "anyOf": [{ "required": ["href"] }, { "required": ["collection"] }] }] }` (the object forms of `$rel` always have `href` or `collection`).
- **Status:** resolved by the spec on 2026-11-27 (`COMPILE_PLAIN_BRANCH`: the plain branch is an `allOf` of the declared schema or the default and of `{ "not": <ECSON branch> }`; the "Rationale" note cites the `rel` default). Compilation generates the `allOf`; `validate.json` vectors accept the ECSON form of `rel` with the default.

## 14. Declared schema without `type` accepts the ECSON form

- File: `spec/sections/02-compilation.md`, `COMPILE_PLAIN_BRANCH`, `COMPILE_REWRITE` and "Rationale" note.
- Problem: JSON Schema validation keywords only apply to their own type. `{ "estype": "bigint", "minimum": 0 }` gives the plain branch `{ "minimum": 0 }`, which accepts objects; `{ "estype": "set", "items": { "estype": "date" } }` gives `{ "items": ... }`, which also accepts objects. In both cases the ECSON form matches both branches and the `oneOf` rejects it. Only the default branch and declared schemas with `type` (or with `required` of keys without `$`) avoid the overlap. The "Rationale" note only guarantees the separation for the defaults in table 2.1.
- Interpretation: compilation follows the spec (the declared schema becomes the plain branch unchanged). The README examples declare `type`. Conversion is not affected.
- Proposal (one of them): (a) when the declared schema has no `type`, copy the `type` of the default of T to the plain branch; (b) replace `oneOf` with `anyOf`, since the choice of branch in conversion is made by the form of the value; (c) require `type` in the declared schema (compilation fails without it). Option (b) also resolves item 13.
- **Status:** resolved by the spec on 2026-11-27, by the same change as item 13 (the exclusion applies to any declared schema, with or without `type`). `validate.json` vectors cover `{ "estype": "bigint", "minimum": 0 }` and `{ "estype": "set", "items": ... }` with the ECSON form. A declared schema without `type` still accepts other objects in the plain form, as JSON Schema dictates.

## 15. Path and class of the malformed ECSON form error (`CONVERT_MALFORMED_ECSON`)

- File: `spec/sections/04-conversion.md`, `CONVERT_MALFORMED_ECSON`, `CONVERT_FORM_PER_FIELD`; ECSON `TYPEDEF_VALIDATE`.
- Problem: (a) "with the path of the value" and the example (`TYPEDEF_VALIDATE` at `/createdAt`) point to the value; the ECSON decoder reports `TYPEDEF_VALIDATE` at the node of the serialized form that failed (`["createdAt", "$date"]`, or `["v", "$set", 0, "$date"]` for a malformed typed value inside a `$set`). The spec does not say whether the path inside the form can or must appear. (b) Other ECSON failures when decoding the form (`ESCAPE_DESERIALIZE` on a key collision inside a `$set`, `DEPTH_LIMIT`, `UNKNOWN_ERROR_MODE`) are not `TYPEDEF_VALIDATE`.
- Interpretation: (a) the path is the one of the value, exactly (`["createdAt"]`), as in the example; the original ECSON error, with the path inside the form, stays in `cause`. In the vectors, `error.path` is the one of the value. The error is an `EcsonError` with `code` `TYPEDEF_VALIDATE` and `rule` from ECSON (`TYPE_DATE_READ`); in the Ajv plugin, an error `keyword: "estype"` with `params.rule: "TYPEDEF_VALIDATE"` and `params.ecsonRule`. The plain JSON form that ECSON rejects remains `CONVERT_FAIL`. (b) Any `EcsonError` when decoding the ECSON form comes out as an `EcsonError` with the original code and the path of the value (`packages/convert/src/value.ts`, `decode`).
- Proposal: say that the path is the one of the value and that an implementation may attach the path inside the form as additional information; say whether other ECSON failures follow the same rule.
- **Status:** resolved by the spec on 2026-11-27 (`CONVERT_MALFORMED_ECSON`: path of the value; the path inside the form MAY be attached as extra information, which the implementation does in `cause`). Part (b) follows the interpretation.

## 16. JSON Pointer in the malformed ECSON form error (`CONVERT_PATH_POINTER`, SHOULD gap)

- File: `spec/sections/04-conversion.md`, `CONVERT_PATH_POINTER` (revision of 2026-11-30).
- Problem: the rule recommends JSON Pointer for the path of `CONVERT_FAIL` and of `CONVERT_MALFORMED_ECSON`. `CONVERT_FAIL` is an `EstypeError`, which has `pointer`. `CONVERT_MALFORMED_ECSON` is the `EcsonError` of `@ecson/core` (decision of 2026-11-27, `docs/decisions.md`), which only has an array `path`; ESType must not add properties to a class of another package.
- Situation: `@estype/ajv` complies (the `instancePath` is a JSON Pointer for both codes, with a test). `@estype/convert` complies only for `CONVERT_FAIL`; for `TYPEDEF_VALIDATE`, whoever needs the JSON Pointer uses `toPointer(error.path)`. The vectors give `error.pointer` only in `CONVERT_FAIL` cases.
- Proposal: `@ecson/core` gives `EcsonError` a `pointer` (JSON Pointer of the `path`), like `EstypeError`. Depends on the ECSON lib; nothing changes in ESType when that lands, besides vectors with `error.pointer` in the `TYPEDEF_VALIDATE` cases.
- **Status:** open (depends on `@ecson/core`).
