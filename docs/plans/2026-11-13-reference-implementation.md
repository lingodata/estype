# ESType: plano da implementação de referência

Escrito em 2026-11-13 pelo agente construtor. Fonte da verdade: `spec/` (0.1.0). Restrições comuns: `~/repos/lingodata/ecson/docs/superpowers/specs/2026-11-12-implementation-design.md`. Formato dos vetores: `~/repos/lingodata/ecson/conformance/README.md` (formato 1).

## Objetivo

Três pacotes TypeScript independentes de runtime (Node 24 e Bun), licença MIT, num monorepo Bun em `packages/`:

1. `@estype/core`: sem dependências. Validação dos valores de `estype`, compilação (seção 2), meta-schema do vocabulário e documento de definições (seção 3). Nível **Compiler**.
2. `@estype/convert`: conversão (seção 4) de um valor JSON já lido, guiada por um schema, para valores nativos, aceitando a forma ECSON e a forma em JSON puro. Usa o `@ecson/core` da cópia congelada (`file:`). Com o core, declara **Converter**.
3. `@estype/ajv`: plugin do Ajv 8 que registra o vocabulário, compila o schema antes do `ajv.compile`, carrega o documento de definições e oferece validação com conversão.

Mais: vetores de conformidade em `conformance/vectors/`, executor `scripts/conformance.ts` com relatório de cobertura, `docs/decisions.md`, `docs/spec-issues.md`.

## Arquitetura

### `@estype/core`

- `constants.ts`: `SPEC_VERSION`, `VOCABULARY_URI` (`https://lingodata.dev/estype/vocab/0.1`), `META_SCHEMA_URI` (`https://lingodata.dev/estype/meta/0.1`, escolha nossa), `DIALECT_URI` (`https://lingodata.dev/estype/schema/0.1`, escolha nossa), `DEFINITIONS_ID` (`https://lingodata.dev/estype/0.1/defs`), `DEFAULT_PLAIN_SCHEMAS` (tabela 2.1), `ES_TYPES` (chaves da tabela), `EXCLUDED_TYPES`, `OUTSIDE_KEYWORDS`.
- `errors.ts`: `EstypeError { code, category, path, rule?, cause? }`. Códigos da spec: `ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`, `COMPILE_NO_DEFAULT`, `CONVERT_FAIL`. Códigos de implementação: `SCHEMA_INVALID`, `REF_UNRESOLVED`, `CONVERT_UNSUPPORTED`.
- `keyword.ts`: `checkEstype(value)` e `isEstype(value)`. Válido: um nome da tabela 2.1, ou um nome com namespace (segmentos não vazios separados por `.`), sem `$` inicial; `undefined`, `minKey`, `maxKey`, `class` dão `ESTYPE_EXCLUDED`.
- `schema-walk.ts`: lista das palavras com subschemas do 2020-12 (únicas, em array, em mapa), mais `definitions`, `dependencies`, `additionalItems` e `items` em array do draft 7. Só essas posições são percorridas; `const`, `enum`, `default`, `examples` e palavras desconhecidas nunca.
- `resolve.ts`: índice de recursos de um documento (`$id`, `$anchor`, `$dynamicAnchor`, ponteiros JSON) e resolução de `$ref`, usado pela checagem `ESTYPE_SUBSCHEMA` e pela conversão.
- `compile.ts`: `compile(schema)` puro (nunca altera a entrada). Compila filhos primeiro; em cada subschema com `estype` T: se já tem o `oneOf` produzido (2 ramos, o primeiro igual ao ramo ECSON de T, e só palavras de fora além do `oneOf`), deixa como está (`COMPILE_IDEMPOTENT`); senão separa as palavras de fora, monta o ramo plain (declarado, ou padrão da tabela, ou `COMPILE_NO_DEFAULT`) e devolve `{ ...fora, oneOf: [ramoEcson(T), plain] }`. `ecsonBranch(T)`, `isCompiledEstype(S)`.
- `check.ts`: `checkSchema(schema)`: valida todos os `estype` e `ESTYPE_SUBSCHEMA` (`estype` junto de `$ref` cujo alvo, resolvível no documento ou no documento de definições, também tem `estype`).
- `meta.ts`: meta-schema do vocabulário (só a propriedade `estype`) e meta-schema do dialeto (2020-12 + ESType, com `$vocabulary`).
- `definitions.ts`: documento de definições gerado por `compile({ estype: T })` para cada T da tabela; `definitionRef(T)`, `definitionType(uri)`.
- `conformance.ts`: `conformance = { spec: 'estype', specVersion, level: 'Compiler', types }`.

### `@estype/convert`

- `convertValue(type, value, options)`: um valor na forma ECSON (`{ "$T": ... }`, decodificado pelo codec) ou na forma em JSON puro (convertida para a forma serializada da tag, com as chaves `$` escapadas por `codec.encode`, e decodificada pelo codec, que valida pela `TYPEDEF_VALIDATE` do ECSON). `null` e valores que já não são JSON (nativos) passam sem mudança. Falha: `CONVERT_FAIL` com o caminho.
- `convert(schema, value, options)`: percorre schema e valor juntos, de baixo para cima, sem alterar a entrada (cópia sob demanda). Aplicadores por posição: `properties`, `patternProperties`, `additionalProperties`, `prefixItems`, `items`, `allOf`, `$ref`, `$dynamicRef` (resolução estática), `dependentSchemas`, `unevaluated*` (aproximado). Condicionais (`anyOf`, `oneOf`, `if`/`then`/`else`, `contains`): decididos pelo gancho `options.validate(schema, value, location)` quando presente; senão por aproximação (checagem rápida de `type`, `const`, `enum`, `required`, `properties` e forma ECSON, e conversão sem erro). O `oneOf` produzido pela compilação é decidido pela forma do valor, sem gancho.
- Opções: `codec` (padrão: `@ecson/core`), `schemas` (documentos extras por `$id`), `validate`.
- `conformance` com nível `Converter` e os tipos que o codec padrão converte.

### `@estype/ajv`

- `estype(ajv, options)` (também `default`): `addKeyword('estype')` com checagem do valor, `addMetaSchema` do vocabulário e do dialeto, `addSchema(definitions)`, formatos `date-time` e `date` como anotação quando o Ajv não os tem, e interceptação de `ajv._addSchema` para compilar todo schema que não é meta-schema (cache original → compilado em `WeakMap`).
- `validateAndConvert(ajv, schema | id, data, options)`: valida com o Ajv e, se válido, converte com `@estype/convert`, usando `ajv.getSchema(base + '#' + ponteiro)` como gancho dos condicionais; falha de conversão vira erro no formato do Ajv (`keyword: 'estype'`, `params.rule: 'CONVERT_FAIL'`).

## Vetores (spec `estype`, formato 1)

| `op` | `input` | `expect` |
|---|---|---|
| `checkEstype` | valor de `estype` (qualquer JSON) | `true`, ou `error` |
| `compile` | schema | schema compilado (objetos comparados sem ordem de membros) |
| `definition` | ES type | a entrada em `$defs` do documento de definições |
| `vocabulary` | `null` | `{ "vocabulary": <URI>, "definitions": <$id> }` |
| `validate` | `{ "schema", "instance" }` | booleano: instância contra `compile(schema)` num validador 2020-12 comum, com o documento de definições disponível |
| `metaSchema` | schema | booleano: válido contra o meta-schema do dialeto ESType |
| `convert` | `{ "schema", "value" }` | descrição de valor do host (linguagem comum), ou `error` com `path` |

Extensão ao formato comum, documentada em `conformance/README.md`: `error.path` (opcional, array de chaves e índices), comparado quando presente.

## Tarefas (TDD, commit por tarefa)

1. Esqueleto do monorepo, `docs/decisions.md`, `docs/spec-issues.md`.
2. Core: constantes, erros, `checkEstype` (testes primeiro).
3. Core: percurso de subschemas, resolução, `compile` e `checkSchema` (testes primeiro, inclusive idempotência e exemplo da spec).
4. Core: meta-schemas, documento de definições, `conformance`, README.
5. Convert: `convertValue` por tipo e `convert` com aplicadores (testes primeiro), README com a API para a leitura com schema no ECSON.
6. Ajv: plugin, `validateAndConvert`, testes com Ajv2020, README com exemplos.
7. Conformidade: vetores por regra, executor, `conformance/README.md`, `conformance/coverage.md`.
8. Build, typecheck, testes em Bun e Node, conformidade em Bun e Node; resumo da sessão em `docs/changelog/` e `CHANGELOG.md`.
