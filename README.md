# ESType: ECMAScript types for JSON Schema

Especificação e implementação de referência do vocabulário **ESType** para JSON Schema, parte da família **LingoData**. O vocabulário diz qual tipo de JavaScript (ECMAScript) um valor tem, para que um mesmo schema aceite o valor em JSON puro e em [ECSON](https://github.com/lingodata/ecson), e para que bibliotecas convertam o valor para o tipo nativo.

- `spec/`: a especificação (Markdown + YAML), licença Apache 2.0. Fonte da verdade.
- `packages/`: implementação de referência, licença Apache 2.0, TypeScript independente de runtime (Node 24 e Bun):
  - [`@estype/core`](packages/core/): validação de `estype`, compilação, meta-schema do vocabulário e documento de definições. Nível **Compiler**. Sem dependências.
  - [`@estype/convert`](packages/convert/): conversão para valores nativos a partir da forma ECSON e da forma em JSON puro, com o `@ecson/core`. Com o core, nível **Converter**.
  - [`@estype/ajv`](packages/ajv/): plugin do Ajv 8 (vocabulário, compilação antes do `ajv.compile`, documento de definições, validação com conversão).
- `conformance/`: vetores de conformidade no formato comum da família e relatório de cobertura (`conformance/coverage.md`).
- `docs/`: decisões (`decisions.md`), problemas da spec (`spec-issues.md`), plano e resumos de sessão.

Criado em 2026-11-13, por decisão do autor na revisão da extensão Schema da CRUD.

## Desenvolvimento

```sh
bun install
bun run typecheck
bun run build              # dist/ de cada pacote
bun run test:bun           # testes no Bun
npm run test:node          # testes no Node 24 (o npm usa o Node fixado pelo Volta)
bun run conformance        # vetores no Bun; --write grava conformance/coverage.md
npm run conformance:node   # vetores no Node 24
```

O `@ecson/core` vem da cópia congelada do ECSON `c94d306` em `/Users/ggondim/repos/lingodata/.worktrees/ecson-core-c94d306/packages/core` (dependência `file:`), pelo `dist/` já construído. O executor de conformidade usa também `@ecson/bson`, `@ecson/references` e `@ecson/error` da mesma cópia, com `overrides` para o `workspace:*` deles (`docs/decisions.md`).
