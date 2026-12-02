# Package consolidation (0.2.0)

Session 2026-12-02, request from the coordinator ("Lingo Data specs backlog"), on behalf of the author. Branch `chore/consolidate-packages`, worktree `~/repos/lingodata/.worktrees/consolidate-estype`, from `origin/main`. Developed against the ECSON worktree of the same session through `ECSON_DIR=… bun run link-local`. Nothing was published: the author dispatches ECSON 0.2.0 first, then ESType 0.2.0.

## Decisions

1. `@estype/convert` becomes the subpath `@estype/core/convert`; the reading with a schema of `@ecson/schema` (ECSON repository) becomes `@estype/core/read`. `@estype/ajv` stays a separate package (it depends on `ajv`).
2. `@ecson/core` `^0.2.0` is a peer dependency of `@estype/core`, not optional. ECSON no longer depends on ESType.
3. ECSON 0.2.0 has the References and Error type sets on by default, so the default codec of the conversion converts `rel` and `error`.
4. Version 0.2.0 for `@estype/core` and `@estype/ajv`.

Names, reasons and discarded alternatives: `docs/decisions.md`, "Package consolidation".

## What changed

- `packages/core/src/convert/` (from `packages/convert/src/`) and `packages/core/src/read/index.ts` (from ECSON `packages/schema/src/index.ts`); imports of `@estype/core` and `@estype/convert` became relative paths. `packages/core/package.json`: exports `./convert` and `./read`, peer `@ecson/core`. `@estype/ajv` imports `@estype/core/convert` and depends only on `@estype/core`.
- `CORE_CONVERT_TYPES` and the `conformance` of `@estype/core/convert` include `rel` and `error`; new test: `rel` and `error` convert with the default codec, in both forms.
- Tests: `packages/core/test/convert.test.ts`, `convert-value.test.ts` and `read.test.ts` (the 21 tests of `@ecson/schema`, with `error` from `@ecson/core`).
- Vectors: `conformance/read/` (the 91 vectors of ECSON `conformance/estype/`, titles renamed) with `scripts/conformance-read.ts` (from ECSON `scripts/conformance-schema.ts`), scripts `conformance:read` and `conformance:read:node`, part of `release.verify`. `scripts/conformance/sets.ts` loads References and Error from `@ecson/core` and exports `jsonEqual` and `safeJson` (used by the read runner).
- `package.json`: root devDependencies `@ecson/core` and `@ecson/bson` `^0.2.0` (no `@ecson/references` or `@ecson/error`), `build` with core and ajv, new `test:deno`.
- `scripts/release.ts` (the same change in ECSON): `publish` writes the `workspace:` dependencies at the version of the checkout, and `checkTarball` fails when an internal dependency differs. Found in this session: `bun pm pack` takes the version recorded in `bun.lock`, and the ESType `bun.lock` cannot be refreshed before ECSON 0.2.0 is on npm, so `@estype/ajv` 0.2.0 was packed with `@estype/core` `^0.1.1`.
- Docs: root README, `packages/core/README.md` (entries table, peer dependency, Conversion and Reading sections from the former READMEs), `packages/ajv/README.md`, `conformance/README.md`, `conformance/read/README.md`, `docs/decisions.md`.

## Results

| | Before (`origin/main`, 0.1.2, and ECSON `@ecson/schema` 0.1.1) | After |
|---|---|---|
| Unit tests, Bun / Node | 110 / 110 (6 files), plus 21 in `@ecson/schema` | 132 / 132 (7 files): 110 + 21 + 1 new; Deno 132 |
| Conformance, Bun / Node | 648 / 648 pass, 32/32 testable rules | 648 / 648, 32/32 |
| Read vectors, Bun / Node | 91 pass, 8/8 rules (in ECSON) | 91 / 91 pass, 8/8 |
| Line coverage per file (`bun test --coverage`) | `convert.ts` 100 %, `value.ts` 94.25 %, `convert/index.ts` 100 %, `@ecson/schema` `index.ts` 100 % | the same files, same numbers (`read/index.ts` 100 %). The total of the text report is not comparable with link-local: it also counts the linked ECSON `dist/` files |

- `bun run verify` passes with `link-local` to the ECSON worktree.
- `publish --dry-run` (a local copy of `scripts/release.ts` that treats `@ecson/*@^0.2.0` as published, npm 11.6.2): both tarballs packed and checked; `exports` of `@estype/core` with `.`, `./convert`, `./read` and `./package.json`, only `types` and `default` under `./dist/`, peer `@ecson/core` `^0.2.0`; `@estype/ajv` depends on `@estype/core` `^0.2.0`. Without the release.ts change, the check fails on `@estype/core@^0.1.1`, as intended.
- The four 0.2.0 tarballs (ECSON and ESType) installed with npm in an empty project: one copy of `@ecson/core`; `@estype/core/read`, `@estype/core/convert` and `@estype/ajv` work on Node, Bun and Deno; `tsc` 7 with `module: nodenext` and `skipLibCheck: false` accepts the subpath types.

## Gaps

- `bun.lock` still records 0.1.x and the former workspaces: it can only be refreshed when ECSON 0.2.0 is on npm. The release workflow already falls back to `bun install` when the lockfile does not match, and the release.ts change no longer depends on it. After publication: `bun install`, commit.

## Next steps

- Author: dispatch `release.yml` for ESType after ECSON 0.2.0 is on npm; run `~/repos/lingodata/.worktrees/npm-deprecate.sh` (2FA).
- UnQuery and CRUD import packages that no longer exist in 0.2.0; see the final report of the session.
