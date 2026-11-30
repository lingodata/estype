import { EcsonError, UnknownTag, decode as ecsonDecode, encode as ecsonEncode, type JsonValue } from '@ecson/core';
import { EstypeError, isObject, tagOf, type Path } from '@estype/core';

/** What the conversion needs from an ECSON codec; `createCodec()` of `@ecson/core` fits. */
export interface EcsonCodec {
  /** Host value to ECSON tree. */
  encode(value: unknown): JsonValue;
  /** ECSON tree to host value; fails with `TYPEDEF_VALIDATE` on malformed forms. */
  decode(tree: JsonValue): unknown;
}

/** Default codec: the core type set of `@ecson/core`. */
export const defaultCodec: EcsonCodec = { encode: ecsonEncode, decode: ecsonDecode };

export interface ConvertValueOptions {
  /** ECSON codec that knows the types to convert (default: `@ecson/core`, core type set). */
  codec?: EcsonCodec;
  /** Path of the value, for errors. */
  path?: Path;
}

/** True for JSON values: `null`, booleans, numbers, strings, arrays and plain objects. */
export function isJsonValue(value: unknown): boolean {
  if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') return true;
  if (Array.isArray(value)) return true;
  if (typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** True when `value` is the ECSON form of `type`: an object whose only key is the tag of the type. */
export function isEcsonForm(value: unknown, type: string): boolean {
  if (!isObject(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === tagOf(type);
}

const EXPANDED_YEAR = /^[+-]\d{6}-/;
const REGEXP_LITERAL = /^\/([\s\S]*)\/([a-z]*)$/;

const fail = (type: string, message: string, path: Path, extra: { rule?: string; cause?: unknown } = {}): never => {
  throw new EstypeError('CONVERT_FAIL', `cannot convert to ${type}: ${message}`, { path, ...extra });
};

/**
 * Serialized form of the tag of `type` (ECSON) for a value in plain JSON form
 * (ECSON section 5.3). The plain forms that differ from the serialized form
 * are mapped back; any other value is taken as the serialized form, which
 * ECSON validates (`TYPEDEF_VALIDATE`).
 */
function serializedForm(type: string, value: unknown, path: Path): unknown {
  switch (type) {
    case 'date':
      if (typeof value === 'string' && EXPANDED_YEAR.test(value)) {
        // Expanded years (outside 0000 to 9999) travel as epoch in ECSON.
        const time = Date.parse(value);
        return Number.isNaN(time) ? fail(type, `invalid date ${JSON.stringify(value)}`, path) : time;
      }
      return typeof value === 'string' || typeof value === 'number' ? value : fail(type, 'expected an RFC 3339 string or epoch milliseconds', path);
    case 'bigint':
      if (typeof value === 'number') return Number.isInteger(value) ? BigInt(value).toString() : fail(type, `${value} is not an integer`, path);
      return typeof value === 'string' ? value : fail(type, 'expected an integer', path);
    case 'regexp':
      if (typeof value === 'string') {
        const m = REGEXP_LITERAL.exec(value);
        return m ? { source: m[1], flags: m[2] } : fail(type, `expected /source/flags, got ${JSON.stringify(value)}`, path);
      }
      return value;
    case 'bytes':
      return typeof value === 'string' ? { type: 'Uint8Array', data: value } : value;
    case 'binary':
      return typeof value === 'string' ? { base64: value, subType: '00' } : value;
    default:
      return value;
  }
}

/**
 * Decodes the tree of a typed value. `form` says where the tree came from: the
 * input value in the ECSON form, or the serialized form made from the plain
 * JSON form. A malformed ECSON form is an ECSON error at the path of the value
 * (`CONVERT_MALFORMED_ECSON`: `TYPEDEF_VALIDATE`; the path inside the form is
 * in `cause.path`, `CONVERT_MALFORMED_DETAIL`); a plain form that ECSON
 * rejects is `CONVERT_FAIL` (`CONVERT_PLAIN_READ`).
 */
function decode(codec: EcsonCodec, type: string, tree: JsonValue, path: Path, form: 'ecson' | 'plain'): unknown {
  let native: unknown;
  try {
    native = codec.decode(tree);
  } catch (error) {
    if (error instanceof EcsonError) {
      // A codec that fails on unknown tags (ECSON `UNKNOWN_ERROR_MODE`) does not
      // know the type itself when the failure is at the root of the tree.
      if (error.code === 'UNKNOWN_ERROR_MODE' && error.path.length === 0) unsupported(type, path, error);
      if (form === 'ecson') {
        throw new EcsonError(error.code, `malformed ECSON form of ${type} (${error.message})`, { path: [...path], ...(error.rule === undefined ? {} : { rule: error.rule }), cause: error });
      }
      fail(type, error.message, path, { rule: error.rule ?? error.code, cause: error });
    }
    throw error;
  }
  if (native instanceof UnknownTag) unsupported(type, path);
  return native;
}

/** `CONFORMANCE_UNSUPPORTED`: the codec does not know the type; the value is never left as it is. */
const unsupported = (type: string, path: Path, cause?: unknown): never => {
  throw new EstypeError('CONVERT_UNSUPPORTED', `the ECSON codec does not know ${tagOf(type)}: pass a codec with its type set`, { path, cause });
};

/**
 * `CONVERT_FAIL` for a native value of another type: the codec must encode it
 * as the ECSON form of `type`. An unknown tag of `type` means the codec does
 * not know the type (`CONVERT_UNSUPPORTED`, as in `decode`).
 */
function checkNative(codec: EcsonCodec, type: string, value: unknown, path: Path): unknown {
  const tag = tagOf(type);
  if (value instanceof UnknownTag) {
    if (value.tag === tag) unsupported(type, path);
    return fail(type, `got an unknown tag ${value.tag}`, path);
  }
  let tree: JsonValue;
  try {
    tree = codec.encode(value);
  } catch (error) {
    return fail(type, (error as Error).message, path, { cause: error });
  }
  if (isEcsonForm(tree, type)) return value;
  const got = isObject(tree) && Object.keys(tree).length === 1 ? (Object.keys(tree)[0] as string) : 'a value that is not a typed value';
  return fail(type, `got a native value of another type (${got})`, path);
}

/**
 * Converts one value to the native value of an ES type (spec section 4). The
 * form is decided by the value alone, so each field of a document may come in
 * either form (`CONVERT_FORM_PER_FIELD`):
 *
 * - the ECSON form (`{ "$date": ... }`) is decoded by the codec
 *   (`CONVERT_ECSON_WITH_SCHEMA`); a malformed one fails with the ECSON error
 *   (`EcsonError`, `TYPEDEF_VALIDATE`) at `options.path`
 *   (`CONVERT_MALFORMED_ECSON`);
 * - the plain JSON form is mapped to the serialized form of the tag, its
 *   keys escaped, and decoded by the codec (`CONVERT_PLAIN_READ`), so
 *   ECSON validates it; a value already in the serialized form stays as it
 *   is (`CONVERT_ACCEPTED_FORMS`). A `symbol` becomes a new symbol outside the
 *   global registry, `bytes` a `Uint8Array` and `binary` gets the subtype
 *   `00` (`CONVERT_PLAIN_LOSS`);
 * - `null` is returned as it is;
 * - a value that is not JSON (already native, for example read by an ECSON
 *   decoder) is returned as it is when it is a native of the type, that is,
 *   when the codec encodes it with the tag of the type; a native of another
 *   type fails (`CONVERT_FAIL`).
 *
 * Throws `CONVERT_FAIL` with `options.path` when the value cannot be
 * converted, `EcsonError` for a malformed ECSON form, and `CONVERT_UNSUPPORTED`
 * when the codec does not know the tag (an `UnknownTag`, or ECSON
 * `UNKNOWN_ERROR_MODE` at the root of the tree): `CONFORMANCE_UNSUPPORTED`.
 */
export function convertValue(type: string, value: unknown, options: ConvertValueOptions = {}): unknown {
  const codec = options.codec ?? defaultCodec;
  const path = options.path ?? [];
  if (value === null) return value;
  if (!isJsonValue(value)) return checkNative(codec, type, value, path);
  if (isEcsonForm(value, type)) return decode(codec, type, value as JsonValue, path, 'ecson');
  if (type === 'number') {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') fail(type, 'expected a number', path);
  }
  const form = serializedForm(type, value, path);
  let tree: JsonValue;
  try {
    // encode escapes "$" keys of plain objects and turns native members
    // (converted by nested schemas) into typed values.
    tree = codec.encode(form);
  } catch (error) {
    return fail(type, (error as Error).message, path, { cause: error });
  }
  return decode(codec, type, Object.fromEntries([[tagOf(type), tree]]) as JsonValue, path, 'plain');
}
