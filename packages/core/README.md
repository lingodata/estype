# @estype/core

Implementação de referência do [ESType](../../spec/) 0.1.0 (tipos de ECMAScript para JSON Schema), nível **Compiler**: validação dos valores de `estype`, compilação de schemas (seção 2), meta-schema do vocabulário e documento de definições (seção 3).

TypeScript independente de runtime (só APIs padrão), testado em Node 24 e Bun. Sem dependências. Somente ESM, Node >= 24.

## Conformidade

```ts
import { conformance } from '@estype/core';
conformance.level;            // 'Compiler'
conformance.types;            // os 22 ES types da tabela 2.1
conformance.applicationTypes; // true: tipos com namespace, como 'acme.money'
```

Com `@estype/convert`, o nível passa a **Converter** (veja o README daquele pacote).

## Instalação

```sh
npm install @estype/core
# ou: bun add @estype/core
```

O pacote npm contém só `dist/` (JS e `.d.ts`), este README e a licença. Para desenvolver neste repositório, ferramentas que entendem a condição `@estype/source` (por exemplo `bun --conditions=@estype/source`, `node --conditions=@estype/source` ou `customConditions` no `tsconfig.json`) leem o TypeScript direto, sem build. A condição aponta para `src/`, que não é publicado, então só funciona dentro do monorepo.

## API

### Compilar

```ts
import { compile } from '@estype/core';

compile({ title: 'Created at', type: 'string', format: 'date-time', estype: 'date' });
// {
//   title: 'Created at',
//   estype: 'date',
//   oneOf: [
//     { type: 'object', required: ['$date'], properties: { $date: true }, additionalProperties: false },
//     { allOf: [
//       { type: 'string', format: 'date-time' },
//       { not: { type: 'object', required: ['$date'], properties: { $date: true }, additionalProperties: false } }
//     ] }
//   ]
// }

compile({ estype: 'bigint' });                // ramo plain: allOf do padrão { type: 'integer' } e da exclusão da forma ECSON
compile({ estype: 'bigint', type: 'integer', minimum: 0 }); // o declarado substitui o padrão
compile(compile(schema));                     // igual a compile(schema) (COMPILE_IDEMPOTENT)
compile({ estype: 'acme.money' });            // EstypeError COMPILE_NO_DEFAULT: declare a forma plain
```

O schema compilado é JSON Schema 2020-12 comum: qualquer validador aceita a forma ECSON e a forma plain declarada, sem conhecer o ESType. O ramo plain é um `allOf` do schema declarado (ou do padrão) com `{ not: <ramo ECSON> }` (`COMPILE_PLAIN_BRANCH`), então a forma ECSON casa com exatamente um ramo do `oneOf`, mesmo com um declarado sem `type`. `compile` nunca altera a entrada.

Palavras que ficam fora do `oneOf`: `estype`, `$id`, `$anchor`, `$dynamicAnchor`, `$defs`, `$comment`, `title`, `description`, `default`, `deprecated`, `readOnly`, `writeOnly`, `examples`, `$schema` e `$vocabulary` (`COMPILE_OUTSIDE_KEYWORDS`).

Um subschema com `estype` já compilado (`COMPILE_DETECT`) fica como está: `oneOf` de exatamente dois ramos, o ramo ECSON de T e um `allOf` de um schema com `{ not: <ramo ECSON de T> }`, e nenhuma outra palavra além das que ficam fora. Qualquer outro `oneOf` é do autor e vai para o ramo plain.

A compilação move o declarado para dentro do `oneOf`, então um `$ref` com JSON Pointer para dentro de um subschema com `estype` (por exemplo `#/properties/a/items`) deixa de resolver; use `$defs` ou `$anchor` como alvo, que ficam fora (nota da seção 2).

### Validar valores de `estype` e schemas

```ts
import { checkEstype, checkSchema, isEstype } from '@estype/core';

isEstype('date');          // true
isEstype('acme.money');    // true: tipo de aplicação com namespace
checkEstype('$date');      // EstypeError ESTYPE_KEYWORD (sem o "$")
checkEstype('class');      // EstypeError ESTYPE_EXCLUDED
checkSchema({ estype: 'date', $ref: 'https://lingodata.dev/estype/defs/0.1#/$defs/date' }); // ESTYPE_SUBSCHEMA
checkSchema({ allOf: [{ estype: 'date' }, { estype: 'bigint' }] });   // ESTYPE_CONFLICT
checkSchema({ anyOf: [{ estype: 'date' }, { estype: 'bigint' }] });   // ok: ramos alternativos
checkSchema(schema, { schemas: [outro] });  // segue $ref para outros documentos (pelo $id), sem checá-los
```

`compile` roda o mesmo `checkSchema` e falha para um `estype` inválido (`COMPILE_INVALID_ESTYPE`): valor que não nomeia um ES type, tipo excluído, `estype` junto de um `$ref` cujo alvo tem `estype`, e dois `estype` diferentes que se aplicam ao mesmo valor (`ESTYPE_CONFLICT`: o próprio subschema e os alcançados por `allOf` e `$ref`, repetidamente; os ramos de `anyOf`, `oneOf` e `not` ficam de fora). Um `$ref` ao documento de definições conta como o `estype` da entrada.

### Documento de definições e meta-schemas

```ts
import { definitions, definitionRef, vocabularyMetaSchema, dialectMetaSchema } from '@estype/core';

definitions.$id;              // 'https://lingodata.dev/estype/defs/0.1' (provisório)
definitions.$defs.date;       // compile({ estype: 'date' })
definitionRef('date');        // 'https://lingodata.dev/estype/defs/0.1#/$defs/date'
vocabularyMetaSchema.$id;     // 'https://lingodata.dev/estype/meta/0.1' (provisório)
dialectMetaSchema.$id;        // 'https://lingodata.dev/estype/schema/0.1': 2020-12 + ESType, para usar em $schema
dialectMetaSchema.$vocabulary['https://lingodata.dev/estype/vocab/0.1']; // false (ESTYPE_DIALECT_VOCABULARY)
```

Os dois meta-schemas declaram o vocabulário com `false` em `$vocabulary`: um validador que não conhece o ESType ainda processa schemas do dialeto e trata `estype` como anotação.

### Erros

Toda falha é um `EstypeError` com `code` (código da regra: `ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`, `COMPILE_NO_DEFAULT`, `CONVERT_FAIL`; ou de implementação: `SCHEMA_INVALID`, `REF_UNRESOLVED`, `CONVERT_UNSUPPORTED`), `category` (`malformed` ou `unsupported`), `path` (chaves e índices até o subschema, ou até o valor na conversão) e `pointer` (o `path` como JSON Pointer, `CONVERT_PATH_POINTER`).

### Constantes e utilitários

`SPEC_VERSION`, `VOCABULARY_URI`, `META_SCHEMA_URI`, `DIALECT_URI`, `DEFINITIONS_ID`, `DEFAULT_PLAIN_SCHEMAS`, `ES_TYPES`, `EXCLUDED_TYPES`, `OUTSIDE_KEYWORDS`; `ecsonBranch(T)`, `plainBranch(T, plain)`, `isCompiledEstype(S)`, `definitionType(uri)`; índice e resolução de `$ref` (`createIndex`, `indexDocument`, `resolveRef`), usados pela conversão.

## Licença

Apache 2.0. Copyright 2026 Gustavo Gondim. Veja [LICENSE](LICENSE).
