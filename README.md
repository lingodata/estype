# ESType: ECMAScript types for JSON Schema

Especificação e implementação de referência do vocabulário **ESType** para JSON Schema, parte da família **LingoData**. O vocabulário diz qual tipo de JavaScript (ECMAScript) um valor tem, para que um mesmo schema aceite o valor em JSON puro e em [ECSON](https://github.com/lingodata/ecson), e para que bibliotecas convertam o valor para o tipo nativo.

- `spec/`: a especificação (Markdown + YAML), licença Apache 2.0. Fonte da verdade.
- `packages/`: implementação de referência, licença Apache 2.0, TypeScript independente de runtime (Node 24 e Bun):
  - [`@estype/core`](packages/core/): validação de `estype`, compilação, meta-schema do vocabulário e documento de definições. Nível **Compiler**. Sem dependências.
  - [`@estype/convert`](packages/convert/): conversão para valores nativos a partir da forma ECSON e da forma em JSON puro, com o `@ecson/core`. Com o core, nível **Converter**.
  - [`@estype/ajv`](packages/ajv/): plugin do Ajv 8 (vocabulário, compilação antes do `ajv.compile`, documento de definições, validação com conversão).
- `conformance/`: vetores de conformidade no formato comum da família e relatório de cobertura (`conformance/coverage.md`).
- `docs/`: decisões (`decisions.md`), problemas da spec (`spec-issues.md`), plano e resumos de sessão.

Os pacotes estão publicados no npm (versão 0.1.0, ESM, Node >= 24): `npm install @estype/core`, `npm install @estype/convert @ecson/core` ou `npm install @estype/ajv ajv @ecson/core` (ou `bun add`).

Criado em 2026-11-13, por decisão do autor na revisão da extensão Schema da CRUD.

## Desenvolvimento

```sh
bun install
bun run verify             # build, typecheck, testes e conformidade
bun run typecheck
bun run build              # dist/ de cada pacote
bun run test:bun           # testes no Bun
npm run test:node          # testes no Node 24 (o npm usa o Node fixado pelo Volta)
bun run conformance        # vetores no Bun; --write grava conformance/coverage.md
npm run conformance:node   # vetores no Node 24
```

### Desenvolvimento entre repositórios

O `@ecson/core` (e, no executor de conformidade, `@ecson/bson`, `@ecson/references` e `@ecson/error`) vem do npm, em `^0.1.0`. Até os pacotes estarem no npm, e para testar mudanças entre repositórios, o `bun install` não resolve os pacotes dos outros repositórios LingoData. Use `bun run link-local` (`scripts/link-local.sh`): ele instala as dependências do registro, liga por links simbólicos os pacotes dos outros repositórios a partir de cópias vizinhas e os compila. O ESType precisa do ECSON, por padrão em `../ecson`; o caminho pode ser trocado com a variável `ECSON_DIR` (`ESTYPE_DIR` e `UNQUERY_DIR` valem para os demais repositórios). O `package.json` e o `bun.lock` não mudam, e um `bun install` posterior desfaz os links.

Para desenvolver no repositório, os pacotes têm a condição personalizada `@estype/source`, que aponta para `src/` e só funciona dentro deste monorepo (o `src/` não vai para o pacote npm).

### Versões e publicação

`bun scripts/release.ts set-version <versão>` muda a versão de todos os pacotes. A publicação é feita pelo workflow do GitHub Actions `.github/workflows/release.yml` (veja `docs/changelog/`).
