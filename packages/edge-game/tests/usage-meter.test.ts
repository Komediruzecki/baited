import assert from 'node:assert/strict';
import test from 'node:test';
import { meterUsage } from '../src/usage-meter.js';

const HOUR = 3_600_000;
const at = (value: string) => Date.parse(value);

test('connected time adds up per live channel between checkpoints', () => {
  const start = at('2027-01-10T10:00:00Z');
  const first = meterUsage(undefined, 2, start);
  assert.deepEqual(first, { month: '2027-01', ms: 0, since: start, live: 2 });
  const later = meterUsage(first, 1, start + HOUR);
  assert.equal(later!.ms, 2 * HOUR); assert.equal(later!.live, 1);
  assert.equal(meterUsage(later, 0, start + 3 * HOUR)!.ms, 4 * HOUR);
});

test('a new month starts at zero and keeps counting a stream that crosses it', () => {
  const evening = meterUsage(undefined, 1, at('2027-01-31T22:00:00Z'));
  assert.deepEqual(meterUsage(evening, 1, at('2027-02-01T00:04:00Z')), { month: '2027-02', ms: 4 * 60_000, since: at('2027-02-01T00:04:00Z'), live: 1 });
  const quiet = meterUsage(meterUsage(evening, 0, at('2027-01-31T23:00:00Z')), 0, at('2027-03-02T00:00:00Z'));
  assert.equal(quiet!.month, '2027-03'); assert.equal(quiet!.ms, 0);
});

test('nothing live leaves the stored value alone, and a clock step back never subtracts', () => {
  assert.equal(meterUsage(undefined, 0, at('2027-01-10T10:00:00Z')), undefined);
  const idle = { month: '2027-01', ms: HOUR, since: at('2027-01-10T10:00:00Z'), live: 0 };
  assert.equal(meterUsage(idle, 0, at('2027-01-11T10:00:00Z')), idle);
  assert.equal(meterUsage({ ...idle, live: 3 }, 3, at('2027-01-10T09:00:00Z'))!.ms, HOUR);
});

test('the same number of live channels keeps the stored value, so a save writes nothing for it', () => {
  const start = at('2027-01-10T10:00:00Z'); const live = meterUsage(undefined, 2, start)!;
  assert.equal(meterUsage(live, 2, start + HOUR), live);
  assert.equal(meterUsage(live, 0, start + 2 * HOUR)!.ms, 4 * HOUR);
});
