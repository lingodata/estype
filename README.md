# ESType: ECMAScript types for JSON Schema

Specification and reference implementation of the **ESType** vocabulary for JSON Schema, part of the **LingoData** family. The vocabulary says which JavaScript (ECMAScript) type a value has, so that a single schema accepts the value in plain JSON and in [ECSON](https://github.com/lingodata/ecson), and so that libraries convert the value to the native type.

- `spec/`: the specification (Markdown + YAML), Apache 2.0 license. Source of truth.
- `packages/`: reference implementation, Apache 2.0 license, runtime independent TypeScript (Node 24, Bun and Deno):
  - [`@estype/core`](packages/core/): `estype` validation, compilation, vocabulary meta-schema and definitions document (**Compiler** level); `@estype/core/convert`, conversion to native values from the ECSON form and the plain JSON form (**Converter** level); `@estype/core/read`, reading ECSON or plain JSON with a schema (`CONVERT_ECSON_WITH_SCHEMA`). `@ecson/core` is a peer dependency.
  - [`@estype/ajv`](packages/ajv/): Ajv 8 plugin (vocabulary, compilation before `ajv.compile`, definitions document, validation with conversion).
- `conformance/`: conformance vectors in the family's common format and coverage report (`conformance/coverage.md`); vectors of `@estype/core/read` in `conformance/read/`.
- `docs/`: decisions (`decisions.md`), spec issues (`spec-issues.md`), plan and session summaries.

The packages are published on npm (ESM, Node >= 24): `npm install @estype/core @ecson/core` or `npm install @estype/ajv ajv @ecson/core` (or `bun add`).

```ts
import { compile } from '@estype/core';                 // compilation (Compiler)
import { convert } from '@estype/core/convert';         // conversion to native values (Converter)
import { parse } from '@estype/core/read';              // ECSON or plain JSON read with a schema
import { estype } from '@estype/ajv';                   // Ajv 8 plugin
```

Up to 0.1.x, conversion was the package `@estype/convert`, and reading with a schema was `@ecson/schema` in the ECSON repository; since 0.2.0 they are subpaths of `@estype/core`, and the former packages are deprecated on npm. The dependency between the repositories goes one way: ESType depends on ECSON (`@ecson/core` `^0.2.0`), never the opposite.

Created on 2026-11-13, by the author's decision in the review of the CRUD Schema extension.

## Development

```sh
bun install
bun run verify             # build, typecheck, tests and conformance
bun run typecheck
bun run build              # dist/ of each package
bun run test:bun           # tests on Bun
npm run test:node          # tests on Node 24 (npm uses the Node pinned by Volta)
bun run test:deno          # tests on Deno 2
bun run conformance        # vectors on Bun; --write writes conformance/coverage.md
npm run conformance:node   # vectors on Node 24
bun run conformance:read   # vectors of @estype/core/read (conformance/read/); conformance:read:node on Node
```

### Development across repositories

`@ecson/core` (and, in the tests and conformance runners, `@ecson/bson`) comes from npm, at `^0.2.0`. Until the packages are on npm, and to test changes across repositories, `bun install` does not resolve the packages of the other LingoData repositories. Use `bun run link-local` (`scripts/link-local.sh`): it installs the registry dependencies, links the packages of the other repositories by symbolic links from neighboring copies and builds them. ESType needs ECSON, by default at `../ecson`; the path can be changed with the `ECSON_DIR` variable (`ESTYPE_DIR` and `UNQUERY_DIR` apply to the other repositories). `package.json` and `bun.lock` do not change, and a later `bun install` undoes the links.

To develop in the repository, the packages have the custom condition `@estype/source`, which points to `src/` and only works inside this monorepo (`src/` does not go into the npm package).

### Versions and publication

`bun scripts/release.ts set-version <version>` changes the version of all packages. Publication is done by the GitHub Actions workflow `.github/workflows/release.yml` (see `docs/changelog/`).
