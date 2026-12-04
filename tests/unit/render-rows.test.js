import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../plugin/src/config.js';
import { DEFAULTS, ROW1_ZONES } from '../../plugin/src/defaults.js';
import { buildSegments, render } from '../../plugin/src/render.js';

// The reset label past one day ("Sat 12:00") is formatted in the host's local zone.
process.env.TZ = 'America/Los_Angeles';

// Test-owned copies of fixtures/*.golden.json. Read from here, never from fixtures/:
// a fixture refresh must not move these pins.
const here = path.dirname(fileURLToPath(import.meta.url));
const INPUT_DIR = path.join(here, '..', 'support', 'render-input');
const NOW = 1779830760000; // 2h14m before the subscriber fixture's 5h window resets
const ENV = { CC_CREAM_TZ: 'America/Los_Angeles' };
const TTL_ANCHOR_MS = NOW - 120000;
// The 7d reset is more than a day out, so its label carries a weekday that countdown() takes
// from the host locale (pl_PL gives "sob." for Saturday). The pin calls the same formatter
// under the TZ above, so it holds in any locale; the rest of the label stays literal.
const SEVEN_DAY_RESET_MS = 1780167600 * 1000;
const weekdayOf = (ms) => new Date(ms).toLocaleDateString(undefined, { weekday: 'short' });

const loadInput = (name) => JSON.parse(fs.readFileSync(path.join(INPUT_DIR, `${name}.json`), 'utf8'));
const renderDefault = (data) => render(data, loadConfig(null), ENV, NOW, null, TTL_ANCHOR_MS);

test('CREAM-atjplfed: default bar for the subscriber fixture is pinned', () => {
  assert.equal(renderDefault(loadInput('subscriber')), [
    '\x1b[32mctx:3% [30k]\x1b[0m | cache:55% | write:28% | \x1b[32mttl:58\x1b[0m | ∿ api:0% | in:30k | out:452 | ~$0.10',
    `5h:22% ↺ 2h14m | 7d:36% ↺ ${weekdayOf(SEVEN_DAY_RESET_MS)} 12:00`,
    'Opus 4.7 (1M context) | think:on | effort:xhigh | example session',
  ].join('\n'));
});

test('CREAM-atjplfed: default bar for the 200k subscriber fixture is pinned', () => {
  assert.equal(renderDefault(loadInput('subscriber-200k')), [
    '\x1b[32mctx:15% [31k]\x1b[0m | cache:38% | write:62% | \x1b[32mttl:58\x1b[0m | ∿ api:3% | in:31k | out:0 | ~$0.00',
    `5h:21% ↺ 21h14m | 7d:43% ↺ ${weekdayOf(SEVEN_DAY_RESET_MS)} 12:00`,
    'Sonnet 4.6 | think:on | effort:high | example session',
  ].join('\n'));
});

// The live Claude Code 2.1.336 captures carry prompt_cache, so ttl runs off expires_at and
// needs no anchor. Each `now` sits 2 minutes after the capture's last API call (expires_at
// less the 1h ttl); the 7d reset is then under a day out, so its label is locale-free.
const renderLive = (name) => {
  const data = loadInput(name);
  const now = (data.prompt_cache.expires_at - 3600 + 120) * 1000;
  return render(data, loadConfig(null), ENV, now, null, null);
};

test('CREAM-ucklgwxv: default bar for the live 2.1.336 warm capture is pinned', () => {
  assert.equal(renderLive('subscriber-2.1.336'), [
    '\x1b[32mctx:10% [41k]\x1b[0m | cache:53% | write:47% | \x1b[32mttl:58\x1b[0m | ∿ api:2% | in:41k | out:51 | ~$0.16',
    '7d:58% ↺ 12h35m | \x1b[33mpeak until 11:00\x1b[0m',
    'Haiku 5.5 | think:on | effort:medium | example session',
  ].join('\n'));
});

test('CREAM-ucklgwxv: default bar for the live 2.1.336 miss capture is pinned', () => {
  assert.equal(renderLive('subscriber-2.1.336-miss'), [
    '\x1b[32mctx:10% [42k]\x1b[0m | cache:0% | write:100% | \x1b[32mttl:58\x1b[0m | \x1b[31mmiss:?\x1b[0m | ∿ api:2% | in:42k | out:3 | ~$0.17',
    '7d:58% ↺ 12h33m | \x1b[33mpeak until 11:00\x1b[0m',
    'Haiku 5.5 | think:on | effort:medium | example session',
  ].join('\n'));
});

// Row placement. A segment set to row 1, 2 or 3 must draw on that row. PEAK_NOW is a
// Wednesday 07:00 Pacific, inside the peak window; burn gets a sample two points down
// one minute earlier.
const PEAK_NOW = Date.parse('2026-12-02T15:00:00Z');
const PEAK_TTL_ANCHOR_MS = PEAK_NOW - 120000;
const PREV_SESSION = { five_hour_pct: 20, ts: PEAK_NOW - 60000 };
const ZONED_OFF = Object.fromEntries(ROW1_ZONES.flat().map((id) => [id, { on: false }]));

const configWith = (segments) => loadConfig(JSON.stringify({ segments }));
const renderAt = (cfg, data = loadInput('subscriber')) =>
  render(data, cfg, ENV, PEAK_NOW, PREV_SESSION, PEAK_TTL_ANCHOR_MS);
const textOf = (cfg, id, data = loadInput('subscriber')) =>
  buildSegments(data, cfg, ENV, PEAK_NOW, PREV_SESSION, PEAK_TTL_ANCHOR_MS).segs[id]?.text;
const plain = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

// The subscriber input has no prompt_cache, so `miss` renders from a copy carrying a
// miss two minutes before PEAK_NOW.
const INPUT_FOR = {
  miss: () => ({
    ...loadInput('subscriber'),
    prompt_cache: { last_miss_at: PEAK_NOW / 1000 - 120, last_miss_cause: { causes: ['tools_changed'] } },
  }),
};

for (const id of Object.keys(DEFAULTS.segments)) {
  test(`CREAM-atjplfed: ${id} renders on whichever row it is set to`, () => {
    const data = INPUT_FOR[id]?.() ?? loadInput('subscriber');
    for (const row of [1, 2, 3]) {
      const cfg = configWith({ [id]: { row } });
      const text = textOf(cfg, id, data);
      assert.ok(text, `${id} has no text for the subscriber fixture`);
      const hits = renderAt(cfg, data).split('\n').flatMap((line, i) => (line.includes(text) ? [i] : []));
      assert.deepEqual(hits, [row - 1], `${id} set to row ${row}`);
    }
  });
}

test('CREAM-atjplfed: an unzoned row-1 segment ties by config order inside zone 1', () => {
  // effort and thinking tie with cache at order 3; the tie keeps zone 1's list order.
  const cfg = configWith({ effort: { row: 1, order: 3 }, thinking: { row: 1, order: 3 } });
  const [row1] = renderAt(cfg).split('\n');
  assert.equal(plain(row1), 'ctx:3% [30k] | cache:55% | effort:xhigh | think:on | write:28% | ttl:58 | ∿ api:0% | in:30k | out:452 | ~$0.10', row1);
});

test('CREAM-atjplfed: a lone unzoned row-1 segment draws with no stray separator', () => {
  const cfg = configWith({ ...ZONED_OFF, model: { row: 1 } });
  const lines = renderAt(cfg).split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], textOf(cfg, 'model'));
});

test('CREAM-atjplfed: an unzoned row-1 segment with no data leaves no empty row 1', () => {
  const data = loadInput('subscriber');
  delete data.model;
  const cfg = configWith({ ...ZONED_OFF, model: { row: 1 } });
  const lines = renderAt(cfg, data).split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('5h:'), lines[0]);
});
