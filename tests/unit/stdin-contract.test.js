// What the golden fixtures record about Claude Code's context_window fields. Ported from
// features/00-verify-stdin-fields.feature, whose wording assumed used_percentage =
// total_input_tokens / context_window_size: true before 2.1.336, no longer since.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(FIXTURES, `${name}.golden.json`), 'utf8'));

const PRE_2_1_336 = ['subscriber', 'subscriber-200k'];
const LIVE_2_1_336 = ['subscriber-2.1.336', 'subscriber-2.1.336-miss'];
const fullPct = (cw) => (cw.total_input_tokens / cw.context_window_size) * 100;

test('CREAM-ucklgwxv: total_input_tokens is the input-only current_usage sum in every fixture', () => {
  for (const name of [...PRE_2_1_336, ...LIVE_2_1_336]) {
    const cw = fixture(name).context_window;
    const u = cw.current_usage;
    const sum = u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens;
    assert.equal(cw.total_input_tokens, sum, name);
  }
});

test('CREAM-ucklgwxv: before 2.1.336 used_percentage tracked total_input_tokens / context_window_size', () => {
  for (const name of PRE_2_1_336) {
    const cw = fixture(name).context_window;
    assert.ok(Math.abs(fullPct(cw) - cw.used_percentage) <= 1, `${name}: ${fullPct(cw)} vs ${cw.used_percentage}`);
  }
  assert.equal(fixture('subscriber-200k').context_window.context_window_size, 200000);
});

test('CREAM-ucklgwxv: since 2.1.336 used_percentage counts against a smaller window than context_window_size', () => {
  for (const name of LIVE_2_1_336) {
    const data = fixture(name);
    const cw = data.context_window;
    assert.equal(data.version, '2.1.336', name);
    assert.equal(cw.used_percentage, 10, name);
    assert.equal(Math.round(fullPct(cw)), 4, name);
  }
});
