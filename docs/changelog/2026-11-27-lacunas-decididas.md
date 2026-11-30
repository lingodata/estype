# 2026-11-27: lacunas decididas pelo autor

Sessão do agente construtor, a pedido do coordenador ("Backlog das specs Lingo Data"), depois que o autor decidiu as lacunas de `docs/spec-issues.md` na spec (main `308c9f2`). Branch `spec-gaps-2026-11-27` (a partir de `main` `308c9f2`), worktree `~/repos/lingodata/.worktrees/estype-spec-gaps`, não integrado. Spec não alterada.

## Regras novas ou mudadas

- Seção 1: `ESTYPE_SUBSCHEMA` com texto novo (só a parte do `$ref` é verificável, como antes); `ESTYPE_VOCABULARY_URI` nomeia o meta-schema (`.../estype/meta/0.1`) e o dialeto (`.../estype/schema/0.1`), as URIs que a implementação já usava; `ESTYPE_KEYWORD` cita a gramática de tags da ECSON (`TAG_GRAMMAR`, ECSON main `1720161`), que a expressão da implementação já seguia.
- Seção 2: `COMPILE_OUTSIDE_KEYWORDS` com `$schema` e `$vocabulary` (já ficavam fora); `COMPILE_IDEMPOTENT` com a definição exata de subschema compilado (a da implementação); nota sobre `$ref` para dentro do declarado.
- Seção 4: `CONVERT_ACCEPTED_FORMS`, `CONVERT_NULL` (já era o comportamento), **`CONVERT_NESTED` (mudança)**, `CONVERT_FAIL` com JSON Pointer recomendado, `CONVERT_MALFORMED_ECSON` com o caminho de dentro da forma como detalhe opcional; nota de formas com perda.
- Seção 5: ECSON `0.2.x`.

## O que mudou

- **`@estype/convert`, `CONVERT_NESTED`:** antes, dentro da forma ECSON valiam só as regras do ECSON. Agora a forma ECSON e os valores já nativos são decodificados e o schema declarado é aplicado aos membros: `Set` como array dos membros, `Map` como array de pares `[chave, valor]`. `{ "$set": ["2024-01-15T00:00:00.000Z"] }` com `items: { estype: "date" }` dá um `Set` com um `Date`. O caminho de erro de um membro da forma ECSON inclui a tag (`/days/$set/1`). `apply` foi dividida em `apply` (parte do `estype`), `applyDeclared` (as outras palavras) e `applyMembers` (membros de `Set`/`Map`).
- **`@estype/core`:** `EstypeError.pointer` (JSON Pointer do `path`); `OUTSIDE_KEYWORDS` na ordem da spec; comentários citam as regras novas. `@estype/convert` reexporta `toPointer`.
- **Vetores:** 51 novos (41 em `convert.json`, 3 em `convert-extension-bson.json`, 5 em `compile.json`, 1 em `keyword.json`, 1 em `vocabulary.json`); vetores antigos de `null` e de formas serializadas passam a citar `CONVERT_NULL` e `CONVERT_ACCEPTED_FORMS`; o vetor que esperava a string dentro do `$set` virou `CONVERT_NESTED` e espera o `Date`. O `vocabulary` confere também o `$id` do meta-schema e do dialeto.
- **Docs:** READMEs do `@estype/core`, `@estype/convert` e `conformance/`, `docs/decisions.md` (subschemas aninhados depois da conversão; caminho como JSON Pointer), `docs/spec-issues.md` (itens 1 a 12 e 15 com **Status** resolvido).
- **Testes unitários:** 94 (3 novos; 2 antigos mudaram com `CONVERT_NESTED`), Bun 1.2.19 e Node 24.19.0.

## Números

- Vetores: 619/619 em Bun e Node 24; 20/20 regras testáveis cobertas (2 não testáveis). Antes: 568, 17/20 com a spec nova.

## Impacto no `@ecson/schema` (não alterado)

O `@ecson/schema` usa a cópia congelada `estype-convert-a89cb93`, que não tem `CONVERT_NESTED`. Ao trocar para esta versão:

- o teste `nested schemas: plain set of dates mixing forms; inside an ECSON form the schema does not apply` (`packages/schema/test/schema.test.ts`) passa a receber um `Date` em vez da string e precisa mudar, assim como o comentário de `createReader` que cita o item 6;
- na entrada ECSON o documento é decodificado antes, então um membro de `set` que não converte tem caminho `["tags", 0]` (índice do `Set` nativo); na entrada JSON, `["tags", "$set", 0]`.

## Pendências

- Itens 13 e 14 já estavam resolvidos; item 15 (b) (outras falhas do ECSON ao ler a forma) segue a interpretação, a spec não diz nada.
- `CONVERT_NESTED` cobre `set` e `map`; um `error` com `cause` declarada não é percorrido (a spec cita só `set` e `map`).
- Nova cópia congelada para o `@ecson/schema`, se o coordenador quiser.
