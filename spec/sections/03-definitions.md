---
spec: estype
section: "3"
title: Definitions document
reviewed: 2026-11-30
---

# 3. Definitions document

The definitions document is a helper: a published schema with one compiled subschema per ES type, which schema authors reference with `$ref` instead of writing `estype` and compiling.

```yaml rule
code: DEFS_DOCUMENT
requirement: MUST
text: >
  The definitions document MUST be a JSON Schema 2020-12 document with
  `$id` `https://lingodata.dev/estype/defs/0.1` and, in `$defs`, one
  subschema for each ES type of the table in section 2.1, named by the ES
  type and equal to the compilation of `{ "estype": T }`.
```

```yaml rule
code: DEFS_EQUIVALENT
requirement: MUST
text: >
  A subschema whose only keywords are a `$ref` to an entry of the
  definitions document and keywords of `COMPILE_OUTSIDE_KEYWORDS` MUST be
  treated as equivalent to the compiled subschema with that `estype`,
  including for conversion (section 4).
```

:::tip[Example]
```json
{ "properties": { "createdAt": { "$ref": "https://lingodata.dev/estype/defs/0.1#/$defs/date" } } }
```
:::

:::caution[Keywords next to `$ref`]
All keywords of a schema object apply together, including those next to `$ref`. Adding `"type": "string"` beside a `$ref` to a definition rejects the ECSON form. To narrow the plain form (for example with `minimum`), write `estype` and the declared schema and compile, instead of using `$ref`.
:::
