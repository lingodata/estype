---
spec: estype
section: "5"
title: Conformance and references
reviewed: 2026-11-30
---

# 5. Conformance and references

## 5.1 Conformance

| Level | Requirements |
|---|---|
| **Compiler** | Sections 1, 2 and 3: validates `estype` values, compiles schemas and recognizes references to the definitions document (`DEFS_EQUIVALENT`) |
| **Converter** | Compiler, plus section 4 |

```yaml rule
code: CONFORMANCE_DECLARE
requirement: MUST
text: >
  An implementation MUST state which conformance level it meets and which
  ES types it supports.
```

```yaml rule
code: CONFORMANCE_UNSUPPORTED
requirement: MUST
text: >
  An implementation MUST fail, and MUST NOT ignore `estype`, for a schema
  or value with an ES type that it does not support.
```

## 5.2 Normative references

- [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174): requirement level key words (BCP 14)
- [JSON Schema 2020-12: Core](https://json-schema.org/draft/2020-12/json-schema-core) and [Validation](https://json-schema.org/draft/2020-12/json-schema-validation)
- [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339): date and time formats (`date-time`, `date`, `time`, `duration`)
- [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901): JSON Pointer
- [ECSON](https://github.com/lingodata/ecson) `0.2.x`: tags, type sets, plain JSON form (ECSON section 5.3) and tag namespaces (ECSON section 6)
- [Semantic Versioning 2.0.0](https://semver.org/)

## 5.3 Informative references

- [Ajv](https://ajv.js.org/): custom keywords, strict mode and schema compilation (section 2)
- [Protocol Buffers `jstype`](https://github.com/protocolbuffers/protobuf/blob/main/src/google/protobuf/descriptor.proto): a field option with a similar name and a different meaning (how 64-bit integers map to JavaScript numbers or strings)
