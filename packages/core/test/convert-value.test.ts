import { EcsonError, OpaqueTemporal, UnknownTag, createCodec, defineType } from '@ecson/core';
import { EstypeError } from '@estype/core';
import { assert, harness } from '../../../test-support/harness.ts';
import { convertValue } from '../src/convert/index.ts';

const { describe, test } = harness(import.meta.url);

function fail(fn: () => unknown): EstypeError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EstypeError) return e;
    throw e;
  }
  throw new Error('expected EstypeError');
}

function ecsonFail(fn: () => unknown): EcsonError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EcsonError) return e;
    throw e;
  }
  throw new Error('expected EcsonError');
}

const iso = '2024-01-15T00:00:00.000Z';

describe('convertValue: ECSON form', () => {
  test('CONVERT_ECSON_WITH_SCHEMA: typed value with the tag of the type', () => {
    assert.deepEqual(convertValue('date', { $date: iso }), new Date(iso));
    assert.equal(convertValue('bigint', { $bigint: '42' }), 42n);
    assert.ok(Number.isNaN(convertValue('number', { $number: 'NaN' })));
    assert.deepEqual(convertValue('set', { $set: [1, { $date: iso }] }), new Set([1, new Date(iso)]));
  });

  test('CONVERT_MALFORMED_ECSON: malformed serialized form is TYPEDEF_VALIDATE at the path of the value', () => {
    const e = ecsonFail(() => convertValue('bigint', { $bigint: '1.5' }, { path: ['total'] }));
    assert.equal(e.code, 'TYPEDEF_VALIDATE');
    assert.equal(e.category, 'malformed');
    assert.equal(e.rule, 'TYPE_BIGINT');
    assert.deepEqual(e.path, ['total']);
    // The path inside the form stays in the cause.
    assert.ok(e.cause instanceof EcsonError);
    assert.deepEqual((e.cause as EcsonError).path, ['$bigint']);
    const inner = ecsonFail(() => convertValue('set', { $set: [{ $date: 'bad' }] }, { path: ['days', 0] }));
    assert.deepEqual(inner.path, ['days', 0]);
    assert.deepEqual((inner.cause as EcsonError).path, ['$set', 0, '$date']);
  });

  test('CONVERT_MALFORMED_ECSON: the plain form that ECSON rejects stays CONVERT_FAIL', () => {
    const e = fail(() => convertValue('bigint', '1.5', { path: ['total'] }));
    assert.equal(e.code, 'CONVERT_FAIL');
    assert.deepEqual(e.path, ['total']);
  });
});

describe('convertValue: plain JSON form (CONVERT_PLAIN_READ)', () => {
  test('date: RFC 3339 string, expanded year, epoch', () => {
    assert.deepEqual(convertValue('date', iso), new Date(iso));
    assert.deepEqual(convertValue('date', '2024-01-15T00:00:00+03:00'), new Date('2024-01-14T21:00:00.000Z'));
    assert.equal((convertValue('date', '+275760-09-13T00:00:00.000Z') as Date).getTime(), 8.64e15);
    assert.equal((convertValue('date', 0) as Date).getTime(), 0);
    assert.equal(fail(() => convertValue('date', 'not a date')).code, 'CONVERT_FAIL');
    assert.equal(fail(() => convertValue('date', true)).code, 'CONVERT_FAIL');
  });

  test('bigint: integer number or decimal string', () => {
    assert.equal(convertValue('bigint', 42), 42n);
    assert.equal(convertValue('bigint', -7), -7n);
    assert.equal(convertValue('bigint', '9007199254740993'), 9007199254740993n);
    assert.equal(fail(() => convertValue('bigint', 1.5)).code, 'CONVERT_FAIL');
    assert.equal(fail(() => convertValue('bigint', '01')).code, 'CONVERT_FAIL');
  });

  test('number: numbers stay, special strings become special numbers', () => {
    assert.equal(convertValue('number', 3.5), 3.5);
    assert.equal(convertValue('number', 'Infinity'), Infinity);
    assert.ok(Object.is(convertValue('number', '-0'), -0));
    assert.equal(fail(() => convertValue('number', 'abc')).code, 'CONVERT_FAIL');
  });

  test('regexp, symbol', () => {
    const re = convertValue('regexp', '/^a\\/b/gi') as RegExp;
    assert.ok(re instanceof RegExp);
    assert.equal(re.source, '^a\\/b');
    assert.equal(re.flags, 'gi');
    assert.equal(fail(() => convertValue('regexp', 'abc')).code, 'CONVERT_FAIL');
    const sym = convertValue('symbol', 'id') as symbol;
    assert.equal(typeof sym, 'symbol');
    assert.equal(sym.description, 'id');
  });

  test('set and map: arrays, members stay plain', () => {
    assert.deepEqual(convertValue('set', [1, 'a', { $x: 1 }]), new Set([1, 'a', { $x: 1 }]));
    assert.deepEqual(convertValue('map', [['a', 1], [{ $k: 1 }, 2]]), new Map<unknown, number>([['a', 1], [{ $k: 1 }, 2]]));
    assert.equal(fail(() => convertValue('map', [['a']])).code, 'CONVERT_FAIL');
    assert.equal(fail(() => convertValue('set', 'a')).code, 'CONVERT_FAIL');
  });

  test('bytes: Base64 becomes Uint8Array', () => {
    assert.deepEqual(convertValue('bytes', 'AAE='), new Uint8Array([0, 1]));
    assert.equal(fail(() => convertValue('bytes', '***')).code, 'CONVERT_FAIL');
  });

  test('Temporal types', () => {
    const d = convertValue('plaindate', '2024-01-15');
    if (d instanceof OpaqueTemporal) assert.deepEqual([d.kind, d.value], ['PlainDate', '2024-01-15']);
    else assert.equal(String(d), '2024-01-15');
    assert.equal(fail(() => convertValue('plaindate', '2024-13-45')).code, 'CONVERT_FAIL');
    assert.equal(String(convertValue('duration', 'P1D')), 'P1D');
  });

  test('null and native values of the type pass unchanged', () => {
    assert.equal(convertValue('date', null), null);
    const d = new Date(0);
    assert.equal(convertValue('date', d), d);
    assert.equal(convertValue('bigint', 5n), 5n);
    const s = new Set([1]);
    assert.equal(convertValue('set', s), s);
  });

  test('CONVERT_FAIL: native value of another type', () => {
    assert.equal(fail(() => convertValue('date', 5n)).code, 'CONVERT_FAIL');
    assert.equal(fail(() => convertValue('instant', new Date(0))).code, 'CONVERT_FAIL');
    assert.equal(fail(() => convertValue('set', new Map())).code, 'CONVERT_FAIL');
    assert.equal(fail(() => convertValue('date', new UnknownTag('$acme.x', 1))).code, 'CONVERT_FAIL');
    // A class instance that is not a known type encodes as a plain object.
    assert.equal(fail(() => convertValue('date', new (class P { x = 1; })())).code, 'CONVERT_FAIL');
    assert.deepEqual(fail(() => convertValue('date', 5n, { path: ['a', 0] })).path, ['a', 0]);
  });

  test('CONVERT_UNSUPPORTED: unknown tag of the type', () => {
    assert.equal(fail(() => convertValue('oid', new UnknownTag('$oid', 'x'))).code, 'CONVERT_UNSUPPORTED');
  });

  test('CONVERT_UNSUPPORTED: types the codec does not know', () => {
    const e = fail(() => convertValue('oid', '507f1f77bcf86cd799439011'));
    assert.equal(e.code, 'CONVERT_UNSUPPORTED');
    assert.equal(fail(() => convertValue('acme.money', { amount: '1', currency: 'BRL' })).code, 'CONVERT_UNSUPPORTED');
  });

  test('CONFORMANCE_UNSUPPORTED: a codec that fails on unknown tags', () => {
    const codec = createCodec({ unknownTags: 'error' });
    let e = fail(() => convertValue('oid', '507f1f77bcf86cd799439011', { codec, path: ['id'] }));
    assert.equal(e.code, 'CONVERT_UNSUPPORTED');
    assert.equal(e.category, 'unsupported');
    assert.deepEqual(e.path, ['id']);
    assert.ok(e.cause instanceof EcsonError);
    e = fail(() => convertValue('oid', { $oid: '507f1f77bcf86cd799439011' }, { codec }));
    assert.equal(e.code, 'CONVERT_UNSUPPORTED');
  });

  test('CONVERT_PLAIN_LOSS: symbol outside the registry, bytes as Uint8Array, binary with subtype 00', () => {
    const sym = convertValue('symbol', 'id') as symbol;
    assert.equal(sym.description, 'id');
    assert.equal(Symbol.keyFor(sym), undefined);
    assert.notEqual(convertValue('symbol', 'id'), sym);
    const bytes = convertValue('bytes', 'AAE=');
    assert.equal(Object.getPrototypeOf(bytes), Uint8Array.prototype);
  });

  test('CONVERT_MALFORMED_DETAIL: the path inside the ECSON form is in cause.path', () => {
    const e = ecsonFail(() => convertValue('set', { $set: [1, { $bigint: 'zz' }] }, { path: ['v'] }));
    assert.deepEqual(e.path, ['v']);
    assert.deepEqual((e.cause as EcsonError).path, ['$set', 1, '$bigint']);
  });

  test('application types through a codec, plain keys with $ are kept', () => {
    class Money {
      readonly amount: string;
      readonly currency: string;
      readonly extra: unknown;
      constructor(amount: string, currency: string, extra: unknown) {
        this.amount = amount;
        this.currency = currency;
        this.extra = extra;
      }
    }
    const money = defineType<Money>({
      tag: '$acme.money',
      is: (v) => v instanceof Money,
      serialize: (m, ctx) => ({ amount: m.amount, currency: m.currency, extra: ctx.encode(m.extra) }),
      deserialize(form, ctx) {
        if (form === null || typeof form !== 'object' || Array.isArray(form) || typeof form.amount !== 'string' || typeof form.currency !== 'string') {
          return ctx.malformed('needs amount and currency');
        }
        return new Money(form.amount, form.currency, ctx.decode(form.extra ?? null));
      },
    });
    const codec = createCodec({ types: [money] });
    const plain = convertValue('acme.money', { amount: '9.90', currency: 'BRL', extra: { $ref: 1 } }, { codec }) as Money;
    assert.ok(plain instanceof Money);
    assert.deepEqual(plain.extra, { $ref: 1 });
    const ecson = convertValue('acme.money', { '$acme.money': { amount: '1', currency: 'USD', extra: { $$ref: 2 } } }, { codec }) as Money;
    assert.deepEqual(ecson.extra, { $ref: 2 });
    assert.equal(fail(() => convertValue('acme.money', { amount: 1 }, { codec })).code, 'CONVERT_FAIL');
  });
});
