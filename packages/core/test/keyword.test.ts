import { assert, harness } from '../../../test-support/harness.ts';
import { ES_TYPES, EstypeError, checkEstype, isEstype } from '../src/index.ts';

const { describe, test } = harness(import.meta.url);

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof EstypeError) return error.code;
    throw error;
  }
  return undefined;
}

describe('checkEstype', () => {
  test('ESTYPE_KEYWORD: every type of the table of section 2.1 is valid', () => {
    for (const t of ES_TYPES) assert.equal(code(() => checkEstype(t)), undefined, t);
    assert.equal(ES_TYPES.length, 22);
  });

  test('ESTYPE_KEYWORD: examples of the spec', () => {
    for (const t of ['date', 'bigint', 'map', 'plaindate', 'error', 'oid', 'rel', 'acme.money']) assert.ok(isEstype(t), t);
  });

  test('ESTYPE_KEYWORD: application types need a namespace', () => {
    assert.ok(isEstype('acme.money'));
    assert.ok(isEstype('com.acme.money'));
    assert.equal(code(() => checkEstype('money')), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype('.money')), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype('acme.')), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype('acme..money')), 'ESTYPE_KEYWORD');
  });

  test('ESTYPE_KEYWORD: no leading $, strings only', () => {
    assert.equal(code(() => checkEstype('$date')), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype('$acme.money')), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype('')), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype(1)), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype(['date'])), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype(null)), 'ESTYPE_KEYWORD');
    assert.equal(code(() => checkEstype('Date')), 'ESTYPE_KEYWORD');
  });

  test('ESTYPE_EXCLUDED: undefined, minKey, maxKey, class', () => {
    for (const t of ['undefined', 'minKey', 'maxKey', 'class']) assert.equal(code(() => checkEstype(t)), 'ESTYPE_EXCLUDED', t);
  });

  test('errors carry category and path', () => {
    try {
      checkEstype('class', ['properties', 'a']);
      assert.fail('expected error');
    } catch (error) {
      assert.ok(error instanceof EstypeError);
      assert.equal(error.category, 'malformed');
      assert.deepEqual(error.path, ['properties', 'a']);
    }
  });
});
