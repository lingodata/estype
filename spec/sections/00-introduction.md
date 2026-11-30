---
spec: estype
section: "0"
title: Introduction
reviewed: 2026-11-30
---

# 0. Introduction

ESType is a [JSON Schema](https://json-schema.org/draft/2020-12/json-schema-core) vocabulary that states the JavaScript (ECMAScript) type of a value. It is part of the **LingoData** family of specifications for data interoperability.

JSON Schema describes JSON documents, and JSON has no dates, big integers, sets, maps or binary data. The same date can travel as a plain JSON string or as an [ECSON](https://github.com/lingodata/ecson) typed value (`{ "$date": "..." }`). With ESType, a schema declares the type of the value once, accepts both forms, and lets libraries convert the value to the native type. ESType is unrelated to the `jstype` option of Protocol Buffers (section 5.3).

:::tip[Example]
```json
{ "type": "string", "format": "date-time", "estype": "date" }
```
accepts, once compiled (section 2), `"2026-11-13T10:00:00.000Z"` and `{ "$date": "2026-11-13T10:00:00.000Z" }`, and a library that reads it with the schema produces a `Date`.
:::

## 0.1 Conventions

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT", "SHOULD", "SHOULD NOT", "RECOMMENDED", "NOT RECOMMENDED", "MAY", and "OPTIONAL" in this document are to be interpreted as described in BCP 14 ([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119), [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174)) when, and only when, they appear in all capitals, as shown here.

## 0.2 Terminology

- **ES type**: a type that ECSON serializes and that `estype` can name (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`), identified by its ECSON tag without `$` (for example `date` for `$date`).
- **ECSON form**: the typed value that ECSON uses to represent the value (ECSON section 1).
- **Plain JSON form**: the JSON value of a value without ECSON (ECSON section 5.3).
- **Native value**: the value in the native type of the host language (for example a JavaScript `Date`).
- **Declared schema**: the keywords of a subschema other than `estype`, as written by the author of the schema.
- **ECSON branch**, **plain branch** and **exclusion schema**: the parts of a compiled subschema (`COMPILE_ECSON_BRANCH`, `COMPILE_PLAIN_BRANCH`).
- **Default plain schema**: the schema of the table in section 2.1 used for the plain branch when the declared schema has no keyword other than those of `COMPILE_OUTSIDE_KEYWORDS` (`COMPILE_PLAIN_BRANCH`).
- **Compiled subschema**: the result of compiling a subschema with `estype` (`COMPILE_REWRITE`).
- **Converter**: an implementation that meets the Converter level (section 5.1).
- **Path** of a value: the location of the value in the document, from its root.

## 0.3 Versioning

```yaml rule
code: SPEC_SEMVER
requirement: MUST
text: >
  This specification MUST be versioned independently of the other
  specifications of the LingoData family, following
  [Semantic Versioning 2.0.0](https://semver.org/).
```

:::note
While this specification is in a `0.x` version, any release may contain incompatible changes, as allowed by Semantic Versioning.
:::
