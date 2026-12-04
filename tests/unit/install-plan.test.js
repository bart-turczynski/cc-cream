// install.js plan() and planUninstall(): what the statusLine refreshInterval becomes.
// A fresh install writes the 60-second default; a cc-cream line with an invalid
// value is rewritten to it; a foreign line replaced with consent gets it too; and
// uninstall removes the whole statusLine. The kept-value rules sit further down.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { plan, planUninstall, statusLineCommand } from '../../plugin/src/install.js';

const NODE = '/usr/local/bin/node';
const EP = '/home/tester/.claude/plugins/cache/cc-cream/src/cc-cream.js';
const OLD_EP = '/home/tester/.claude/plugins/cache/cc-cream/0.4.0/src/cc-cream.js';
const CMD = statusLineCommand(NODE, EP);
const OLD_CMD = statusLineCommand(NODE, OLD_EP);
const opts = { entrypoint: EP, nodePath: NODE };

describe('plan() refreshInterval', () => {
  test('CREAM-aajpfnaw: a fresh install writes refreshInterval 60', () => {
    const r = plan({}, opts);
    assert.equal(r.changed, true);
    assert.equal(r.settings.statusLine.command, CMD);
    assert.equal(r.settings.statusLine.refreshInterval, 60);
  });

  for (const kept of [1, 1.5, 15]) {
    test(`CREAM-aajpfnaw: a cc-cream line already on the current command keeps refreshInterval ${kept} (no change)`, () => {
      const existing = { type: 'command', command: CMD, refreshInterval: kept };
      const r = plan({ statusLine: existing }, opts);
      assert.equal(r.changed, false);
      assert.equal(r.settings.statusLine.refreshInterval, kept);
    });
  }

  test('CREAM-aajpfnaw: a cc-cream line with refreshInterval 15 keeps 15 when re-pinned to a new entrypoint', () => {
    const existing = { type: 'command', command: OLD_CMD, refreshInterval: 15 };
    const r = plan({ statusLine: existing }, opts);
    assert.equal(r.changed, true);
    assert.equal(r.settings.statusLine.command, CMD);
    assert.equal(r.settings.statusLine.refreshInterval, 15);
  });

  const invalid = [
    ['"x"', 'x'],
    ['0', 0],
    ['-5', -5],
    ['NaN', Number.NaN],
    ['null', null],
    ['"15" (a string)', '15'],
    ['Infinity', Number.POSITIVE_INFINITY],
  ];
  for (const [label, bad] of invalid) {
    test(`CREAM-aajpfnaw: a cc-cream line with refreshInterval ${label} is rewritten to 60`, () => {
      const existing = { type: 'command', command: CMD, refreshInterval: bad };
      const r = plan({ statusLine: existing }, opts);
      assert.equal(r.changed, true);
      assert.equal(r.settings.statusLine.refreshInterval, 60);
    });
  }

  test('CREAM-aajpfnaw: a cc-cream line with no refreshInterval key is rewritten to 60', () => {
    const existing = { type: 'command', command: CMD };
    const r = plan({ statusLine: existing }, opts);
    assert.equal(r.changed, true);
    assert.equal(r.settings.statusLine.refreshInterval, 60);
  });

  test('CREAM-aajpfnaw: a foreign statusLine with refreshInterval 5, replaced with consent, gets 60', () => {
    const foreign = { type: 'command', command: 'echo not-cc-cream', refreshInterval: 5 };
    const r = plan({ statusLine: foreign }, { ...opts, consent: true });
    assert.equal(r.changed, true);
    assert.equal(r.settings.statusLine.command, CMD);
    assert.equal(r.settings.statusLine.refreshInterval, 60);
  });
});

describe('planUninstall()', () => {
  for (const refreshInterval of [60, 15, 'x', undefined]) {
    test(`CREAM-aajpfnaw: uninstall removes the whole cc-cream statusLine (refreshInterval ${String(refreshInterval)})`, () => {
      const settings = { statusLine: { type: 'command', command: CMD, refreshInterval }, theme: 'dark' };
      const r = planUninstall(settings);
      assert.equal(r.changed, true);
      assert.equal('statusLine' in r.settings, false);
      assert.equal(r.settings.theme, 'dark');
    });
  }
});
