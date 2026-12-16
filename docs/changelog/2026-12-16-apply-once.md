# 2026-12-16: apply each subschema once

On behalf of the author's coordinator, after the triage of the security review (branch `fix/security-contract`, not pushed).

- **Decision:** new rule `CONVERT_APPLY_ONCE` (MUST): in one conversion, each subschema applies at most once to the value at a given path. The spec goes to 0.2.0, with section 6 "Changes".
- **Changed results:** `allOf` of A with A, where A branches on the value's type, gave `CONVERT_FAIL`. It now converts as A alone. Four new vectors cover the rule.
- **Implementation:** the converter keeps the subschemas applied per path. This replaces the cycle guard and the memory of `walk` results of 66579eb, so a diamond of `allOf`/`$ref` is linear in all cases.
- **Ajv plugin:** `validateAndConvert` lets Ajv decide `anyOf`, `oneOf`, `if` and `contains` under a relative `$id` and for a key with a fragment (finding F-8cfd022644). Before, it fell back to the approximate check.
- **Versions:** `@estype/core` and `@estype/ajv` 0.3.0. The CRUD specs that cite `^0.1.0` need `^0.2.0`.
