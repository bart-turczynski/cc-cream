// The ctx segment's shown % and color under each `basis` / `display` pair, on stdin
// shaped like the Claude Code 2.1.336 contract: `used_percentage` counts against the
// auto-compact window, so it differs from total_input_tokens / context_window_size.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkConfig, loadConfig, normalizeConfigField } from '../../plugin/src/config.js';
import { renderSegments } from '../../plugin/src/segments.js';

const NOW = Date.parse('2026-12-04T12:00:00Z');

// 160k tokens: 40% of a ~400k auto-compact window, 16% of the 1M full window, 80% of
// the default 200k ceiling.
const cw = (over = {}) => ({
  used_percentage: 40,
  remaining_percentage: 60,
  total_input_tokens: 160000,
  context_window_size: 1000000,
  ...over,
});

function ctx(contextWindow, config = null) {
  const cfg = loadConfig(config == null ? null : JSON.stringify(config));
  return renderSegments({ context_window: contextWindow }, cfg, null, NOW).ctx;
}

const ctxCfg = (fields, top = {}) => ({ ...top, segments: { ctx: fields } });

test('CREAM-lhbsbdur: default config shows used_percentage and colors on it', () => {
  assert.deepEqual(ctx(cw()), { text: 'ctx:40% [160k]', color: 'orange' });
});

test('CREAM-lhbsbdur: 0.5.x configs render as before', () => {
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'window' })), { text: 'ctx:40% [160k]', color: 'orange' });
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'window', display: 'basis' })), { text: 'ctx:40% [160k]', color: 'orange' });
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'window', display: 'window' })), { text: 'ctx:40% [160k]', color: 'orange' });
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'ceiling' })), { text: 'ctx:80% [160k]', color: 'red' });
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'ceiling', display: 'basis' })), { text: 'ctx:80% [160k]', color: 'red' });
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'ceiling', display: 'window' })), { text: 'ctx:40% [160k]', color: 'red' });
});

test('CREAM-lhbsbdur: an unknown display value falls back to the default', () => {
  assert.equal(loadConfig(JSON.stringify(ctxCfg({ display: 'bogus' }))).segments.ctx.display, 'basis');
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'ceiling', display: 'bogus' })), { text: 'ctx:80% [160k]', color: 'red' });
});

test('CREAM-lhbsbdur: --check-config and --set still reject an unknown display value', () => {
  assert.deepEqual(checkConfig(ctxCfg({ display: 'bogus' })), ['out-of-domain value for "ctx.display": "bogus"']);
  assert.equal(normalizeConfigField('ctx.display', 'bogus').ok, false);
  assert.deepEqual(checkConfig(ctxCfg({ display: 'window' })), []);
});

test('CREAM-lhbsbdur: ctx hides without a numeric used_percentage', () => {
  assert.equal(ctx(cw({ used_percentage: undefined })), null);
  assert.equal(ctx(cw({ used_percentage: null })), null);
});

test('CREAM-lhbsbdur: percentage remaining flips the default ctx figure', () => {
  assert.deepEqual(ctx(cw(), { percentage: 'remaining' }), { text: 'ctx:60% [160k]', color: 'orange' });
});
