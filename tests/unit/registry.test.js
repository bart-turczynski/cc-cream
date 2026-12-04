import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, ROW1_ZONES } from '../../plugin/src/defaults.js';
import { renderSegments } from '../../plugin/src/segments.js';

// A literal copy of DEFAULTS and ROW1_ZONES as they stood before the segment registry.
// Key order is part of the contract: render.js breaks `order` ties by it, mergeConfig
// walks it, and `--show all` lists segments in it.
const EXPECTED_DEFAULTS = {
  numbers: 'compact',
  ttl: 'auto',
  percentage: 'consumed',
  segments: {
    model: { on: true, row: 3, order: 0.5 },
    ctx: { on: true, row: 1, order: 2, amber: 30, orange: 40, red: 50, basis: 'window', ceiling: 200000, display: 'basis' },
    cache: { on: true, row: 1, order: 3, drop: 20, drop_recover: 80 },
    ttl: { on: true, row: 1, order: 4, amber: 50, red: 80 },
    miss: { on: true, row: 1, order: 4.5, window: 5 },
    cost: { on: true, row: 1, order: 5 },
    '5h': { on: true, row: 2, order: 1, amber: 75, red: 90 },
    '7d': { on: true, row: 2, order: 2, amber: 75, red: 90 },
    peak: { on: true, row: 2, order: 3, start: 5, end: 11, lead: 60 },
    burn: { on: true, row: 2, order: 1.5 },
    effort: { on: true, row: 3, order: 0.7 },
    thinking: { on: true, row: 3, order: 0.6 },
    api_ratio: { on: true, row: 1, order: 6 },
    session_name: { on: true, row: 3, order: 1 },
    write: { on: true, row: 1, order: 3.5 },
    tokens_in: { on: true, row: 1, order: 7 },
    tokens_out: { on: true, row: 1, order: 8 },
  },
};
const EXPECTED_ROW1_ZONES = [['ctx', 'cache', 'write', 'ttl', 'miss', 'api_ratio', 'tokens_in', 'tokens_out'], ['cost']];

test('CREAM-pvxvmznr: DEFAULTS keeps its values and key order', () => {
  assert.deepEqual(DEFAULTS, EXPECTED_DEFAULTS);
  assert.deepEqual(Object.keys(DEFAULTS), Object.keys(EXPECTED_DEFAULTS));
  assert.deepEqual(Object.keys(DEFAULTS.segments), Object.keys(EXPECTED_DEFAULTS.segments));
  assert.equal(JSON.stringify(DEFAULTS), JSON.stringify(EXPECTED_DEFAULTS));
});

test('CREAM-pvxvmznr: ROW1_ZONES keeps its zones and their order', () => {
  assert.equal(JSON.stringify(ROW1_ZONES), JSON.stringify(EXPECTED_ROW1_ZONES));
});

test('CREAM-pvxvmznr: renderSegments returns exactly the registered segment ids', () => {
  const segs = renderSegments({}, DEFAULTS, 5, 0);
  assert.deepEqual(Object.keys(segs).sort(), Object.keys(DEFAULTS.segments).sort());
});
