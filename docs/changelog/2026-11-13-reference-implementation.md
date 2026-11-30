# 2026-11-13: ESType reference implementation

Builder agent session, requested by the coordinator ("LingoData specs backlog"). Branch `feat/reference-impl`, worktree `~/repos/lingodata/.worktrees/estype-impl`, not merged. Spec: `spec/` 0.1.0 (not changed).

## What was done

- Bun monorepo with three MIT packages (`packages/`), TypeScript 7, Node 24.19.0 (Volta) and Bun 1.2.19:
  - `@estype/core` (Compiler): `checkEstype`, `checkSchema`, `compile`, `ecsonBranch`, `isCompiledEstype`, vocabulary and dialect meta-schema, definitions document, index and `$ref` resolution, `conformance`.
  - `@estype/convert` (Converter with the core): `convert`, `createConverter`, `convertValue`, with `@ecson/core` from the frozen copy (`file:`).
  - `@estype/ajv`: plugin (`estype(ajv)`) and `validateAndConvert`.
- Conformance: 10 vector files, 530 cases (514 pass, 16 skipped because they need the BSON, References and Error sets), 15/15 testable rules covered, 2 not testable (`SPEC_SEMVER`, `CONFORMANCE_DECLARE`). Runner in `scripts/conformance.ts`, adapted from ECSON, with the `error.path` extension.
- Unit tests: 82, on Bun and Node 24.
- Documents: `docs/plans/2026-11-13-reference-implementation.md`, `docs/decisions.md`, `docs/spec-issues.md` (14 items), package READMEs with examples checked by running them.

## Main decisions

- Three packages, so the core has no dependencies and the conversion can be reused by ECSON's read with schema without Ajv.
- The Ajv plugin intercepts `ajv._addSchema` (every schema goes through it) and compiles first; it registers `date-time` and `date` as annotation for strict mode.
- Conversion by its own walk of the schema, reading the original value and writing to a copy, instead of an Ajv modifying keyword (which would convert inside `oneOf`/`anyOf` branches evaluated later). The plain form is mapped to the tag's serialized form and decoded by ECSON, which validates.
- `$schema` and `$vocabulary` stay outside the `oneOf`; `null` is never converted.

## Learnings

- In Ajv 8, a macro keyword adds to the schema and does not replace it; there is no schema transformation hook; `getSchema("<id>#<pointer>")` compiles subschemas with the right base, including for URN keys (`urn:estype:anon:N`).
- Ajv is CommonJS: with `moduleResolution: nodenext`, use the named exports (`import { Ajv2020 } from 'ajv/dist/2020.js'`) and, for the base class type, `import type * as M from 'ajv/dist/core.js'; type AjvCore = M.default`.
- `bun run` may pick another `node` from the PATH (here 23.6.1); `npm run` respects Volta.
- Node 24 in type-stripping mode does not accept parameter properties; `erasableSyntaxOnly` catches this in the typecheck.

## Gaps and open items

- Spec problems with practical effect (items 13 and 14 of `spec-issues.md`): the default plain branch of `rel` and declarations without `type` accept objects, and the ECSON form matches both branches of the `oneOf`, so it is rejected. The implementation follows the spec; the READMEs advise declaring `type`.
- Conversion of `binary`, `oid`, `numberDecimal`, `timestamp`, `rel`, `error` and application types only with a codec that knows them; `@ecson/bson` and `@ecson/references` from the frozen copy do not install outside the ECSON monorepo (`workspace:*`), and the copy does not have the `$error` set. Vectors for these types stay skipped.
- Read with schema inside ECSON (`CONVERT_ECSON_WITH_SCHEMA` in ECSON itself): left for another agent; suggested path in the `@estype/convert` README.
- Approximations in the conversion walk: static `$dynamicRef`, approximate `unevaluated*`, conditionals without a validator use an approximate check.

## Suggested next steps

1. Decide the proposals for items 13 and 14 (for example, replace `oneOf` with `anyOf` in the compilation) and items 1 and 2 (outside keywords, meta-schema URIs).
2. When `@ecson/bson`, `@ecson/references` and the `$error` set can be consumed outside the ECSON monorepo, load them in the runner to run the extension vectors.
3. Merge the branch and publish the packages when the `@estype` scope exists on npm.
