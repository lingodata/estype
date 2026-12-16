---
spec: estype
section: "4"
title: Conversion to native values
reviewed: 2026-11-30
---

# 4. Conversion to native values

The rules of this section apply to each value whose subschema has `estype`, directly or through `$ref` (`CONVERT_REF`). A converter is an implementation at the Converter level (section 5.1).

```yaml rule
code: CONVERT_PLAIN_SHOULD
requirement: SHOULD
text: >
  A library that deserializes plain JSON with a schema, and does not
  claim the Converter level, SHOULD convert each value whose subschema
  has `estype` from its plain JSON form to the native value of that ES
  type.
```

```yaml rule
code: CONVERT_ACCEPTED_FORMS
requirement: MUST
text: >
  A converter MUST accept, for each ES type, a value without a tag in its
  plain JSON form (ECSON section 5.3) and a value without a tag in the
  serialized form that ECSON writes inside the tag. For example, a
  `bigint` is accepted as `42` and as `"42"`, and a `date` as
  `"2024-01-15T00:00:00.000Z"` and as `1705276800000`.
```

:::note
A declared schema may thus choose either form, for example `{ "estype": "bigint", "type": "string" }` for big integers sent as strings. The ECSON form, with the tag (`{ "$bigint": "42" }`), is accepted by `CONVERT_ECSON_WITH_SCHEMA`.
:::

```yaml rule
code: CONVERT_PLAIN_READ
requirement: MUST
text: >
  A converter MUST read a value without a tag by mapping it to the
  serialized form of the tag of its ES type, as the inverse of the plain
  JSON form of ECSON section 5.3 (a value already in the serialized form
  stays as it is), and by deserializing that form by the rules of ECSON.
  A form that ECSON rejects fails `CONVERT_FAIL`.
```

```yaml rule
code: CONVERT_PLAIN_LOSS
requirement: MUST
text: >
  A converter MUST read the plain JSON form of a `symbol` (a string) as a
  new symbol with that description, which is not in the global symbol
  registry; the plain JSON form of `bytes` (a Base64 string) as a
  `Uint8Array`; and the plain JSON form of `binary` (a Base64 string)
  with the subtype `00`.
```

:::note[Forms with loss]
These plain JSON forms do not keep the whole value: a registered symbol, the type of a typed array and the subtype of a `binary` are lost. Clients that need the exact value send the ECSON form.
:::

```yaml rule
code: CONVERT_NULL
requirement: MUST
text: >
  A plain JSON `null` MUST NOT be converted: it stays `null`, and is valid
  only when the declared schema accepts it. This does not apply to a
  `null` inside a tag, such as `{ "$date": null }` (an invalid date) or
  `{ "$rel": null }` (an empty reference), which is converted.
```

```yaml rule
code: CONVERT_NESTED
requirement: MUST
text: >
  Subschemas nested in the declared schema MUST be applied to the members
  of the value after conversion, whether the value arrived in the ECSON
  form or in the plain JSON form. The declared schema sees a `set` as the
  array of its members and a `map` as the array of its `[key, value]`
  pairs, as in their plain JSON forms, so `items` (and, for a `map`,
  `prefixItems` inside `items`) describes the members in both forms.
```

:::note
The compiled schema alone does not validate the members of the ECSON form: the ECSON branch checks only its shape (`COMPILE_ECSON_BRANCH`). Only the converter applies the nested subschemas to them.
:::

:::tip[Example]
With `{ "estype": "map", "type": "array", "items": { "type": "array", "prefixItems": [{ "type": "string" }, { "estype": "date" }] } }`, both `[["a", "2024-01-15T00:00:00.000Z"]]` and `{ "$map": [["a", "2024-01-15T00:00:00.000Z"]] }` give a `Map` whose value for `a` is a `Date`.
:::

```yaml rule
code: CONVERT_ECSON_WITH_SCHEMA
requirement: MUST
text: >
  A converter MUST, when deserializing with a schema, produce the native
  value of each value whose subschema has `estype`, whether the value is
  in the ECSON form or in the plain JSON form.
```

```yaml rule
code: CONVERT_REF
requirement: MUST
text: >
  A value whose subschema reaches a subschema with `estype` through `$ref`
  MUST be converted as for that subschema. A `$ref` to an entry of the
  definitions document follows `DEFS_EQUIVALENT`.
```

```yaml rule
code: CONVERT_APPLY_ONCE
requirement: MUST
since: 0.2.0
text: >
  In one conversion, a converter MUST apply each subschema at most once
  to the value at a given path. A subschema reached again for the same
  path, through `$ref`, `allOf` or another applicator that stays on the
  same value, MUST NOT be applied again. Neither its `estype` nor its
  conditional applicators (`anyOf`, `oneOf`, `if`) see the value a second
  time. A subschema is identified by its place in its schema document,
  not by its content.
```

:::note
This also ends `$ref` cycles that do not descend into the value, such as `{ "$ref": "#" }`. It keeps the work proportional to the size of the schema. In a chain where each subschema is an `allOf` of two `$ref` to the next, the last one is applied once, not once per path.
:::

:::tip[Example]
With `$defs` `A` = `{ "anyOf": [{ "type": "string", "estype": "date" }, { "type": "object", "estype": "regexp" }] }`, the schema `{ "allOf": [{ "$ref": "#/$defs/A" }, { "$ref": "#/$defs/A" }] }` converts `"2024-01-15T00:00:00.000Z"` to a `Date`. So does `{ "$ref": "#/$defs/A" }`. Applied a second time, `A` would see the `Date`, an object, and choose the `regexp` branch.
:::

```yaml rule
code: CONVERT_FAIL
requirement: MUST
text: >
  A value whose subschema has `estype` T, that is not in the ECSON form
  of T and cannot be converted to T, MUST be reported as not valid
  against the schema, with the path of the value.
```

```yaml rule
code: CONVERT_PATH_POINTER
requirement: SHOULD
text: >
  The path of a value in a report of `CONVERT_FAIL` or
  `CONVERT_MALFORMED_ECSON` SHOULD be a JSON Pointer
  ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)).
```

```yaml rule
code: CONVERT_FORM_PER_FIELD
requirement: MUST
text: >
  A converter MUST determine the form of each value (ECSON form or plain
  JSON form) independently of the other values of the document.
```

:::note
A document may thus mix both forms. The rest of the document, outside the values whose subschema has `estype`, is read by the rules of the format of the text: in an ECSON text, keys of plain objects are escaped (ECSON `ESCAPE_DESERIALIZE`); in a plain JSON text, keys starting with `$` are plain keys (ECSON `PLAIN_FORM_READ`).
:::

```yaml rule
code: CONVERT_MALFORMED_ECSON
requirement: MUST
text: >
  A value in the ECSON form of its ES type whose serialized form is
  malformed MUST be reported as not valid against the schema, as a
  failure of the ECSON rule `TYPEDEF_VALIDATE`, with the path of the
  value.
```

```yaml rule
code: CONVERT_MALFORMED_DETAIL
requirement: MAY
text: >
  A converter MAY add the path inside the serialized form to the report
  of `CONVERT_MALFORMED_ECSON`, as extra information.
```

:::tip[Example]
With a schema where `createdAt` and `paidAt` have `estype: date`, the document `{ "createdAt": { "$date": "2026-11-27T10:00:00.000Z" }, "paidAt": "2026-11-27T11:00:00.000Z" }` is valid and gives two `Date` values. `{ "createdAt": { "$date": "yesterday" } }` fails `TYPEDEF_VALIDATE` at `/createdAt`. `{ "createdAt": { "$bigint": "1" } }` is not the ECSON form of `date` and fails `CONVERT_FAIL` at `/createdAt`.
:::

:::tip[Example]
With the schema `{ "properties": { "total": { "estype": "bigint" } } }`, both `{ "total": 42 }` and `{ "total": { "$bigint": "42" } }` deserialize to `{ total: 42n }`.
:::
