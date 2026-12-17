# @estype/ajv

[Ajv](https://ajv.js.org/) 8 plugin for ESType 0.2.0: it registers the `estype` vocabulary, compiles each schema before `ajv.compile`, loads the definitions document and validates with conversion to native values.

Runtime-independent TypeScript, tested on Node 24 and Bun with Ajv 8.20. ESM only, Node >= 24.

## Installation

```sh
npm install @estype/ajv ajv @ecson/core
```

`ajv` (`^8.17.0`) is a peer dependency, and so is `@ecson/core` (`^0.3.0`), because of the conversion (`@estype/core/convert`). `@estype/core` comes along.

## Usage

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
validate({ total: -1 });                                                                  // false: minimum applies only to the plain form
```

The plain branch excludes the ECSON form (`{ allOf: [declared, { not: <ECSON branch> }] }`), so the two branches of the `oneOf` never overlap: the ECSON form is accepted even when the declared schema has no `type` (for example `{ estype: 'bigint', minimum: 0 }`, which accepts objects) and with the `rel` default. Without `type`, however, the plain branch accepts other objects; declare `type` to restrict the plain form.

The plugin compiles (section 2) every schema that goes through Ajv (`compile`, `addSchema`, `validate`, `compileAsync` and schemas loaded for `$ref`), except meta-schemas. Compilation has to happen first: an Ajv macro keyword adds its expansion to the original schema instead of replacing it, and `type: "string"` next to the `oneOf` would reject the ECSON form. The original schema is not changed.

Schema errors come out as `EstypeError` from `@estype/core`:

```ts
ajv.compile({ estype: '$date' });       // ESTYPE_KEYWORD
ajv.compile({ estype: 'acme.money' });  // COMPILE_NO_DEFAULT: declare the plain form
ajv.compile({ allOf: [{ estype: 'date' }, { estype: 'bigint' }] }); // ESTYPE_CONFLICT
```

### Definitions document (`DEFS_EQUIVALENT`)

```ts
const validate = ajv.compile({
  properties: { createdAt: { $ref: 'https://lingodata.dev/estype/defs/0.1#/$defs/date' } },
});
validate({ createdAt: { $date: '2026-11-13T10:00:00.000Z' } }); // true
```

### Dialect meta-schema

With Ajv2020, the plugin registers the vocabulary meta-schema and the dialect one (2020-12 + ESType). Both declare the vocabulary with `false` in `$vocabulary` (`ESTYPE_DIALECT_VOCABULARY`): a validator without ESType still accepts schemas of the dialect and treats `estype` as an annotation. Schemas that declare the dialect have `estype` checked in all subschemas:

```ts
ajv.validateSchema({ $schema: 'https://lingodata.dev/estype/schema/0.1', properties: { a: { estype: 5 } } }); // false
```

### Validate and convert

```ts
import { validateAndConvert } from '@estype/ajv';

const schema = { properties: { total: { estype: 'bigint' }, at: { estype: 'date' } } };

validateAndConvert(ajv, schema, { total: 42, at: { $date: '2026-11-13T10:00:00.000Z' } });
// { valid: true, value: { total: 42n, at: Date }, errors: null }

validateAndConvert(ajv, schema, { total: 'x' });
// { valid: false, value: undefined, errors: [...Ajv errors] }

validateAndConvert(ajv, { items: { estype: 'date' } }, ['yesterday']);
// { valid: false, errors: [{ instancePath: '/0', keyword: 'estype', params: { rule: 'CONVERT_FAIL' }, ... }] }

validateAndConvert(ajv, schema, { at: { $date: 'yesterday' } });
// { valid: false, errors: [{ instancePath: '/at', keyword: 'estype', params: { rule: 'TYPEDEF_VALIDATE', ecsonRule: 'TYPE_DATE_READ' }, ... }] }
```

`schema` can be an object or a key/`$id` already registered in Ajv. A relative `$id` (`order`) works, and so does a key with a fragment (`<id>#/$defs/u`, `<id>#anchor`). `anyOf`, `oneOf`, `if` and `contains` are decided by Ajv itself. `codec` option: an ECSON codec with other types (BSON, application types), as in `@estype/core/convert`. Synchronous schemas only. `instancePath` is the path of the value as a JSON Pointer in both cases (`CONVERT_PATH_POINTER`). `CONVERT_UNSUPPORTED` (a type the codec does not know) and `REF_UNRESOLVED` are thrown, they do not become a validation error.

## Plugin options

| Option | Default | Use |
|---|---|---|
| `formats` | `true` | Registers `date-time` and `date` as annotations (always valid) when Ajv does not know them, so strict mode accepts the default schemas. To check formats, add `ajv-formats` before the plugin. |

## Compatibility

- Ajv2020 is the target (the spec is about JSON Schema 2020-12). With the default class (draft-07) or Ajv2019, the definitions document is added without `$schema` and the ESType meta-schemas are not registered.
- The plugin replaces the instance's internal `_addSchema` method (the single point every schema goes through) and `removeSchema`. Applying the plugin twice has no effect.
- Schemas without `$id` used in `validateAndConvert` are registered under a `urn:estype:anon:N` key, so Ajv validates their subschemas by pointer.

## License

Apache 2.0. Copyright 2026 Gustavo Gondim. See [LICENSE](LICENSE).
