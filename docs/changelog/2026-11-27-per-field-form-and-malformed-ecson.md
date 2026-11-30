# 2026-11-27: forma por campo e forma ECSON malformada

Sessão curta do agente construtor, a pedido do coordenador ("Backlog das specs Lingo Data"), depois de duas regras novas na seção 4 da spec (main `24d08e5`), decididas pelo autor. Branch `convert-form-malformed` (a partir de `main` `24d08e5`), worktree `~/repos/lingodata/.worktrees/estype-convert-form-malformed`, não integrado. Spec não alterada.

## Regras

- `CONVERT_FORM_PER_FIELD`: a forma de cada valor (ECSON ou JSON puro) é decidida por campo; um documento pode misturar as duas. Já era o comportamento (a conversão decide pela forma de cada valor); agora é citada no código e tem vetores.
- `CONVERT_MALFORMED_ECSON`: um valor na forma ECSON malformado é o erro `TYPEDEF_VALIDATE` do ECSON, com o caminho do valor.

## O que mudou

- **`@estype/convert`:** a forma ECSON malformada sai como `EcsonError` (código do ECSON, `rule` do ECSON como `TYPE_DATE_READ`, `path` do valor; o erro original com o caminho de dentro da forma em `cause`). Antes era `CONVERT_FAIL`. A forma em JSON puro rejeitada continua `CONVERT_FAIL`. O pacote reexporta `EcsonError` (da cópia do consumidor, peer).
- **`@estype/ajv`:** relata a forma ECSON malformada como não válida, erro `keyword: "estype"` com `params.rule: "TYPEDEF_VALIDATE"` e `params.ecsonRule`.
- **Vetores:** 12 novos em `convert.json` (5 de `CONVERT_FORM_PER_FIELD`, 6 de `CONVERT_MALFORMED_ECSON`, 1 de contraste com `CONVERT_FAIL`); 3 antigos (2 em `convert.json`, 1 em `convert-extension-bson.json`) passam a citar a regra nova. O executor aceita `EcsonError` quando o vetor espera `TYPEDEF_VALIDATE`; `conformance/README.md` documenta o código.
- **Docs:** `docs/spec-issues.md` item 15 (caminho e classe do erro; outras falhas do ECSON), `docs/decisions.md`, READMEs do `@estype/convert` e do `@estype/ajv`.

## Números

- Testes unitários: 91 (4 novos), Bun 1.2.19 e Node 24.19.0.
- Vetores: 568/568 em Bun e Node; 17/17 regras testáveis cobertas (2 não testáveis). Antes: 556, 15/17.

## Cópia congelada para o ECSON

O `@ecson/schema` precisa desta versão do `@estype/convert`. Cópia congelada em `~/repos/lingodata/.worktrees/estype-convert-a89cb93` (worktree destacada no commit `a89cb93` deste branch, com `bun install`, `bun run build` e `bun pm pack` de `@estype/core` e `@estype/convert` em `pack/`), como a `estype-convert-e06c106`. O commit deste resumo vem depois e só muda docs.

## Pendências

- Item 15 do `spec-issues.md`: a spec dizer se o caminho de dentro da forma pode aparecer e se outras falhas do ECSON seguem a mesma regra.
- Integrar no `main` antes do branch `schema-malformed-ecson` do ECSON.
