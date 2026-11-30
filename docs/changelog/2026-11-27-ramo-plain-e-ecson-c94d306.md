# 2026-11-27: ramo plain com exclusão e ECSON c94d306

Sessão do agente construtor, a pedido do coordenador ("Backlog das specs Lingo Data"). Branch `ecson-c94d306-plain-allof` (a partir de `main` `315dd8f`), worktree `~/repos/lingodata/.worktrees/estype-plain-allof`, não integrado. Spec não alterada.

## O que foi feito

- **`COMPILE_PLAIN_BRANCH`:** o ramo plain passou a ser `{ allOf: [P, { not: E }] }` (P o schema declarado ou o padrão, E o ramo ECSON), como pede a nova redação da seção 2. O `oneOf` fica sempre disjunto: a forma ECSON de `rel` com o padrão e de schemas declarados sem `type` (`{ estype: "bigint", minimum: 0 }`) é aceita. `plainBranch` exportado; `isCompiledEstype` reconhece só a forma nova; a conversão percorre `oneOf[1].allOf[0]`. Vetores de `compile`, `definitions`, `subschema` e `validate` regenerados por script; 14 vetores novos em `validate.json`. spec-issues 13 e 14 com **Status** de resolvidos.
- **ECSON c94d306:** `@ecson/core` pela cópia congelada `ecson-core-c94d306`. `@ecson/bson`, `@ecson/references` e `@ecson/error` da mesma cópia como devDependencies do executor, com `overrides` na raiz para o `workspace:*` deles. Os 16 vetores com `typeSets` rodam (codec `createCodec({ types })` em `options.codec`). Quatro vetores estavam errados e só apareceram ao rodar: `$binary.subType` é string hexadecimal (`"00"`), e `$rel` em string precisa ser URI. Corrigidos, mais 12 casos novos (Link header, link object, URI com fragmento, `href` com `collection`, subtipo `80`, `oid` dentro de `set`, `timestamp` negativo, `error` com `cause` e com chave `$`). `host.ts` atualizado do ECSON c94d306; descrições de extensão em `scripts/conformance/sets.ts`.
- **`@estype/convert`, para o `@ecson/schema`:**
  - valor já nativo num campo com `estype` T passa só se o codec o codifica com a tag de T; senão `CONVERT_FAIL` (um `UnknownTag` de T dá `CONVERT_UNSUPPORTED`);
  - `@ecson/core` virou dependência peer (o consumidor fornece a cópia; sem isso o `instanceof EcsonError` falhava no `@ecson/schema`);
  - reexporta `EstypeError` e os tipos `Schema`, `SchemaObject`, `Path`, `EstypeErrorCode`.

## Números

- Conformidade: 556 casos, 556 passam, 0 pulados (Bun 1.2.19 e Node 24.19.0); 15/15 regras testáveis cobertas.
- Testes unitários: 87 (Bun e Node).

## Cópia congelada para o ECSON

`~/repos/lingodata/.worktrees/estype-convert-e06c106` (destacado em `e06c106`, construído; `pack/` com os tarballs de `@estype/core` e `@estype/convert`). O `@ecson/schema` consome os tarballs. Não alterar.

## Aprendizados

- O Bun instala dependências `file:` de pasta como links simbólicos por arquivo; o módulo resolve suas dependências a partir da pasta real. Para um pacote com dependências (o `@estype/convert`), isso traz a cópia do `@ecson/core` do repositório de origem. Tarball (`bun pm pack`) resolve.
- `overrides` do Bun vale para dependências transitivas `workspace:*`, mas `file:` relativo e absoluto viram chaves diferentes no lockfile (cópias duplicadas, inofensivas aqui porque o registro dos conjuntos oficiais do ECSON usa `Symbol.for`).

## Pendências

- spec-issues 10 (versão do ECSON referenciada) continua aberto.
- Integrar no `main` (rebase) quando o coordenador aprovar.
