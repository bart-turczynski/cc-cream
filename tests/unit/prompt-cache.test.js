import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../plugin/src/config.js';
import { buildSegments, render } from '../../plugin/src/render.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.join(here, '..', '..', 'plugin', 'src', 'cc-cream.js');

const NOW = 1779830760000;
const NOW_S = NOW / 1000;
const ANCHOR_MS = NOW - 2 * 60000; // the inferred path: the cache window reset 2 minutes ago
const ENV = { CC_CREAM_TZ: 'America/Los_Angeles' };
const SUBSCRIBER = { rate_limits: { five_hour: { used_percentage: 10 } } };

const configWith = (cfg) => loadConfig(cfg ? JSON.stringify(cfg) : null);
const segsOf = (data, { cfg = null, env = ENV, anchorMs = ANCHOR_MS } = {}) =>
  buildSegments(data, configWith(cfg), env, NOW, null, anchorMs).segs;

// Inferred TTL, the fallback path. prompt_cache absent: today's inference runs unchanged.
test('CREAM-ainbtfvx: without prompt_cache a subscriber counts down from 60 by the anchor', () => {
  assert.deepEqual(segsOf(SUBSCRIBER).ttl, { text: 'ttl:58', color: 'green' });
});

test('CREAM-ainbtfvx: without prompt_cache FORCE_PROMPT_CACHING_5M pins 5 minutes', () => {
  const env = { ...ENV, FORCE_PROMPT_CACHING_5M: '1' };
  assert.deepEqual(segsOf(SUBSCRIBER, { env }).ttl, { text: 'ttl:3', color: 'green' });
});

test('CREAM-ainbtfvx: without prompt_cache the ttl config pin steers the window', () => {
  assert.deepEqual(segsOf(SUBSCRIBER, { cfg: { ttl: 5 } }).ttl, { text: 'ttl:3', color: 'green' });
  assert.deepEqual(segsOf({}, { cfg: { ttl: 60 } }).ttl, { text: 'ttl:58', color: 'green' });
});

test('CREAM-ainbtfvx: without prompt_cache and without an anchor ttl hides', () => {
  assert.equal(segsOf(SUBSCRIBER, { anchorMs: null }).ttl, null);
});

// prompt_cache present: it is the TTL source, and its expires_at drives the countdown.
const warm = (over = {}) => ({ warm: true, caching_observed: true, ttl: '5m', expires_at: NOW_S + 420, ...over });
const withPc = (pc, base = SUBSCRIBER) => ({ ...base, prompt_cache: pc });

test('CREAM-ainbtfvx: a warm prompt_cache 7 minutes from expiry with ttl 5m renders ttl:7 green', () => {
  assert.deepEqual(segsOf(withPc(warm())).ttl, { text: 'ttl:7', color: 'green' });
});

test('CREAM-ainbtfvx: the same expiry with ttl 1h renders ttl:7 banded against 60', () => {
  // 53 of 60 minutes gone is past the red bound of 80%.
  assert.deepEqual(segsOf(withPc(warm({ ttl: '1h' }))).ttl, { text: 'ttl:7', color: 'red' });
  // 30 minutes left of 60 is half gone: amber.
  assert.deepEqual(segsOf(withPc(warm({ ttl: '1h', expires_at: NOW_S + 1800 }))).ttl, { text: 'ttl:30', color: 'amber' });
});

test('CREAM-ainbtfvx: remaining minutes round up', () => {
  assert.equal(segsOf(withPc(warm({ expires_at: NOW_S + 61 }))).ttl.text, 'ttl:2');
  assert.equal(segsOf(withPc(warm({ expires_at: NOW_S + 1 }))).ttl.text, 'ttl:1');
});

test('CREAM-ainbtfvx: an unknown prompt_cache ttl bands against the inferred window', () => {
  // A subscriber infers 60: 7 left of 60 is red. An API user infers 5: green.
  assert.deepEqual(segsOf(withPc(warm({ ttl: '10m' }))).ttl, { text: 'ttl:7', color: 'red' });
  assert.deepEqual(segsOf(withPc(warm({ ttl: '10m' }), {})).ttl, { text: 'ttl:7', color: 'green' });
});

test('CREAM-ainbtfvx: prompt_cache wins over FORCE_PROMPT_CACHING_5M and the ttl pin', () => {
  const data = withPc(warm({ ttl: '1h', expires_at: NOW_S + 1800 }));
  const expected = { text: 'ttl:30', color: 'amber' };
  assert.deepEqual(segsOf(data, { env: { ...ENV, FORCE_PROMPT_CACHING_5M: '1' } }).ttl, expected);
  assert.deepEqual(segsOf(data, { cfg: { ttl: 5 } }).ttl, expected);
});

test('CREAM-ainbtfvx: prompt_cache needs no anchor', () => {
  assert.deepEqual(segsOf(withPc(warm()), { anchorMs: null }).ttl, { text: 'ttl:7', color: 'green' });
});

test('CREAM-ainbtfvx: a cold cache reads ttl:cold uncolored once caching was observed', () => {
  assert.deepEqual(segsOf(withPc(warm({ warm: false, expires_at: null }))).ttl, { text: 'ttl:cold', color: null });
  assert.deepEqual(segsOf(withPc(warm({ expires_at: null }))).ttl, { text: 'ttl:cold', color: null });
  assert.deepEqual(segsOf(withPc(warm({ expires_at: NOW_S - 30 }))).ttl, { text: 'ttl:cold', color: null });
  assert.deepEqual(segsOf(withPc(warm({ expires_at: NOW_S }))).ttl, { text: 'ttl:cold', color: null });
});

test('CREAM-ainbtfvx: a cold cache hides ttl before caching was observed', () => {
  assert.equal(segsOf(withPc(warm({ warm: false, expires_at: null, caching_observed: false }))).ttl, null);
  assert.equal(segsOf(withPc(warm({ warm: false, expires_at: null, caching_observed: 'yes' }))).ttl, null);
});

test('CREAM-ainbtfvx: warm false reads cold even with expires_at still ahead', () => {
  const cold = { warm: false, caching_observed: true, ttl: '5m', expires_at: NOW_S + 300 };
  assert.deepEqual(segsOf(withPc(cold)).ttl, { text: 'ttl:cold', color: null });
  assert.equal(segsOf(withPc({ ...cold, caching_observed: false })).ttl, null);
});

test('CREAM-ainbtfvx: an expires_at more than 65 minutes ahead falls back to the inferred countdown', () => {
  const inferred = { text: 'ttl:58', color: 'green' };
  for (const expires_at of [NOW + 420000, 1e300, NOW_S + 86400, NOW_S + 3901]) {
    assert.deepEqual(segsOf(withPc(warm({ expires_at }))).ttl, inferred, String(expires_at));
  }
});

test('CREAM-ainbtfvx: an expires_at exactly 65 minutes ahead still counts down', () => {
  assert.equal(segsOf(withPc(warm({ ttl: '1h', expires_at: NOW_S + 3900 }))).ttl.text, 'ttl:65');
});

test('CREAM-ainbtfvx: a malformed prompt_cache falls back to the inferred countdown', () => {
  const inferred = { text: 'ttl:58', color: 'green' };
  for (const pc of ['warm', [warm()], null, 7, warm({ warm: 'yes' }), warm({ expires_at: String(NOW_S + 420) }), {}]) {
    assert.deepEqual(segsOf(withPc(pc)).ttl, inferred, JSON.stringify(pc));
  }
});

// miss: the last cache miss and its cause.
const MISS_2M = { last_miss_at: NOW_S - 120, last_miss_cause: { causes: ['tools_changed'], tools_added: 2, tools_removed: 0 } };

test('CREAM-ainbtfvx: a miss 2 minutes ago renders its cause red', () => {
  assert.deepEqual(segsOf(withPc(MISS_2M)).miss, { text: 'miss:tools_changed', color: 'red' });
});

test('CREAM-ainbtfvx: two causes join with +', () => {
  const pc = { ...MISS_2M, last_miss_cause: { causes: ['tools_changed', 'system_prompt_changed'], system_char_delta: 40 } };
  assert.deepEqual(segsOf(withPc(pc)).miss, { text: 'miss:tools_changed+system_prompt_changed', color: 'red' });
});

test('CREAM-ainbtfvx: a recent miss with a null cause renders miss:?', () => {
  assert.deepEqual(segsOf(withPc({ ...MISS_2M, last_miss_cause: null })).miss, { text: 'miss:?', color: 'red' });
});

test('CREAM-ainbtfvx: a miss 10 minutes ago renders nothing, until miss.window covers it', () => {
  const pc = { ...MISS_2M, last_miss_at: NOW_S - 600 };
  assert.equal(segsOf(withPc(pc)).miss, null);
  assert.deepEqual(segsOf(withPc(pc), { cfg: { segments: { miss: { window: 15 } } } }).miss, { text: 'miss:tools_changed', color: 'red' });
});

test('CREAM-ainbtfvx: a miss exactly at the window edge still shows', () => {
  assert.equal(segsOf(withPc({ ...MISS_2M, last_miss_at: NOW_S - 300 })).miss.text, 'miss:tools_changed');
  assert.equal(segsOf(withPc({ ...MISS_2M, last_miss_at: NOW_S - 301 })).miss, null);
});

test('CREAM-ainbtfvx: a bad miss.window keeps the 5-minute default', () => {
  for (const window of [0, -5, '15']) {
    const cfg = configWith({ segments: { miss: { window } } });
    assert.equal(cfg.segments.miss.window, 5, JSON.stringify(window));
  }
});

test('CREAM-ainbtfvx: miss hides without prompt_cache or without a miss', () => {
  assert.equal(segsOf(SUBSCRIBER).miss, null);
  assert.equal(segsOf(withPc(warm({ last_miss_at: null, last_miss_cause: null }))).miss, null);
});

test('CREAM-ainbtfvx: malformed miss fields hide miss, never crash', () => {
  const cases = [
    'miss',
    [MISS_2M],
    null,
    { ...MISS_2M, last_miss_at: String(NOW_S - 120) },
    { ...MISS_2M, last_miss_at: NOW - 120000 }, // milliseconds: reads as far future
    { ...MISS_2M, last_miss_at: NOW_S + 120 }, // future
    { ...MISS_2M, last_miss_cause: undefined },
    { ...MISS_2M, last_miss_cause: 'tools_changed' },
    { ...MISS_2M, last_miss_cause: ['tools_changed'] },
    { ...MISS_2M, last_miss_cause: { causes: 'tools_changed' } },
    { ...MISS_2M, last_miss_cause: { causes: [] } },
    { ...MISS_2M, last_miss_cause: { causes: ['tools_changed', 3] } },
    { ...MISS_2M, last_miss_cause: { causes: [''] } },
    { ...MISS_2M, last_miss_cause: {} },
  ];
  for (const pc of cases) {
    assert.equal(segsOf(withPc(pc)).miss, null, JSON.stringify(pc));
  }
});

test('CREAM-ainbtfvx: miss draws in row 1 main zone right after ttl', () => {
  const data = withPc({ ...warm(), ...MISS_2M }, { cost: { total_cost_usd: 0.5 } });
  const out = render(data, configWith(null), ENV, NOW, null, ANCHOR_MS);
  assert.equal(out.replace(/\x1b\[[0-9;]*m/g, ''), 'ttl:7 | miss:tools_changed | ~$0.50');
});

// Live Claude Code 2.1.336 captures (test-owned copies of fixtures/subscriber-2.1.336*.golden.json).
// `now` is injected relative to each capture's own timestamps; no anchor, so prompt_cache alone
// drives ttl.
const INPUT_DIR = path.join(here, '..', 'support', 'render-input');
const live = (name) => JSON.parse(fs.readFileSync(path.join(INPUT_DIR, `${name}.json`), 'utf8'));
const liveSegs = (data, nowMs) => buildSegments(data, configWith(null), ENV, nowMs, null, null).segs;

test('CREAM-ucklgwxv: the live warm capture counts down to expires_at banded against its 1h ttl', () => {
  const data = live('subscriber-2.1.336');
  const expiresMs = data.prompt_cache.expires_at * 1000;
  // 45 of 60 left: green. 25 of 60 left (58% gone): amber. 7 of 60 left: red. A 5m band would
  // read all three green.
  assert.deepEqual(liveSegs(data, expiresMs - 45 * 60000).ttl, { text: 'ttl:45', color: 'green' });
  assert.deepEqual(liveSegs(data, expiresMs - 25 * 60000).ttl, { text: 'ttl:25', color: 'amber' });
  assert.deepEqual(liveSegs(data, expiresMs - 7 * 60000).ttl, { text: 'ttl:7', color: 'red' });
  assert.deepEqual(liveSegs(data, expiresMs + 1000).ttl, { text: 'ttl:cold', color: null });
  assert.equal(liveSegs(data, expiresMs - 45 * 60000).miss, null);
});

test('CREAM-ucklgwxv: the live miss capture renders miss:? within the window', () => {
  const data = live('subscriber-2.1.336-miss');
  const missMs = data.prompt_cache.last_miss_at * 1000;
  assert.deepEqual(liveSegs(data, missMs + 2 * 60000).miss, { text: 'miss:?', color: 'red' });
  assert.equal(liveSegs(data, missMs + 10 * 60000).miss, null);
});

// Debug log: the first line names the resolved TTL and its anchor.
function runDebug(data) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cream-pc-'));
  fs.mkdirSync(path.join(home, '.claude'));
  const log = path.join(home, 'debug.log');
  const env = {
    ...process.env,
    HOME: home,
    FORCE_PROMPT_CACHING_5M: '',
    ENABLE_PROMPT_CACHING_1H: '',
    CC_CREAM_NOW: String(NOW),
    CC_CREAM_TZ: '',
    CC_CREAM_DEBUG: '1',
    CC_CREAM_DEBUG_LOG: log,
  };
  try {
    const res = spawnSync(process.execPath, [ENGINE], { input: JSON.stringify(data), env, encoding: 'utf8' });
    const first = fs.readFileSync(log, 'utf8').split('\n')[0];
    return { status: res.status, first };
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

test('CREAM-ainbtfvx: the debug line names the inferred TTL source', () => {
  const { status, first } = runDebug(SUBSCRIBER);
  assert.equal(status, 0);
  assert.match(first, / ttlMin=60 ttlAnchor=none ttlSource=inferred ttlBand=inferred$/);
});

test('CREAM-ainbtfvx: the debug line names prompt_cache as the TTL source', () => {
  const { status, first } = runDebug(withPc(warm()));
  assert.equal(status, 0);
  assert.match(first, / ttlMin=5 ttlAnchor=none ttlSource=prompt_cache ttlBand=prompt_cache$/);
});

test('CREAM-ainbtfvx: the debug line names an inferred band under an unknown prompt_cache ttl', () => {
  const { status, first } = runDebug(withPc(warm({ ttl: '10m' })));
  assert.equal(status, 0);
  assert.match(first, / ttlMin=60 ttlAnchor=none ttlSource=prompt_cache ttlBand=inferred$/);
});

test('CREAM-ainbtfvx: the debug line names inferred for a rejected prompt_cache countdown', () => {
  const { status, first } = runDebug(withPc(warm({ expires_at: NOW_S + 86400 })));
  assert.equal(status, 0);
  assert.match(first, / ttlMin=60 ttlAnchor=none ttlSource=inferred ttlBand=inferred$/);
});

test('CREAM-ainbtfvx: the engine exits 0 on malformed prompt_cache', () => {
  for (const pc of ['x', [1], null, { warm: 'yes', last_miss_at: 'soon', last_miss_cause: { causes: 5 } }]) {
    assert.equal(runDebug(withPc(pc)).status, 0, JSON.stringify(pc));
  }
});
