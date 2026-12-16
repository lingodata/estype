---
spec: estype
section: "6"
title: Changes
---

# 6. Changes

This section is informative. It lists, by rule code, what each version changed from the previous one. Rules added in a version carry `since` with that version.

## 6.1 Version 0.2.0

Changes from 0.1.0, the version published on 2026-11-30.

**Added**

- `CONVERT_APPLY_ONCE`: in one conversion, each subschema applies at most once to the value at a given path. Before, a subschema reached twice for the same path was applied again to the value it had already converted. Its conditional applicators were decided again on that value. So `{ "allOf": [{ "$ref": "#/$defs/A" }, { "$ref": "#/$defs/A" }] }` could fail where `A` alone converts. A chain of repeated subschemas also took time exponential in its length.
