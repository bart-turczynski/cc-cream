import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../plugin/src/config.js';
import { render } from '../../plugin/src/render.js';

// The reset label past one day ("Sat 12:00") is formatted in the host's local zone.
process.env.TZ = 'America/Los_Angeles';

// Test-owned copies of fixtures/*.golden.json. Read from here, never from fixtures/:
// a fixture refresh must not move these pins.
const here = path.dirname(fileURLToPath(import.meta.url));
const INPUT_DIR = path.join(here, '..', 'support', 'render-input');
const NOW = 1779830760000; // 2h14m before the subscriber fixture's 5h window resets
const ENV = { CC_CREAM_TZ: 'America/Los_Angeles' };
const TTL_ANCHOR_MS = NOW - 120000;

const loadInput = (name) => JSON.parse(fs.readFileSync(path.join(INPUT_DIR, `${name}.json`), 'utf8'));
const renderDefault = (data) => render(data, loadConfig(null), ENV, NOW, null, TTL_ANCHOR_MS);

test('CREAM-atjplfed: default bar for the subscriber fixture is pinned', () => {
  assert.equal(renderDefault(loadInput('subscriber')), [
    '\x1b[32mctx:3% [30k]\x1b[0m | cache:55% | write:28% | \x1b[32mttl:58\x1b[0m | ∿ api:0% | in:30k | out:452 | ~$0.10',
    '5h:22% ↺ 2h14m | 7d:36% ↺ Sat 12:00',
    'Opus 4.7 (1M context) | think:on | effort:xhigh | example session',
  ].join('\n'));
});

test('CREAM-atjplfed: default bar for the 200k subscriber fixture is pinned', () => {
  assert.equal(renderDefault(loadInput('subscriber-200k')), [
    '\x1b[32mctx:15% [31k]\x1b[0m | cache:38% | write:62% | \x1b[32mttl:58\x1b[0m | ∿ api:3% | in:31k | out:0 | ~$0.00',
    '5h:21% ↺ 21h14m | 7d:43% ↺ Sat 12:00',
    'Sonnet 4.6 | think:on | effort:high | example session',
  ].join('\n'));
});
