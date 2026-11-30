import { toPointer, type Path } from './json.ts';

/**
 * Error codes: the rule codes of the spec (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`,
 * `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`, `COMPILE_NO_DEFAULT`, `CONVERT_FAIL`)
 * and implementation codes (`SCHEMA_INVALID`, `REF_UNRESOLVED`,
 * `CONVERT_UNSUPPORTED`). The first four are the failures of
 * `COMPILE_INVALID_ESTYPE`; `CONVERT_UNSUPPORTED` is the failure of
 * `CONFORMANCE_UNSUPPORTED`.
 */
export type EstypeErrorCode =
  | 'ESTYPE_KEYWORD'
  | 'ESTYPE_EXCLUDED'
  | 'ESTYPE_SUBSCHEMA'
  | 'ESTYPE_CONFLICT'
  | 'COMPILE_NO_DEFAULT'
  | 'CONVERT_FAIL'
  | 'SCHEMA_INVALID'
  | 'REF_UNRESOLVED'
  | 'CONVERT_UNSUPPORTED';

/** Categories of the common vector format (ECSON conformance/README.md). */
export type EstypeErrorCategory = 'malformed' | 'unsupported';

const CATEGORY: Record<EstypeErrorCode, EstypeErrorCategory> = {
  ESTYPE_KEYWORD: 'malformed',
  ESTYPE_EXCLUDED: 'malformed',
  ESTYPE_SUBSCHEMA: 'malformed',
  ESTYPE_CONFLICT: 'malformed',
  COMPILE_NO_DEFAULT: 'unsupported',
  CONVERT_FAIL: 'malformed',
  SCHEMA_INVALID: 'malformed',
  REF_UNRESOLVED: 'unsupported',
  CONVERT_UNSUPPORTED: 'unsupported',
};

export interface EstypeErrorOptions {
  /** Path of the subschema (schema errors) or of the value (conversion errors). */
  path?: Path;
  /** For `CONVERT_FAIL` raised by ECSON validation: the ECSON rule of the expected form (for example `TYPE_BIGINT`). */
  rule?: string;
  cause?: unknown;
}

/** Every failure of the ESType packages. */
export class EstypeError extends Error {
  readonly code: EstypeErrorCode;
  readonly category: EstypeErrorCategory;
  readonly path: Path;
  readonly rule: string | undefined;

  constructor(code: EstypeErrorCode, message: string, options: EstypeErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'EstypeError';
    this.code = code;
    this.category = CATEGORY[code];
    this.path = Object.freeze([...(options.path ?? [])]);
    this.rule = options.rule;
  }

  /** `path` as a JSON Pointer (RFC 6901), the form `CONVERT_PATH_POINTER` recommends (`""` for the root). */
  get pointer(): string {
    return toPointer(this.path);
  }
}
