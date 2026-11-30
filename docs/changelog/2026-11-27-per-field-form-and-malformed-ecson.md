# 2026-11-27: per-field form and malformed ECSON form

Short builder agent session, requested by the coordinator ("LingoData specs backlog"), after two new rules in section 4 of the spec (main `24d08e5`), decided by the author. Branch `convert-form-malformed` (from `main` `24d08e5`), worktree `~/repos/lingodata/.worktrees/estype-convert-form-malformed`, not merged. Spec not changed.

## Rules

- `CONVERT_FORM_PER_FIELD`: the form of each value (ECSON or plain JSON) is decided per field; a document can mix the two. This was already the behavior (the conversion decides by the form of each value); now it is cited in the code and has vectors.
- `CONVERT_MALFORMED_ECSON`: a malformed ECSON form value is the ECSON `TYPEDEF_VALIDATE` error, with the path of the value.

## What changed

- **`@estype/convert`:** a malformed ECSON form is now thrown as `EcsonError` (ECSON code, ECSON `rule` such as `TYPE_DATE_READ`, `path` of the value; the original error with the path inside the form in `cause`). Before, it was `CONVERT_FAIL`. A rejected plain JSON form is still `CONVERT_FAIL`. The package re-exports `EcsonError` (from the consumer's copy, peer).
- **`@estype/ajv`:** reports the malformed ECSON form as not valid, error `keyword: "estype"` with `params.rule: "TYPEDEF_VALIDATE"` and `params.ecsonRule`.
- **Vectors:** 12 new in `convert.json` (5 of `CONVERT_FORM_PER_FIELD`, 6 of `CONVERT_MALFORMED_ECSON`, 1 contrast with `CONVERT_FAIL`); 3 old ones (2 in `convert.json`, 1 in `convert-extension-bson.json`) now cite the new rule. The runner accepts `EcsonError` when the vector expects `TYPEDEF_VALIDATE`; `conformance/README.md` documents the code.
- **Docs:** `docs/spec-issues.md` item 15 (error path and class; other ECSON failures), `docs/decisions.md`, READMEs of `@estype/convert` and `@estype/ajv`.

## Numbers

- Unit tests: 91 (4 new), Bun 1.2.19 and Node 24.19.0.
- Vectors: 568/568 on Bun and Node; 17/17 testable rules covered (2 not testable). Before: 556, 15/17.

## Frozen copy for ECSON

`@ecson/schema` needs this version of `@estype/convert`. Frozen copy in `~/repos/lingodata/.worktrees/estype-convert-a89cb93` (detached worktree at commit `a89cb93` of this branch, with `bun install`, `bun run build` and `bun pm pack` of `@estype/core` and `@estype/convert` in `pack/`), like `estype-convert-e06c106`. The commit of this summary comes later and only changes docs.

## Open items

- `spec-issues.md` item 15: the spec should say whether the path inside the form can appear and whether other ECSON failures follow the same rule.
- Merge into `main` before the ECSON branch `schema-malformed-ecson`.
