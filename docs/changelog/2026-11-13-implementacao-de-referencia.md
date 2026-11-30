# 2026-11-13: implementação de referência do ESType

Sessão do agente construtor, a pedido do coordenador ("Backlog das specs Lingo Data"). Branch `feat/reference-impl`, worktree `~/repos/lingodata/.worktrees/estype-impl`, não integrado. Spec: `spec/` 0.1.0 (não alterada).

## O que foi feito

- Monorepo Bun com três pacotes MIT (`packages/`), TypeScript 7, Node 24.19.0 (Volta) e Bun 1.2.19:
  - `@estype/core` (Compiler): `checkEstype`, `checkSchema`, `compile`, `ecsonBranch`, `isCompiledEstype`, meta-schema do vocabulário e do dialeto, documento de definições, índice e resolução de `$ref`, `conformance`.
  - `@estype/convert` (Converter com o core): `convert`, `createConverter`, `convertValue`, com o `@ecson/core` da cópia congelada (`file:`).
  - `@estype/ajv`: plugin (`estype(ajv)`) e `validateAndConvert`.
- Conformidade: 10 arquivos de vetores, 530 casos (514 passam, 16 pulados por precisarem dos conjuntos BSON, References e Error), 15/15 regras testáveis cobertas, 2 não testáveis (`SPEC_SEMVER`, `CONFORMANCE_DECLARE`). Executor em `scripts/conformance.ts`, adaptado do ECSON, com a extensão `error.path`.
- Testes unitários: 82, em Bun e Node 24.
- Documentos: `docs/plans/2026-11-13-implementacao-de-referencia.md`, `docs/decisions.md`, `docs/spec-issues.md` (14 itens), READMEs dos pacotes com exemplos conferidos por execução.

## Decisões principais

- Três pacotes, para o core ficar sem dependências e a conversão poder ser reaproveitada pela leitura com schema do ECSON sem o Ajv.
- Plugin do Ajv intercepta `ajv._addSchema` (todo schema passa por ali) e compila antes; registra `date-time` e `date` como anotação para o modo estrito.
- Conversão por percurso próprio do schema, lendo o valor original e escrevendo numa cópia, em vez de palavra modificadora do Ajv (que converteria dentro de ramos de `oneOf`/`anyOf` avaliados depois). Forma plain mapeada para a forma serializada da tag e decodificada pelo ECSON, que valida.
- `$schema` e `$vocabulary` ficam fora do `oneOf`; `null` nunca é convertido.

## Aprendizados

- No Ajv 8, palavra macro soma ao schema e não substitui; não há gancho de transformação de schema; `getSchema("<id>#<ponteiro>")` compila subschemas com a base certa, inclusive para chaves URN (`urn:estype:anon:N`).
- O Ajv é CommonJS: com `moduleResolution: nodenext`, use os exports nomeados (`import { Ajv2020 } from 'ajv/dist/2020.js'`) e, para o tipo da classe base, `import type * as M from 'ajv/dist/core.js'; type AjvCore = M.default`.
- `bun run` pode escolher outro `node` do PATH (aqui 23.6.1); `npm run` respeita o Volta.
- Node 24 em modo de remoção de tipos não aceita parameter properties; `erasableSyntaxOnly` pega isso no typecheck.

## Gaps e pendências

- Problemas da spec com efeito prático (itens 13 e 14 de `spec-issues.md`): o ramo plain padrão de `rel` e declarados sem `type` aceitam objetos, e a forma ECSON casa com os dois ramos do `oneOf`, sendo rejeitada. A implementação segue a spec; os READMEs orientam a declarar `type`.
- Conversão de `binary`, `oid`, `numberDecimal`, `timestamp`, `rel`, `error` e tipos de aplicação só com codec que os conheça; `@ecson/bson` e `@ecson/references` da cópia congelada não instalam fora do monorepo do ECSON (`workspace:*`), e a cópia não tem o conjunto `$error`. Vetores desses tipos ficam pulados.
- Leitura com schema dentro do ECSON (`CONVERT_ECSON_WITH_SCHEMA` no próprio ECSON): fica para outro agente; caminho sugerido no README do `@estype/convert`.
- Aproximações do percurso de conversão: `$dynamicRef` estático, `unevaluated*` aproximado, condicionais sem validador por checagem aproximada.

## Próximos passos sugeridos

1. Decidir as propostas dos itens 13 e 14 (por exemplo, trocar `oneOf` por `anyOf` na compilação) e os itens 1 e 2 (palavras de fora, URIs dos meta-schemas).
2. Quando `@ecson/bson`, `@ecson/references` e o conjunto `$error` forem consumíveis fora do monorepo do ECSON, carregá-los no executor para rodar os vetores de extensão.
3. Integrar o branch e publicar os pacotes quando o escopo `@estype` existir no npm.
