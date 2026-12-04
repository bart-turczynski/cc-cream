import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../plugin/src/config.js';
import { buildSegments } from '../../plugin/src/render.js';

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

// Today prompt_cache is ignored: the countdown still runs from the anchor.
test('CREAM-ainbtfvx: a warm prompt_cache does not move the countdown yet', () => {
  const data = { ...SUBSCRIBER, prompt_cache: { warm: true, caching_observed: true, ttl: '5m', expires_at: NOW_S + 420 } };
  assert.deepEqual(segsOf(data).ttl, { text: 'ttl:58', color: 'green' });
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
  const res = spawnSync(process.execPath, [ENGINE], { input: JSON.stringify(data), env, encoding: 'utf8' });
  const first = fs.readFileSync(log, 'utf8').split('\n')[0];
  fs.rmSync(home, { recursive: true, force: true });
  return { status: res.status, first };
}

test('CREAM-ainbtfvx: the debug line names ttlMin and ttlAnchor', () => {
  const { status, first } = runDebug(SUBSCRIBER);
  assert.equal(status, 0);
  assert.match(first, / ttlMin=60 ttlAnchor=none$/);
});
