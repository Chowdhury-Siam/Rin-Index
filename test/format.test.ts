import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytes, date, duration } from '../ui/src/lib/format';

test('unavailable or malformed Drive metadata stays readable without crashing the view', () => {
  for (const size of [undefined, null, '', -1, NaN, Infinity, 'unknown']) assert.equal(bytes(size), '–');
  assert.equal(bytes(0), '0 B');
  assert.equal(bytes(16 * 1024 * 1024), '16 MiB');
  for (const value of [undefined, '', 'not-a-date']) assert.equal(date(value), '–');
  assert.notEqual(date('2026-11-26T12:00:00Z'), '–');
  for (const value of [-1, NaN, Infinity]) assert.equal(duration(value), '–');
  assert.equal(duration(61), '1m 1s');
});
