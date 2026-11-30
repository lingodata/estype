# @estype/convert

Conversão de campos com `estype` para valores nativos (ESType 0.1.0, seção 4), a partir da forma ECSON e da forma em JSON puro, com o [`@ecson/core`](https://github.com/lingodata/ecson). Com o `@estype/core`, atinge o nível **Converter**.

TypeScript independente de runtime, testado em Node 24 e Bun. Somente ESM, Node >= 24.

## Instalação

```sh
npm install @estype/convert @ecson/core
```

O `@ecson/core` é dependência peer: instale-o também, para o conversor e a sua aplicação usarem a mesma cópia. O `@estype/core` vem junto.

## Conformidade

```ts
import { conformance } from '@estype/convert';
conformance.level; // 'Converter'
conformance.types; // date, instant, plaindate, zoneddatetime, plaindatetime, plaintime,
                   // plainyearmonth, plainmonthday, duration, bigint, number, regexp,
                   // symbol, set, map, bytes
```

`@ecson/core` é dependência peer: a conversão usa a cópia do ECSON de quem a consome (o codec passado em `options.codec` e o reconhecimento de `EcsonError` e `UnknownTag` precisam ser da mesma cópia). `EstypeError` e os tipos `Schema`, `SchemaObject` e `Path` são reexportados do `@estype/core`.

Todos os ES types compilam (`@estype/core`). `binary`, `oid`, `numberDecimal`, `timestamp` (BSON), `rel` (References), `error` e tipos de aplicação convertem quando o codec ECSON passado em `options.codec` conhece o tipo; senão a conversão falha com `CONVERT_UNSUPPORTED`. Em runtimes sem `Temporal` nativo (Node 24, Bun), os tipos Temporal viram `OpaqueTemporal` do `@ecson/core`.

## API

### `convert(schema, value, options?)`

```ts
import { convert } from '@estype/convert';

const schema = { properties: { total: { estype: 'bigint' }, at: { estype: 'date' } } };

convert(schema, { total: 42, at: '2026-11-13T10:00:00.000Z' });
// { total: 42n, at: Date }
convert(schema, { total: { $bigint: '42' }, at: { $date: '2026-11-13T10:00:00.000Z' } });
// { total: 42n, at: Date }
convert(schema, { total: { $bigint: '42' }, at: '2026-11-13T10:00:00.000Z' });
// { total: 42n, at: Date }: a forma é decidida por campo (CONVERT_FORM_PER_FIELD)
convert(schema, { total: 'x' });
// EstypeError CONVERT_FAIL, path ['total']
convert(schema, { at: { $date: 'ontem' } });
// EcsonError TYPEDEF_VALIDATE, path ['at'] (CONVERT_MALFORMED_ECSON)
```

- `schema` pode estar compilado ou não (`estype` fica nos dois).
- `value` é um valor já lido como JSON (por exemplo, de `JSON.parse`). Só os valores sob um subschema com `estype` (ou com `$ref` a uma entrada do documento de definições, `DEFS_EQUIVALENT`) mudam; o resto fica como está, inclusive chaves com `$`. A entrada nunca é alterada.
- A forma é decidida por valor, só pela forma dele: um documento pode misturar campos na forma ECSON e na forma em JSON puro (`CONVERT_FORM_PER_FIELD`).
- Forma ECSON (`{ "$bigint": "42" }`, chave única igual à tag do tipo): decodificada pelo codec. Forma ECSON malformada é erro do ECSON, não `CONVERT_FAIL` (`CONVERT_MALFORMED_ECSON`).
- Subschemas aninhados (`CONVERT_NESTED`): o schema declarado se aplica aos membros depois da conversão, venha o valor na forma ECSON, na forma em JSON puro ou já nativo. Um `Set` é visto como o array dos membros e um `Map` como o array de pares `[chave, valor]` (a forma em JSON puro dele), então `items` de um `set` e `items: { prefixItems: [<chave>, <valor>] }` de um `map` convertem os membros. Na forma ECSON, os membros são lidos primeiro pelo ECSON (chaves `$$` desescapadas, typed values decodificados) e o caminho de erro de um membro inclui a tag: `{ "days": { "$set": ["x"] } }` falha em `/days/$set/0`. O `Set` ou `Map` é refeito só quando um membro muda; outros tipos não têm membros a converter.
- Forma em JSON puro: convertida para a forma serializada da tag e decodificada pelo codec, que valida (`TYPEDEF_VALIDATE` do ECSON). Além da forma em JSON puro do ECSON, a forma serializada de dentro da tag (`CONVERT_ACCEPTED_FORMS`): `bigint` como string de dígitos, `date` como inteiro epoch (e ano expandido), `number` como `"NaN"`/`"Infinity"`/`"-Infinity"`/`"-0"`, `regexp` como `{ source, flags }`, `bytes` como `{ type, data }`, `binary` como `{ base64, subType }`. A leitura é a inversa da forma em JSON puro do ECSON (`CONVERT_PLAIN_READ`): um valor já na forma serializada fica como está, e uma forma que o ECSON rejeita dá `CONVERT_FAIL`. Formas com perda (`CONVERT_PLAIN_LOSS`): `symbol` vira um símbolo novo com a descrição, fora do registro global, `bytes` em Base64 vira `Uint8Array` e `binary` em Base64 usa o subtipo `00`.
- `null` nunca é convertido e fica `null` (`CONVERT_NULL`), inclusive como membro de `set`; é válido quando o declarado o aceita. Valores que não são JSON (já nativos, por exemplo lidos por um decodificador ECSON, como faz o `@ecson/schema`) passam sem mudança quando são nativos do tipo, isto é, quando o codec os codifica com a tag do tipo; um nativo de outro tipo (um `Date` num campo `instant`, um `bigint` num campo `date`) falha com `CONVERT_FAIL`.
- `$ref` (`CONVERT_REF`): um valor cujo subschema alcança um subschema com `estype` por `$ref` (local, por `$anchor`, em cadeia ou em outro documento de `options.schemas`) é convertido como por esse subschema; um `$ref` ao documento de definições segue `DEFS_EQUIVALENT`.
- Erros: `EstypeError` com `code` `CONVERT_FAIL` e `path` do valor (chaves e índices; `pointer` dá o mesmo caminho como JSON Pointer, RFC 6901, a forma que `CONVERT_PATH_POINTER` recomenda); `rule` traz a regra do ECSON quando a falha vem da validação do ECSON (por exemplo `TYPE_BIGINT`). Forma ECSON malformada: `EcsonError` (da cópia do `@ecson/core` do consumidor, reexportado pelo pacote) com o código do ECSON (`TYPEDEF_VALIDATE`), `path` do valor (o caminho de dentro da forma, que `CONVERT_MALFORMED_DETAIL` permite anexar, fica no `path` do erro em `cause`, por exemplo `['$set', 1, '$bigint']`) e `rule` do ECSON; esse erro não tem `pointer` (use `toPointer(error.path)`; lacuna de `CONVERT_PATH_POINTER`, `docs/spec-issues.md` item 16). `CONVERT_UNSUPPORTED` (`CONFORMANCE_UNSUPPORTED`) quando o codec não conhece o tipo do valor, inclusive um codec com `unknownTags: 'error'`: o valor nunca passa sem conversão. `REF_UNRESOLVED` quando um `$ref` aponta para um documento desconhecido.
- Schema inválido: o schema é checado ao criar o converter, como na compilação (`checkSchema`, `COMPILE_INVALID_ESTYPE`). Um `estype` inválido, ou dois `estype` diferentes que se aplicam ao mesmo valor (`ESTYPE_CONFLICT`, por exemplo `allOf: [{ estype: 'date' }, { estype: 'bigint' }]`), lança `EstypeError` antes de qualquer valor, com o caminho do subschema.

Opções:

| Opção | Uso |
|---|---|
| `codec` | Codec ECSON com os tipos a converter (padrão: `@ecson/core`, conjunto núcleo). Por exemplo `createCodec({ types: [moneyType] })`. |
| `schemas` | Outros documentos (com `$id`) que `$ref` pode apontar. O documento de definições está sempre disponível. |
| `load(uri)` | Chamada para documentos que não estão no índice; devolve o schema ou `undefined`. |
| `validate(schema, value, location)` | Decide `anyOf`, `oneOf`, `if`/`then`/`else` e `contains`. `location` é `{ document, pointer }` do subschema. Devolver `undefined` cai na checagem aproximada. |

Sem `validate`, os aplicadores condicionais usam uma checagem aproximada (`type`, `const`, `enum`, `required`, `properties`, `additionalProperties: false`, `items`, `prefixItems`, `allOf`, `anyOf`, `oneOf`, `$ref` e forma ECSON), suficiente para campos anuláveis, uniões discriminadas por `const` e `if` simples. O `oneOf` produzido pela compilação é decidido pela forma do valor. O plugin `@estype/ajv` passa o Ajv como `validate`.

### `createConverter(schema, options?)`

Checa e indexa o schema uma vez e devolve `(value) => valor convertido`, para converter vários valores com o mesmo schema. A checagem (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`) segue `$ref` para os documentos de `options.schemas`, mas não para os que `options.load` traria depois.

### `convertValue(type, value, options?)`

Converte um valor isolado para um ES type (forma ECSON ou plain), sem schema. Opções: `codec`, `path` (para o erro).

```ts
import { convertValue } from '@estype/convert';
convertValue('date', '2026-11-13T10:00:00.000Z');   // Date
convertValue('bigint', { $bigint: '9007199254740993' }); // 9007199254740993n
convertValue('set', [1, 2]);                        // Set { 1, 2 }
```

Também exportados: `isEcsonForm(value, type)`, `isJsonValue(value)`, `toPointer(path)`, `defaultCodec`, `CORE_CONVERT_TYPES`.

## Para a leitura com schema no ECSON (`CONVERT_ECSON_WITH_SCHEMA`)

Esta API foi feita para ser reaproveitada pela leitura com schema do ECSON (outro agente). Caminho sugerido, sem dependência circular (o `@estype/convert` recebe o codec por parâmetro):

1. Ler o texto como árvore JSON (`parsePlain` do `@ecson/core`, que não interpreta typed values).
2. `createConverter(schema, { codec })(árvore)`: converte as posições com `estype`, na forma ECSON ou plain, com o codec do chamador (que pode ter BSON, References e tipos de aplicação).
3. As posições sem `estype` continuam árvore JSON. Se a leitura também precisar decodificar typed values fora dessas posições, decodifique essas subárvores com `codec.decode` antes ou percorra a árvore com o mesmo índice (`createIndex`, `indexDocument`, `resolveRef` do `@estype/core`). Não faça `decode` da árvore inteira antes da conversão: a forma plain de uma posição com `estype` precisa chegar como JSON.

Pontos de atenção: `null` fica `null`; os subschemas aninhados também se aplicam aos membros de um `Set` ou `Map` já nativo (decodificado antes pelo ECSON), refeito quando um membro muda; erros têm `path` em chaves e índices (`toPointer` dá o JSON Pointer).

## Licença

Apache 2.0. Copyright 2026 Gustavo Gondim. Veja [LICENSE](LICENSE).
