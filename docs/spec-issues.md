# Problemas encontrados na spec (ESType 0.1.0)

Registro do construtor da implementação de referência (2026-11-13). A spec não foi alterada; cada item traz a interpretação seguida no código (marcada com o código da regra) e uma proposta. Itens resolvidos pelo autor na spec têm a linha **Status**.

## 1. `$schema` e `$vocabulary` fora da lista de palavras que ficam fora

- Arquivo: `spec/sections/02-compilation.md`, `COMPILE_OUTSIDE_KEYWORDS`.
- Problema: a lista não inclui `$schema` nem `$vocabulary`. Seguida ao pé da letra, `{ "$schema": "...", "estype": "date" }` move `$schema` para o ramo plain, que não é raiz de recurso; o JSON Schema 2020-12 (Core, seção 8.1.1) diz que `$schema` MUST NOT aparecer fora de raízes de recurso. Com `$id` fora e `$schema` dentro, o recurso perde o dialeto.
- Interpretação: `$schema` e `$vocabulary` ficam fora, como `$id` (`OUTSIDE_KEYWORDS` em `packages/core/src/constants.ts`).
- Proposta: acrescentar `$schema` e `$vocabulary` à lista.
- **Status:** resolvido pela spec em 2026-11-27 (`COMPILE_OUTSIDE_KEYWORDS` inclui `$schema` e `$vocabulary`). A interpretação virou regra; vetores `outside keyword: $schema` e `$vocabulary` em `compile.json`.

## 2. URI do meta-schema não definida

- Arquivo: `spec/sections/01-vocabulary.md`, `ESTYPE_VOCABULARY_URI`.
- Problema: a spec define a URI do vocabulário e do documento de definições, mas não a do meta-schema que descreve `estype`, nem a de um dialeto (2020-12 + ESType) que schemas possam declarar em `$schema`.
- Interpretação: meta-schema do vocabulário em `https://lingodata.dev/estype/meta/0.1` e dialeto em `https://lingodata.dev/estype/schema/0.1`, seguindo o padrão do 2020-12 (`.../vocab/...`, `.../meta/...`). Ambos provisórios.
- Proposta: a spec nomear as duas URIs (e publicá-las junto com a do vocabulário).
- **Status:** resolvido pela spec em 2026-11-27 (`ESTYPE_VOCABULARY_URI` nomeia o meta-schema `https://lingodata.dev/estype/meta/0.1` e o dialeto `https://lingodata.dev/estype/schema/0.1`, as URIs que a implementação já usava). O vetor `vocabulary` confere as duas. Em 2026-11-30 as duas URIs ganharam regras próprias (`ESTYPE_META_SCHEMA_URI`, `ESTYPE_DIALECT_URI`) e o documento de definições passou a `https://lingodata.dev/estype/defs/0.1`.

## 3. "Subschema que descreve um valor" não é verificável

- Arquivo: `spec/sections/01-vocabulary.md`, `ESTYPE_SUBSCHEMA`.
- Problema: a primeira parte ("MUST appear in a subschema that describes one value") não diz o que seria um subschema que não descreve um valor. Todo subschema descreve a instância em que é aplicado.
- Interpretação: só a segunda parte é verificada (`estype` junto de `$ref` cujo alvo, resolvível no próprio documento ou no documento de definições, também tem `estype`). `estype` em posições que não são subschemas (dentro de `const`, `enum`, `default`, `examples`, ou como nome de propriedade) não é palavra-chave e é ignorado.
- Proposta: reescrever a primeira parte (por exemplo, "`estype` is a keyword of a schema object") ou removê-la.
- **Status:** resolvido pela spec em 2026-11-27 (`ESTYPE_SUBSCHEMA`: "`estype` is a keyword of a schema object"; só a parte do `$ref` é verificável, como antes).

## 4. Conversão de `null` em campos anuláveis

- Arquivo: `spec/sections/04-conversion.md`, `CONVERT_PLAIN_SHOULD`, `CONVERT_FAIL`; ECSON seção 5.3.
- Problema: na forma em JSON puro do ECSON, `null` é a forma de uma data inválida e de `NaN`/`Infinity`. Um schema `{ "estype": "date", "type": ["string", "null"] }` declara um campo anulável; converter `null` em data inválida seria surpreendente, e falhar com `CONVERT_FAIL` rejeitaria um valor que o schema aceita.
- Interpretação: `null` nunca é convertido; fica `null` (`convertValue` em `packages/convert/src/value.ts`).
- Proposta: a seção 4 dizer que `null` é mantido quando o schema o aceita.
- **Status:** resolvido pela spec em 2026-11-27 (`CONVERT_NULL`). Vetores em `convert.json`, inclusive `number` (cuja forma em JSON puro de `NaN` é `null`) e membros de `set`.

## 5. Formas aceitas na conversão quando o schema declarado difere do padrão

- Arquivo: `spec/sections/04-conversion.md`, `CONVERT_PLAIN_SHOULD`; `spec/sections/02-compilation.md`, `COMPILE_PLAIN_BRANCH`.
- Problema: o autor pode declarar outra forma plain (por exemplo `bigint` como string de dígitos, recomendado pelo I-JSON, ou `date` como inteiro epoch). A seção 4 fala em converter "from its plain JSON form", que no ECSON é uma só por tipo.
- Interpretação: a conversão aceita a forma em JSON puro do ECSON e também a forma serializada da tag (o valor interno do typed value): `bigint` aceita número inteiro ou string; `date` aceita string RFC 3339, ano expandido ou inteiro epoch; `number` aceita número ou `"NaN"`, `"Infinity"`, `"-Infinity"`, `"-0"`; `regexp` aceita `"/source/flags"` ou `{ source, flags }`; `bytes` aceita Base64 (vira `Uint8Array`) ou `{ type, data }`.
- Proposta: a seção 4 dizer quais formas um conversor aceita (no mínimo a forma em JSON puro do ECSON e a forma serializada da tag).
- **Status:** resolvido pela spec em 2026-11-27 (`CONVERT_ACCEPTED_FORMS`: forma em JSON puro e forma serializada de dentro da tag). Vetores em `convert.json` e `convert-extension-bson.json` (`binary` como `{ base64, subType }`).

## 6. Subschemas aninhados dentro da forma ECSON

- Arquivo: `spec/sections/02-compilation.md` e `04-conversion.md`.
- Problema: em `{ "estype": "set", "items": { "estype": "date" } }`, o ramo ECSON só verifica a forma; `items` fica no ramo plain. Com a entrada `{ "$set": ["2024-01-15T00:00:00.000Z"] }`, a spec não diz se a conversão aplica `items` aos membros do `Set`.
- Interpretação: dentro da forma ECSON valem só as regras do ECSON (o `Set` fica com a string); subschemas aninhados se aplicam só à forma plain.
- Proposta: deixar explícito na seção 4.
- **Status:** resolvido pela spec em 2026-11-27, no sentido contrário ao da interpretação (`CONVERT_NESTED`: os subschemas aninhados se aplicam aos membros depois da conversão, também na forma ECSON). A conversão mudou (`docs/decisions.md`, "Subschemas aninhados depois da conversão"): `{ "$set": ["2024-01-15T00:00:00.000Z"] }` com `items: { estype: "date" }` dá um `Set` com um `Date`.

## 7. Gramática das tags de aplicação

- Arquivo: `spec/sections/01-vocabulary.md`, `ESTYPE_KEYWORD`; ECSON seção 6.
- Problema: o ECSON exige `.` em tags de aplicação, mas não define os caracteres permitidos nem segmentos vazios (`acme.`, `.money`, `a..b`).
- Interpretação: segmentos não vazios separados por `.`, sem `$` inicial (`/^[^$.][^.]*(?:\.[^.]+)+$/`).
- Proposta: o ECSON definir a gramática de tags; o ESType referenciá-la.
- **Status:** resolvido pela spec em 2026-11-27 (`ESTYPE_KEYWORD` cita a gramática de tags da ECSON, `TAG_GRAMMAR`, ECSON main `1720161`: dois ou mais segmentos não vazios separados por `.`, o primeiro sem `$` inicial). A expressão da implementação já seguia essa gramática; vetor novo `acme.$money` (válido).

## 8. Detecção do `oneOf` produzido (`COMPILE_IDEMPOTENT`)

- Arquivo: `spec/sections/02-compilation.md`, `COMPILE_IDEMPOTENT`.
- Problema: um autor pode escrever `estype` com um `oneOf` próprio cujo primeiro ramo é igual ao ramo ECSON; não há como distinguir do `oneOf` produzido.
- Interpretação: um subschema com `estype`, `oneOf` de dois ramos (o primeiro igual ao ramo ECSON de T, o segundo um `allOf` de um schema e de `{ "not": <ramo ECSON de T> }`), e nenhuma outra palavra além das que ficam fora, é tratado como compilado. Um `oneOf` declarado que não tem essa forma vai para o ramo plain.
- Proposta: aceitar essa definição na spec.
- **Status:** resolvido pela spec em 2026-11-27 (`COMPILE_IDEMPOTENT` adota a definição da interpretação). Vetores de `oneOf` declarado que não tem essa forma em `compile.json`. Em 2026-11-30 a definição virou regra própria (`COMPILE_DETECT`), com vetores próprios (ordem dos ramos, ramo ECSON de outro tipo, palavra ao lado do `allOf`, três ramos, exclusão diferente).

## 9. Ponteiros JSON para dentro do schema declarado

- Arquivo: `spec/sections/02-compilation.md`, `COMPILE_REWRITE`.
- Problema: a compilação move o schema declarado para `oneOf/1`. Um `$ref` como `#/properties/a/items`, que aponta para dentro de um subschema com `estype`, deixa de resolver depois de compilado (o alvo passa a ser `#/properties/a/oneOf/1/allOf/0/items`). `$defs` fica fora, por isso `#/$defs/...` continua valendo.
- Interpretação: nenhuma reescrita de ponteiros; limitação documentada.
- Proposta: recomendar `$defs` e `$anchor` para alvos de `$ref`, ou exigir que a compilação reescreva esses ponteiros.
- **Status:** resolvido pela spec em 2026-11-27 (nota "References into declared schemas" na seção 2: recomenda `$defs` e `$anchor`). Sem reescrita de ponteiros; nota no README do `@estype/core`.

## 10. Versão do ECSON referenciada e tipos fora da cópia congelada

- Arquivo: `spec/sections/02-compilation.md` (tabela 2.1), `05-conformance-and-references.md`.
- Problema: a tabela inclui `error` (conjunto Error, ECSON seção 4.3) e `ESTYPE_EXCLUDED` cita `class` (ECSON seção 5.4), que entraram no ECSON 0.2.0 depois do commit `32d7af2` usado como cópia congelada do `@ecson/core`. A spec do ESType não diz a qual versão do ECSON se refere.
- Interpretação: compilação de todos os tipos; conversão de `error`, BSON (`binary`, `oid`, `numberDecimal`, `timestamp`), References (`rel`) e tipos de aplicação só com um codec que os conheça (`CONVERT_UNSUPPORTED` caso contrário). A declaração de conformidade lista os tipos convertidos pelo codec padrão.
- Proposta: a seção 5.2 citar a versão do ECSON (ou "ECSON 0.2.x").
- Nota (2026-11-27): a cópia congelada passou a ser `c94d306`, que já tem `$error` e `$class`. O executor de conformidade carrega os conjuntos BSON, References e Error, e os vetores de `convert-extension-*.json` rodam. A pergunta da versão referenciada continua aberta.
- **Status:** resolvido pela spec em 2026-11-27 (seção 5.2 cita ECSON `0.2.x`). A cópia congelada `c94d306` é da linha 0.2.

## 11. Formas plain que perdem informação

- Arquivo: `spec/sections/04-conversion.md`; ECSON seção 5.3.
- Problema: algumas formas em JSON puro não recuperam o valor: `symbol` registrado e único têm a mesma forma (a string), `bytes` perde o tipo do array (`Float32Array` vira Base64), `binary` perde o subtipo.
- Interpretação: `symbol` vira símbolo único com a descrição; `bytes` vira `Uint8Array`; `binary` usa o subtipo `00`. Quem precisa do valor exato usa a forma ECSON.
- Proposta: nota informativa na seção 4.
- **Status:** resolvido pela spec em 2026-11-27 (nota "Forms with loss" na seção 4, igual à interpretação).

## 12. Forma de relatar `CONVERT_FAIL`

- Arquivo: `spec/sections/04-conversion.md`, `CONVERT_FAIL`.
- Problema: "reported as not valid against the schema, with the path of the value" não diz o formato do caminho.
- Interpretação: caminho como lista de chaves e índices (`EstypeError.path`); no plugin do Ajv, JSON Pointer em `instancePath` de um erro com `keyword: "estype"` e `params.rule: "CONVERT_FAIL"`. Nos vetores, `error.path` é um array.
- Proposta: aceitar qualquer forma que identifique o valor (JSON Pointer recomendado).
- **Status:** resolvido pela spec em 2026-11-27 (`CONVERT_FAIL`: o caminho SHOULD ser JSON Pointer). `EstypeError.pointer` e `toPointer` dão o JSON Pointer; `path` continua array, e o plugin do Ajv usa JSON Pointer em `instancePath`. Em 2026-11-30 a recomendação virou `CONVERT_PATH_POINTER` e passou a valer também para `CONVERT_MALFORMED_ECSON`; a parte do `EcsonError` é a lacuna do item 16.

## 13. O ramo plain padrão de `rel` aceita a forma ECSON (alta gravidade)

- Arquivo: `spec/sections/02-compilation.md`, tabela 2.1 e nota "Rationale"; `COMPILE_PLAIN_BRANCH`.
- Problema: o padrão de `rel` é `{ "type": ["string", "object", "array"] }`, que aceita qualquer objeto, inclusive `{ "$rel": "https://example.com/a" }`. A forma ECSON casa com os dois ramos e o `oneOf` a rejeita: `compile({ "estype": "rel" })` não aceita a forma ECSON de `rel`. Contradiz a nota "the two branches never overlap". Confirmado com Ajv 8.20 (vetores em `conformance/vectors/validate.json` testam só a forma plain com o padrão).
- Interpretação: a tabela é seguida ao pé da letra (o vetor `definition` de `rel` espera o padrão da spec); a conversão decide pela forma do valor e não é afetada.
- Proposta: um padrão que exclua objetos com uma única chave `$`, por exemplo `{ "anyOf": [{ "type": ["string", "array"] }, { "type": "object", "anyOf": [{ "required": ["href"] }, { "required": ["collection"] }] }] }` (as formas de objeto do `$rel` sempre têm `href` ou `collection`).
- **Status:** resolvido pela spec em 2026-11-27 (`COMPILE_PLAIN_BRANCH`: o ramo plain é `allOf` do declarado ou do padrão e de `{ "not": <ramo ECSON> }`; a nota "Rationale" cita o padrão de `rel`). A compilação gera o `allOf`; vetores de `validate.json` aceitam a forma ECSON de `rel` com o padrão.

## 14. Schema declarado sem `type` aceita a forma ECSON

- Arquivo: `spec/sections/02-compilation.md`, `COMPILE_PLAIN_BRANCH`, `COMPILE_REWRITE` e nota "Rationale".
- Problema: palavras de validação de JSON Schema só se aplicam ao tipo delas. `{ "estype": "bigint", "minimum": 0 }` dá o ramo plain `{ "minimum": 0 }`, que aceita objetos; `{ "estype": "set", "items": { "estype": "date" } }` dá `{ "items": ... }`, que também aceita objetos. Nos dois casos a forma ECSON casa com os dois ramos e o `oneOf` a rejeita. Só o ramo padrão e declarados com `type` (ou com `required` de chaves sem `$`) evitam a sobreposição. A nota "Rationale" só garante a separação para os padrões da tabela 2.1.
- Interpretação: a compilação segue a spec (o declarado vira o ramo plain sem mudança). Os exemplos dos READMEs declaram `type`. A conversão não é afetada.
- Proposta (uma delas): (a) quando o declarado não tem `type`, copiar o `type` do padrão de T para o ramo plain; (b) trocar `oneOf` por `anyOf`, já que a escolha do ramo na conversão é feita pela forma do valor; (c) exigir `type` no declarado (falha de compilação sem ele). A opção (b) também resolve o item 13.
- **Status:** resolvido pela spec em 2026-11-27, pela mesma mudança do item 13 (a exclusão vale para qualquer declarado, com ou sem `type`). Vetores de `validate.json` cobrem `{ "estype": "bigint", "minimum": 0 }` e `{ "estype": "set", "items": ... }` com a forma ECSON. Um declarado sem `type` continua aceitando outros objetos na forma plain, como manda o JSON Schema.

## 15. Caminho e classe do erro de forma ECSON malformada (`CONVERT_MALFORMED_ECSON`)

- Arquivo: `spec/sections/04-conversion.md`, `CONVERT_MALFORMED_ECSON`, `CONVERT_FORM_PER_FIELD`; ECSON `TYPEDEF_VALIDATE`.
- Problema: (a) "with the path of the value" e o exemplo (`TYPEDEF_VALIDATE` em `/createdAt`) apontam para o valor; o decodificador do ECSON relata o `TYPEDEF_VALIDATE` no nó da forma serializada que falhou (`["createdAt", "$date"]`, ou `["v", "$set", 0, "$date"]` para um valor tipado malformado dentro de um `$set`). A spec não diz se o caminho de dentro da forma pode ou deve aparecer. (b) Outras falhas do ECSON ao decodificar a forma (`ESCAPE_DESERIALIZE` numa colisão de chaves dentro de um `$set`, `DEPTH_LIMIT`, `UNKNOWN_ERROR_MODE`) não são `TYPEDEF_VALIDATE`.
- Interpretação: (a) o caminho é o do valor, exatamente (`["createdAt"]`), como no exemplo; o erro original do ECSON, com o caminho de dentro da forma, fica em `cause`. Nos vetores, `error.path` é o do valor. O erro é um `EcsonError` com `code` `TYPEDEF_VALIDATE` e `rule` do ECSON (`TYPE_DATE_READ`); no plugin do Ajv, erro `keyword: "estype"` com `params.rule: "TYPEDEF_VALIDATE"` e `params.ecsonRule`. A forma em JSON puro que o ECSON rejeita continua `CONVERT_FAIL`. (b) Qualquer `EcsonError` ao decodificar a forma ECSON sai como `EcsonError` com o código original e o caminho do valor (`packages/convert/src/value.ts`, `decode`).
- Proposta: dizer que o caminho é o do valor e que uma implementação pode anexar o caminho de dentro da forma como informação adicional; dizer se outras falhas do ECSON seguem a mesma regra.
- **Status:** resolvido pela spec em 2026-11-27 (`CONVERT_MALFORMED_ECSON`: caminho do valor; o caminho de dentro da forma MAY ser anexado como informação extra, o que a implementação faz em `cause`). A parte (b) segue a interpretação.

## 16. JSON Pointer no erro de forma ECSON malformada (`CONVERT_PATH_POINTER`, lacuna SHOULD)

- Arquivo: `spec/sections/04-conversion.md`, `CONVERT_PATH_POINTER` (revisão de 2026-11-30).
- Problema: a regra recomenda JSON Pointer para o caminho de `CONVERT_FAIL` e de `CONVERT_MALFORMED_ECSON`. O `CONVERT_FAIL` é um `EstypeError`, que tem `pointer`. O `CONVERT_MALFORMED_ECSON` é o `EcsonError` do `@ecson/core` (decisão de 2026-11-27, `docs/decisions.md`), que só tem `path` em array; o ESType não deve acrescentar propriedades a uma classe de outro pacote.
- Situação: o `@estype/ajv` atende (o `instancePath` é JSON Pointer para os dois códigos, com teste). O `@estype/convert` atende só no `CONVERT_FAIL`; no `TYPEDEF_VALIDATE`, quem precisa do JSON Pointer usa `toPointer(error.path)`. Os vetores dão `error.pointer` só nos casos de `CONVERT_FAIL`.
- Proposta: o `@ecson/core` dar ao `EcsonError` um `pointer` (JSON Pointer do `path`), como o `EstypeError`. Depende da lib do ECSON; nada muda no ESType quando isso entrar, além de vetores com `error.pointer` nos casos de `TYPEDEF_VALIDATE`.
- **Status:** aberto (depende do `@ecson/core`).
