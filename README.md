# ESType: ECMAScript types for JSON Schema

Specification and reference implementation of the **ESType** vocabulary for JSON Schema, part of the **LingoData** family. The vocabulary says which JavaScript (ECMAScript) type a value has, so that a single schema accepts the value in plain JSON and in [ECSON](https://github.com/lingodata/ecson), and so that libraries convert the value to the native type.

- `spec/`: the specification (Markdown + YAML), Apache 2.0 license. Source of truth.
- `packages/`: reference implementation, Apache 2.0 license, runtime independent TypeScript (Node 24 and Bun):
  - [`@estype/core`](packages/core/): `estype` validation, compilation, vocabulary meta-schema and definitions document. **Compiler** level. No dependencies.
  - [`@estype/convert`](packages/convert/): conversion to native values from the ECSON form and the plain JSON form, with `@ecson/core`. Together with the core, **Converter** level.
  - [`@estype/ajv`](packages/ajv/): Ajv 8 plugin (vocabulary, compilation before `ajv.compile`, definitions document, validation with conversion).
- `conformance/`: conformance vectors in the family's common format and coverage report (`conformance/coverage.md`).
- `docs/`: decisions (`decisions.md`), spec issues (`spec-issues.md`), plan and session summaries.

The packages are published on npm (version 0.1.0, ESM, Node >= 24): `npm install @estype/core`, `npm install @estype/convert @ecson/core` or `npm install @estype/ajv ajv @ecson/core` (or `bun add`).

Created on 2026-11-13, by the author's decision in the review of the CRUD Schema extension.

## Development

```sh
bun install
bun run verify             # build, typecheck, tests and conformance
bun run typecheck
bun run build              # dist/ of each package
bun run test:bun           # tests on Bun
npm run test:node          # tests on Node 24 (npm uses the Node pinned by Volta)
bun run conformance        # vectors on Bun; --write writes conformance/coverage.md
npm run conformance:node   # vectors on Node 24
```

### Development across repositories

`@ecson/core` (and, in the conformance runner, `@ecson/bson`, `@ecson/references` and `@ecson/error`) comes from npm, at `^0.1.0`. Until the packages are on npm, and to test changes across repositories, `bun install` does not resolve the packages of the other LingoData repositories. Use `bun run link-local` (`scripts/link-local.sh`): it installs the registry dependencies, links the packages of the other repositories by symbolic links from neighboring copies and builds them. ESType needs ECSON, by default at `../ecson`; the path can be changed with the `ECSON_DIR` variable (`ESTYPE_DIR` and `UNQUERY_DIR` apply to the other repositories). `package.json` and `bun.lock` do not change, and a later `bun install` undoes the links.

To develop in the repository, the packages have the custom condition `@estype/source`, which points to `src/` and only works inside this monorepo (`src/` does not go into the npm package).

### Versions and publication

`bun scripts/release.ts set-version <version>` changes the version of all packages. Publication is done by the GitHub Actions workflow `.github/workflows/release.yml` (see `docs/changelog/`).
