# 2026-11-27: gaps decided by the author

Builder agent session, requested by the coordinator ("Backlog das specs Lingo Data"), after the author decided the gaps of `docs/spec-issues.md` in the spec (main `308c9f2`). Branch `spec-gaps-2026-11-27` (from `main` `308c9f2`), worktree `~/repos/lingodata/.worktrees/estype-spec-gaps`, not integrated. Spec not changed.

## New or changed rules

- Section 1: `ESTYPE_SUBSCHEMA` with new text (only the `$ref` part is verifiable, as before); `ESTYPE_VOCABULARY_URI` names the meta-schema (`.../estype/meta/0.1`) and the dialect (`.../estype/schema/0.1`), the URIs the implementation already used; `ESTYPE_KEYWORD` cites the ECSON tag grammar (`TAG_GRAMMAR`, ECSON main `1720161`), which the implementation's expression already followed.
- Section 2: `COMPILE_OUTSIDE_KEYWORDS` with `$schema` and `$vocabulary` (already left outside); `COMPILE_IDEMPOTENT` with the exact definition of a compiled subschema (the implementation's); note about `$ref` into the declared part.
- Section 4: `CONVERT_ACCEPTED_FORMS`, `CONVERT_NULL` (already the behavior), **`CONVERT_NESTED` (change)**, `CONVERT_FAIL` with a recommended JSON Pointer, `CONVERT_MALFORMED_ECSON` with the path from inside the form as an optional detail; note on lossy forms.
- Section 5: ECSON `0.2.x`.

## What changed

- **`@estype/convert`, `CONVERT_NESTED`:** before, inside the ECSON form only the ECSON rules applied. Now the ECSON form and already native values are decoded and the declared schema is applied to the members: `Set` as an array of the members, `Map` as an array of `[key, value]` pairs. `{ "$set": ["2024-01-15T00:00:00.000Z"] }` with `items: { estype: "date" }` gives a `Set` with one `Date`. The error path of a member of the ECSON form includes the tag (`/days/$set/1`). `apply` was split into `apply` (the `estype` part), `applyDeclared` (the other keywords) and `applyMembers` (members of `Set`/`Map`).
- **`@estype/core`:** `EstypeError.pointer` (JSON Pointer of the `path`); `OUTSIDE_KEYWORDS` in the spec order; comments cite the new rules. `@estype/convert` re-exports `toPointer`.
- **Vectors:** 51 new (41 in `convert.json`, 3 in `convert-extension-bson.json`, 5 in `compile.json`, 1 in `keyword.json`, 1 in `vocabulary.json`); old vectors for `null` and serialized forms now cite `CONVERT_NULL` and `CONVERT_ACCEPTED_FORMS`; the vector that expected the string inside `$set` became `CONVERT_NESTED` and expects the `Date`. The `vocabulary` vector also checks the `$id` of the meta-schema and of the dialect.
- **Docs:** READMEs of `@estype/core`, `@estype/convert` and `conformance/`, `docs/decisions.md` (nested subschemas after conversion; path as JSON Pointer), `docs/spec-issues.md` (items 1 to 12 and 15 with **Status** resolved).
- **Unit tests:** 94 (3 new; 2 old ones changed with `CONVERT_NESTED`), Bun 1.2.19 and Node 24.19.0.

## Numbers

- Vectors: 619/619 on Bun and Node 24; 20/20 testable rules covered (2 not testable). Before: 568, 17/20 with the new spec.

## Impact on `@ecson/schema` (not changed)

`@ecson/schema` uses the frozen copy `estype-convert-a89cb93`, which does not have `CONVERT_NESTED`. When switching to this version:

- the test `nested schemas: plain set of dates mixing forms; inside an ECSON form the schema does not apply` (`packages/schema/test/schema.test.ts`) will receive a `Date` instead of the string and needs to change, as does the comment in `createReader` that cites item 6;
- on ECSON input the document is decoded first, so a `set` member that does not convert has the path `["tags", 0]` (index of the native `Set`); on JSON input, `["tags", "$set", 0]`.

## Open items

- Items 13 and 14 were already resolved; item 15 (b) (other ECSON failures when reading the form) follows the interpretation, the spec says nothing.
- `CONVERT_NESTED` covers `set` and `map`; an `error` with a declared `cause` is not walked (the spec mentions only `set` and `map`).
- New frozen copy for `@ecson/schema`, if the coordinator wants it.
