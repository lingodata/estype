---
spec: estype
section: "2"
title: Compilation
reviewed: 2026-11-30
---

# 2. Compilation

Compiling a schema rewrites every subschema that has `estype` into a standard JSON Schema 2020-12 subschema that accepts the value in its ECSON form or in its plain JSON form, as described by the declared schema. A compiled schema accepts both forms in any validator that treats unknown keywords as annotations ([JSON Schema Core, section 6.5](https://json-schema.org/draft/2020-12/json-schema-core#section-6.5)), since `estype` stays in it (`COMPILE_OUTSIDE_KEYWORDS`). A strict validator such as [Ajv](https://ajv.js.org/) must be configured to accept `estype` (for example with `ajv.addKeyword("estype")`).

```yaml rule
code: COMPILE_REWRITE
requirement: MUST
text: >
  Compilation MUST replace each subschema S with `estype` T by a subschema
  with the keyword `oneOf` holding two subschemas, the ECSON branch
  (`COMPILE_ECSON_BRANCH`) and the plain branch (`COMPILE_PLAIN_BRANCH`),
  plus the keywords of S that stay outside (`COMPILE_OUTSIDE_KEYWORDS`).
```

```yaml rule
code: COMPILE_ECSON_BRANCH
requirement: MUST
text: >
  The ECSON branch MUST be
  `{ "type": "object", "required": [TAG], "properties": { TAG: true }, "additionalProperties": false }`,
  where TAG is the tag of T with its leading `$`.
```

```yaml rule
code: COMPILE_PLAIN_BRANCH
requirement: MUST
text: >
  The plain branch MUST be an `allOf` of two subschemas: the declared
  schema without the keywords that stay outside (or, when the declared
  schema has no keyword other than those of `COMPILE_OUTSIDE_KEYWORDS`,
  the default plain schema of T from the table below), and the exclusion
  schema `{ "not": E }`, where E is the ECSON branch.
```

```yaml rule
code: COMPILE_NO_DEFAULT
requirement: MUST
text: >
  When T has no default plain schema in the table below (for example an
  application type) and the declared schema has no keyword other than
  those of `COMPILE_OUTSIDE_KEYWORDS`, compilation MUST fail.
```

:::note
The default plain schema is used only when the declared schema has no keyword other than those of `COMPILE_OUTSIDE_KEYWORDS` (`COMPILE_PLAIN_BRANCH`): it is never merged with declared keywords. With `{ "estype": "bigint", "minimum": 0 }` the plain branch holds only `{ "minimum": 0 }`, which accepts any string, so authors who declare keywords should also declare `type`.
:::

```yaml rule
code: COMPILE_INVALID_ESTYPE
requirement: MUST
text: >
  Compilation MUST fail for a schema with an `estype` that breaks
  `ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`, `ESTYPE_SUBSCHEMA` or
  `ESTYPE_CONFLICT`.
```

```yaml rule
code: COMPILE_OUTSIDE_KEYWORDS
requirement: MUST
text: >
  The keywords `estype`, `$schema`, `$vocabulary`, `$id`, `$anchor`,
  `$dynamicAnchor`, `$defs`, `$comment` and the keywords of the
  Meta-Data vocabulary ([JSON Schema Validation, section 9](https://json-schema.org/draft/2020-12/json-schema-validation#section-9):
  `title`, `description`, `default`, `deprecated`, `readOnly`,
  `writeOnly`, `examples`) MUST stay outside the `oneOf`, in the compiled
  subschema.
```

```yaml rule
code: COMPILE_IDEMPOTENT
requirement: MUST
text: >
  Compiling a compiled schema MUST NOT change it.
```

```yaml rule
code: COMPILE_DETECT
requirement: MUST
text: >
  A subschema with `estype` T MUST be treated as compiled, and left as it
  is, when its only keywords are `oneOf` and keywords of
  `COMPILE_OUTSIDE_KEYWORDS`, and the `oneOf` holds exactly two
  subschemas: the first equal to the ECSON branch of T, and the second a
  schema whose only keyword is an `allOf` of a schema and
  `{ "not": E }`, where E is the ECSON branch of T.
```

:::note
Any other `oneOf` written by the author belongs to the declared schema and moves into the plain branch.
:::

:::tip[Example]
```json
{ "title": "Created at", "type": "string", "format": "date-time", "estype": "date" }
```
compiles to
```json
{
  "title": "Created at",
  "estype": "date",
  "oneOf": [
    { "type": "object", "required": ["$date"], "properties": { "$date": true }, "additionalProperties": false },
    { "allOf": [
      { "type": "string", "format": "date-time" },
      { "not": { "type": "object", "required": ["$date"], "properties": { "$date": true }, "additionalProperties": false } }
    ] }
  ]
}
```
:::

:::note[Rationale]
In JSON Schema, all keywords of a schema object apply together. Keeping `"type": "string"` beside a `oneOf` would reject the ECSON form, which is an object, so the declared keywords move into the plain branch. A declared schema may accept objects, for example `{ "estype": "bigint", "minimum": 0 }` (validation keywords apply only to their own type) or the default plain schema of `rel`; without the exclusion schema, the ECSON form would match both branches and `oneOf` would reject it. The exclusion keeps the branches disjoint, so `oneOf` matches exactly one. The ECSON branch checks only the shape; the serialized form inside the tag is validated by ECSON (ECSON `TYPEDEF_VALIDATE`).
:::

## 2.1 Default plain schemas

| ES type | Default plain schema |
|---|---|
| `date`, `instant` | `{ "type": "string", "format": "date-time" }` |
| `plaindate` | `{ "type": "string", "format": "date" }` |
| `zoneddatetime`, `plaindatetime`, `plaintime`, `plainyearmonth`, `plainmonthday`, `duration`, `regexp`, `symbol`, `oid`, `numberDecimal` | `{ "type": "string" }` |
| `bigint` | `{ "type": "integer" }` |
| `number` | `{ "type": "number" }` |
| `set`, `map` | `{ "type": "array" }` |
| `bytes`, `binary` | `{ "type": "string", "contentEncoding": "base64" }` |
| `error` | `{ "type": "object", "required": ["name", "message"] }` |
| `timestamp` | `{ "type": "object", "required": ["t", "i"] }` |
| `rel` | `{ "type": ["string", "object", "array"] }` |

:::note
These schemas follow the plain JSON forms of ECSON (ECSON section 5.3) of valid values. The plain form `null` (an invalid date, `NaN` and the infinities of `number`, an empty `rel`) is accepted only when the declared schema allows it (`CONVERT_NULL`).

Formats are used when their syntax matches the plain JSON form of values with a year from 0000 to 9999. Plain forms with an expanded year (ECSON section 5.3, for example `+275760-09-13T00:00:00.000Z`) do not match the `date-time` and `date` formats of RFC 3339, so a validator that asserts `format` rejects them. The RFC 3339 `time` format requires a UTC offset, which `Temporal.PlainTime` strings do not have, and the `duration` format forbids signs and fractions, which `Temporal.Duration` strings can have; so these types use no format.

Generic validators treat `format` and `contentEncoding` as annotations by default ([JSON Schema Validation, sections 7.2.1 and 8.1](https://json-schema.org/draft/2020-12/json-schema-validation#section-7.2.1)): a malformed date string or Base64 string passes the compiled schema, and the converter rejects it (for example ECSON `TYPE_BYTES_VALID`).
:::

:::caution[References into declared schemas]
Compilation moves the declared schema into the `oneOf`, so a `$ref` with a JSON Pointer into a subschema with `estype` (for example `#/properties/a/items`) no longer resolves after compilation. Use `$defs` or `$anchor` as targets of `$ref`: they stay outside the `oneOf` (`COMPILE_OUTSIDE_KEYWORDS`).
:::
