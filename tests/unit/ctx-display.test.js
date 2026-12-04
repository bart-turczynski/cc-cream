// The ctx segment's shown % and color under each `basis` / `display` pair, on stdin
// shaped like the Claude Code 2.1.336 contract: `used_percentage` counts against the
// auto-compact window, so it differs from total_input_tokens / context_window_size.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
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

test('CREAM-lhbsbdur: --check-config and --set accept display "full"', () => {
  assert.deepEqual(checkConfig(ctxCfg({ display: 'full' })), []);
  assert.deepEqual(normalizeConfigField('ctx.display', 'full'), { ok: true, value: 'full' });
  assert.equal(loadConfig(JSON.stringify(ctxCfg({ display: 'full' }))).segments.ctx.display, 'full');
});

test('CREAM-lhbsbdur: display "full" shows total/size and still colors on the window basis', () => {
  assert.deepEqual(ctx(cw(), ctxCfg({ display: 'full' })), { text: 'ctx:16% [160k]', color: 'orange' });
});

test('CREAM-lhbsbdur: display "full" with basis "ceiling" colors on the ceiling', () => {
  assert.deepEqual(ctx(cw(), ctxCfg({ basis: 'ceiling', ceiling: 200000, display: 'full' })),
    { text: 'ctx:16% [160k]', color: 'red' });
});

test('CREAM-lhbsbdur: display "full" rounds total*100/size', () => {
  // 1234 / 200000 = 0.617% -> 1; 101000 / 200000 = 50.5% -> 51.
  assert.equal(ctx(cw({ total_input_tokens: 1234, context_window_size: 200000 }), ctxCfg({ display: 'full' })).text, 'ctx:1% [1k]');
  assert.equal(ctx(cw({ total_input_tokens: 101000, context_window_size: 200000 }), ctxCfg({ display: 'full' })).text, 'ctx:51% [101k]');
});

test('CREAM-lhbsbdur: display "full" falls back to used_percentage when the ratio is unavailable', () => {
  const full = ctxCfg({ display: 'full' });
  assert.deepEqual(ctx(cw({ context_window_size: 0 }), full), { text: 'ctx:40% [160k]', color: 'orange' });
  assert.deepEqual(ctx(cw({ context_window_size: undefined }), full), { text: 'ctx:40% [160k]', color: 'orange' });
  assert.deepEqual(ctx(cw({ context_window_size: '1000000' }), full), { text: 'ctx:40% [160k]', color: 'orange' });
  assert.deepEqual(ctx(cw({ context_window_size: -1 }), full), { text: 'ctx:40% [160k]', color: 'orange' });
  assert.deepEqual(ctx(cw({ total_input_tokens: undefined }), full), { text: 'ctx:40%', color: 'orange' });
});

test('CREAM-lhbsbdur: display "full" falls back to used_percentage when total_input_tokens is not positive', () => {
  const full = ctxCfg({ display: 'full' });
  // The bracket follows magnitudeTokens, which this test leaves alone; only the % is pinned.
  for (const total of [0, -5]) {
    const seg = ctx(cw({ total_input_tokens: total }), full);
    assert.match(seg.text, /^ctx:40%( |$)/);
    assert.equal(seg.color, 'orange');
  }
});

test('CREAM-lhbsbdur: display "full" never uses the current_usage magnitude fallback', () => {
  const usage = { input_tokens: 100000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  assert.deepEqual(ctx(cw({ total_input_tokens: undefined, current_usage: usage }), ctxCfg({ display: 'full' })),
    { text: 'ctx:40% [100k]', color: 'orange' });
});

test('CREAM-lhbsbdur: display "full" hides ctx when used_percentage is missing', () => {
  assert.equal(ctx(cw({ used_percentage: undefined }), ctxCfg({ display: 'full' })), null);
});

test('CREAM-lhbsbdur: display "full" honours percentage remaining', () => {
  assert.deepEqual(ctx(cw(), ctxCfg({ display: 'full' }, { percentage: 'remaining' })), { text: 'ctx:84% [160k]', color: 'orange' });
});

test('CREAM-lhbsbdur: ctx hides without a numeric used_percentage', () => {
  assert.equal(ctx(cw({ used_percentage: undefined })), null);
  assert.equal(ctx(cw({ used_percentage: null })), null);
});

test('CREAM-lhbsbdur: percentage remaining flips the default ctx figure', () => {
  assert.deepEqual(ctx(cw(), { percentage: 'remaining' }), { text: 'ctx:60% [160k]', color: 'orange' });
});

// A live Claude Code 2.1.336 capture (test-owned copy of fixtures/subscriber-2.1.336.golden.json):
// used_percentage 10 against the auto-compact window, 41394 / 1000000 ≈ 4% of the full window.
const INPUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'support', 'render-input');
const LIVE = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'subscriber-2.1.336.json'), 'utf8'));

test('CREAM-ucklgwxv: on a live 2.1.336 input display "window" shows used_percentage', () => {
  assert.deepEqual(ctx(LIVE.context_window), { text: 'ctx:10% [41k]', color: 'green' });
  assert.deepEqual(ctx(LIVE.context_window, ctxCfg({ display: 'window' })), { text: 'ctx:10% [41k]', color: 'green' });
});

test('CREAM-ucklgwxv: on a live 2.1.336 input display "full" shows total/size', () => {
  assert.deepEqual(ctx(LIVE.context_window, ctxCfg({ display: 'full' })), { text: 'ctx:4% [41k]', color: 'green' });
});
