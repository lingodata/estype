---
spec: estype
section: "1"
title: Vocabulary
reviewed: 2026-11-30
---

# 1. Vocabulary

```yaml rule
code: ESTYPE_KEYWORD
requirement: MUST
text: >
  The value of the `estype` keyword MUST be a string naming one ES type:
  the tag, without the leading `$`, of a type of the ECSON core type set,
  of an official ECSON extension type set, or of an application type with
  a namespace (ECSON section 6). For an application type, `$` followed by
  the value MUST follow ECSON `TAG_GRAMMAR`.
```

```yaml rule
code: ESTYPE_EXCLUDED
requirement: MUST NOT
text: >
  `estype` MUST NOT be `undefined`, `minKey`, `maxKey` or `class`.
```

:::note[Rationale]
The plain JSON form of `undefined`, `minKey` and `maxKey` is `null` or an omitted member (ECSON section 5.3), and `null` is never converted (`CONVERT_NULL`), so these types could not be read from the plain JSON form. `class` is not a type: it is the generic form of application classes (ECSON section 5.4).
:::

:::tip[Example]
Valid values: `date`, `bigint`, `map`, `plaindate`, `error`, `oid`, `rel`, `acme.money`. Not valid: `acme.` and `a..b` (the tags `$acme.` and `$a..b` break `TAG_GRAMMAR`).
:::

```yaml rule
code: ESTYPE_VOCABULARY_URI
requirement: MUST
text: >
  The vocabulary MUST be identified by the URI
  `https://lingodata.dev/estype/vocab/0.1`, declared with `$vocabulary` in
  meta-schemas that include it.
```

```yaml rule
code: ESTYPE_META_SCHEMA_URI
requirement: MUST
text: >
  The meta-schema of the vocabulary MUST be identified by the URI
  `https://lingodata.dev/estype/meta/0.1`.
```

```yaml rule
code: ESTYPE_DIALECT_URI
requirement: MUST
text: >
  The dialect that adds this vocabulary to JSON Schema 2020-12 MUST be
  identified by the URI `https://lingodata.dev/estype/schema/0.1`.
```

```yaml rule
code: ESTYPE_DIALECT_VOCABULARY
requirement: MUST
text: >
  The meta-schema of the dialect MUST declare the vocabulary in
  `$vocabulary` with the value `false`.
```

:::note
A schema may declare the dialect in `$schema`. With `false`, a validator that does not know the vocabulary still processes schemas of the dialect, and treats `estype` as an annotation ([JSON Schema Core, section 8.1.2](https://json-schema.org/draft/2020-12/json-schema-core#section-8.1.2)); with `true`, it would refuse them.
:::

:::caution[Provisional]
The vocabulary, meta-schema and dialect URIs and the URI of the definitions document (section 3) are provisional until the publication domain of the LingoData family is defined. This version does not yet specify the content of the meta-schema and dialect documents, beyond the rules of this section.
:::

```yaml rule
code: ESTYPE_SUBSCHEMA
requirement: MUST NOT
text: >
  A schema object that has `estype` MUST NOT also have a `$ref` whose
  target, directly or through further `$ref`, has `estype`.
```

```yaml rule
code: ESTYPE_CONFLICT
requirement: MUST NOT
text: >
  Two subschemas that apply to the same value MUST NOT have different
  `estype` values. The subschemas that apply to the same value as a
  subschema S are S itself and those reached from S through entries of
  `allOf` and through `$ref`, repeatedly and in any combination. The
  branches of `anyOf`, `oneOf` and `not` are not among them.
```

:::tip[Example]
`{ "allOf": [{ "estype": "date" }, { "estype": "bigint" }] }` and `{ "estype": "date", "allOf": [{ "$ref": "#/$defs/n" }], "$defs": { "n": { "estype": "bigint" } } }` break the rule. `{ "anyOf": [{ "estype": "date" }, { "estype": "bigint" }] }` does not: its branches are alternatives.
:::

:::note
`estype` is a keyword of a schema object. JSON Schema recommends that implementations treat unknown keywords as annotations ([JSON Schema Core, section 6.5](https://json-schema.org/draft/2020-12/json-schema-core#section-6.5)). A generic validator that does not know ESType, including one that reads the dialect meta-schema (`ESTYPE_DIALECT_VOCABULARY`), validates only the declared schema; compiling the schema (section 2) makes it accept the ECSON form too.
:::
