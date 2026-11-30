# @estype/ajv

Plugin do [Ajv](https://ajv.js.org/) 8 para o ESType 0.1.0: registra o vocabulário `estype`, compila cada schema antes do `ajv.compile`, carrega o documento de definições e valida com conversão para valores nativos.

TypeScript independente de runtime, testado em Node 24 e Bun com Ajv 8.20. Somente ESM, Node >= 24.

## Instalação

```sh
npm install @estype/ajv ajv @ecson/core
```

O `ajv` (`^8.17.0`) é dependência peer, e o `@ecson/core` também, por causa do `@estype/convert`. O `@estype/core` e o `@estype/convert` vêm junto.

## Uso

```ts
import { Ajv2020 } from 'ajv/dist/2020.js';
import { estype } from '@estype/ajv';

const ajv = estype(new Ajv2020());

const validate = ajv.compile({
  type: 'object',
  properties: {
    createdAt: { type: 'string', format: 'date-time', estype: 'date' },
    total: { estype: 'bigint', type: 'integer', minimum: 0 },
  },
});

validate({ createdAt: '2026-11-13T10:00:00.000Z', total: 42 });                         // true
validate({ createdAt: { $date: '2026-11-13T10:00:00.000Z' }, total: { $bigint: '42' } }); // true
validate({ createdAt: 1 });                                                               // false
validate({ total: -1 });                                                                  // false: minimum vale só para a forma plain
```

O ramo plain exclui a forma ECSON (`{ allOf: [declarado, { not: <ramo ECSON> }] }`), por isso os dois ramos do `oneOf` nunca se sobrepõem: a forma ECSON é aceita mesmo quando o declarado não tem `type` (por exemplo `{ estype: 'bigint', minimum: 0 }`, que aceita objetos) e com o padrão de `rel`. Sem `type`, porém, o ramo plain aceita outros objetos; declare `type` para restringir a forma plain.

O plugin compila (seção 2) todo schema que passa pelo Ajv (`compile`, `addSchema`, `validate`, `compileAsync` e schemas carregados para `$ref`), exceto meta-schemas. A compilação precisa acontecer antes: uma palavra macro do Ajv soma a expansão ao schema original em vez de substituí-lo, e `type: "string"` ao lado do `oneOf` rejeitaria a forma ECSON. O schema original não é alterado.

Erros de schema saem como `EstypeError` do `@estype/core`:

```ts
ajv.compile({ estype: '$date' });       // ESTYPE_KEYWORD
ajv.compile({ estype: 'acme.money' });  // COMPILE_NO_DEFAULT: declare a forma plain
ajv.compile({ allOf: [{ estype: 'date' }, { estype: 'bigint' }] }); // ESTYPE_CONFLICT
```

### Documento de definições (`DEFS_EQUIVALENT`)

```ts
const validate = ajv.compile({
  properties: { createdAt: { $ref: 'https://lingodata.dev/estype/defs/0.1#/$defs/date' } },
});
validate({ createdAt: { $date: '2026-11-13T10:00:00.000Z' } }); // true
```

### Meta-schema do dialeto

Com Ajv2020, o plugin registra o meta-schema do vocabulário e o do dialeto (2020-12 + ESType). Os dois declaram o vocabulário com `false` em `$vocabulary` (`ESTYPE_DIALECT_VOCABULARY`): um validador sem o ESType ainda aceita schemas do dialeto e trata `estype` como anotação. Schemas que declaram o dialeto têm `estype` verificado em todos os subschemas:

```ts
ajv.validateSchema({ $schema: 'https://lingodata.dev/estype/schema/0.1', properties: { a: { estype: 5 } } }); // false
```

### Validar e converter

```ts
import { validateAndConvert } from '@estype/ajv';

const schema = { properties: { total: { estype: 'bigint' }, at: { estype: 'date' } } };

validateAndConvert(ajv, schema, { total: 42, at: { $date: '2026-11-13T10:00:00.000Z' } });
// { valid: true, value: { total: 42n, at: Date }, errors: null }

validateAndConvert(ajv, schema, { total: 'x' });
// { valid: false, value: undefined, errors: [...erros do Ajv] }

validateAndConvert(ajv, { items: { estype: 'date' } }, ['ontem']);
// { valid: false, errors: [{ instancePath: '/0', keyword: 'estype', params: { rule: 'CONVERT_FAIL' }, ... }] }

validateAndConvert(ajv, schema, { at: { $date: 'ontem' } });
// { valid: false, errors: [{ instancePath: '/at', keyword: 'estype', params: { rule: 'TYPEDEF_VALIDATE', ecsonRule: 'TYPE_DATE_READ' }, ... }] }
```

`schema` pode ser um objeto ou uma chave/`$id` já registrado no Ajv. `anyOf`, `oneOf`, `if` e `contains` são decididos pelo próprio Ajv. Opção `codec`: codec ECSON com outros tipos (BSON, References, tipos de aplicação), como em `@estype/convert`. Só schemas síncronos. O `instancePath` é o caminho do valor como JSON Pointer nos dois casos (`CONVERT_PATH_POINTER`). `CONVERT_UNSUPPORTED` (tipo que o codec não conhece) e `REF_UNRESOLVED` são lançados, não viram erro de validação.

## Opções do plugin

| Opção | Padrão | Uso |
|---|---|---|
| `formats` | `true` | Registra `date-time` e `date` como anotação (sempre válidos) quando o Ajv não os conhece, para o modo estrito aceitar os schemas padrão. Para verificar formatos, adicione `ajv-formats` antes do plugin. |

## Compatibilidade

- Ajv2020 é o alvo (a spec é sobre JSON Schema 2020-12). Com a classe padrão (draft-07) ou Ajv2019, o documento de definições é adicionado sem `$schema` e os meta-schemas do ESType não são registrados.
- O plugin substitui o método interno `_addSchema` da instância (único ponto por onde todo schema passa) e `removeSchema`. Aplicar o plugin duas vezes não tem efeito.
- Schemas sem `$id` usados em `validateAndConvert` são registrados sob uma chave `urn:estype:anon:N`, para o Ajv validar seus subschemas por ponteiro.

## Licença

Apache 2.0. Copyright 2026 Gustavo Gondim. Veja [LICENSE](LICENSE).
