// install.js planConfigure() (--show / --hide) and planSet() (--set key=value):
// pure planners that turn the current ~/.claude/cc-cream.json text into the
// config to write. The CLI around them is in tests/e2e/setup-cli.test.js.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { planConfigure, planSet } from '../../plugin/src/install.js';

const ids = (s) => s.split(',').map((x) => x.trim());

function hasProblem(result, needle) {
  assert.ok(result.problems.some((p) => p.includes(needle)),
    `expected a problem mentioning "${needle}", got: ${JSON.stringify(result.problems)}`);
}

describe('planConfigure (--show / --hide)', () => {
  test('hiding named segments writes on:false into the config', () => {
    const r = planConfigure(null, { hide: ids('5h,7d,peak') });
    assert.equal(r.changed, true);
    assert.equal(r.config.segments['5h'].on, false);
    assert.equal(r.config.segments['7d'].on, false);
    assert.equal(r.config.segments.peak.on, false);
  });

  test('showing a previously hidden segment', () => {
    const r = planConfigure('{"segments":{"5h":{"on":false}}}', { show: ids('5h') });
    assert.equal(r.changed, true);
    assert.equal(r.config.segments['5h'].on, true);
  });

  test('show all resets hidden segments back to visible', () => {
    const r = planConfigure('{"segments":{"5h":{"on":false},"7d":{"on":false}}}', { show: ids('all') });
    assert.equal(r.changed, true);
    assert.equal(r.config.segments['5h'].on, true);
    assert.equal(r.config.segments['7d'].on, true);
  });

  test('hide all', () => {
    const r = planConfigure(null, { hide: ids('all') });
    assert.equal(r.changed, true);
    assert.equal(r.config.segments.ctx.on, false);
    assert.equal(r.config.segments.model.on, false);
  });

  test('--hide takes precedence over --show for the same segment', () => {
    const r = planConfigure(null, { show: ids('all'), hide: ids('5h,7d') });
    assert.equal(r.changed, true);
    assert.equal(r.config.segments['5h'].on, false);
    assert.equal(r.config.segments['7d'].on, false);
  });

  test('an unknown segment name is rejected with a problem', () => {
    const r = planConfigure(null, { hide: ids('ghost') });
    assert.equal(r.changed, false);
    hasProblem(r, 'ghost');
  });

  test('multiple unknown segment names are all reported', () => {
    const r = planConfigure(null, { hide: ids('ghost,phantom') });
    hasProblem(r, 'ghost');
    hasProblem(r, 'phantom');
  });

  test('idempotent: no write when on:false is already set', () => {
    assert.equal(planConfigure('{"segments":{"5h":{"on":false}}}', { hide: ids('5h') }).changed, false);
  });

  test('idempotent: no write when the segment is already visible by default', () => {
    assert.equal(planConfigure(null, { show: ids('ctx') }).changed, false);
  });

  test('existing top-level config keys are preserved', () => {
    const r = planConfigure('{"numbers":"exact","segments":{"ctx":{"amber":25}}}', { hide: ids('5h') });
    assert.equal(r.changed, true);
    assert.equal(r.config.numbers, 'exact');
    assert.equal(r.config.segments.ctx.amber, 25);
  });

  test('existing per-segment fields besides on are preserved', () => {
    const r = planConfigure('{"segments":{"ctx":{"amber":25,"on":true}}}', { hide: ids('ctx') });
    assert.equal(r.changed, true);
    assert.equal(r.config.segments.ctx.amber, 25);
    assert.equal(r.config.segments.ctx.on, false);
  });
});

describe('planSet (--set key=value)', () => {
  const set = (raw, s) => planSet(raw, ids(s));

  test('sets percentage direction to remaining', () => {
    const r = set(null, 'percentage=remaining');
    assert.equal(r.changed, true);
    assert.equal(r.config.percentage, 'remaining');
  });

  test('sets the ctx ceiling for large-context models', () => {
    const r = set(null, 'ctx.ceiling=100000');
    assert.equal(r.changed, true);
    assert.equal(r.config.segments.ctx.ceiling, 100000);
  });

  test('sets a color threshold on a segment', () => {
    const r = set(null, 'ctx.amber=20');
    assert.equal(r.changed, true);
    assert.equal(r.config.segments.ctx.amber, 20);
  });

  test('sets multiple assignments in one call', () => {
    const r = set(null, 'ctx.amber=20,ctx.orange=35,ctx.red=45');
    assert.equal(r.changed, true);
    assert.equal(r.config.segments.ctx.amber, 20);
    assert.equal(r.config.segments.ctx.orange, 35);
    assert.equal(r.config.segments.ctx.red, 45);
  });

  test('sets ctx basis to ceiling mode', () => {
    const r = set(null, 'ctx.basis=ceiling');
    assert.equal(r.changed, true);
    assert.equal(r.config.segments.ctx.basis, 'ceiling');
  });

  test('sets the numbers format to exact', () => {
    const r = set(null, 'numbers=exact');
    assert.equal(r.changed, true);
    assert.equal(r.config.numbers, 'exact');
  });

  test('idempotent: no write when the value already matches', () => {
    assert.equal(set('{"percentage":"remaining"}', 'percentage=remaining').changed, false);
  });

  test('existing config keys are preserved', () => {
    const r = set('{"numbers":"exact","segments":{"5h":{"on":false}}}', 'ctx.ceiling=150000');
    assert.equal(r.changed, true);
    assert.equal(r.config.numbers, 'exact');
    assert.equal(r.config.segments['5h'].on, false);
    assert.equal(r.config.segments.ctx.ceiling, 150000);
  });

  test('existing per-segment fields are preserved when setting a different field', () => {
    const r = set('{"segments":{"ctx":{"amber":25}}}', 'ctx.ceiling=100000');
    assert.equal(r.changed, true);
    assert.equal(r.config.segments.ctx.amber, 25);
    assert.equal(r.config.segments.ctx.ceiling, 100000);
  });

  for (const [name, assignment, needle] of [
    ['an unknown top-level key', 'colour=blue', 'colour'],
    ['an unknown segment', 'gpu.amber=50', 'gpu'],
    ['an unknown field on a known segment', 'ctx.ambre=25', 'ambre'],
    ['a field not valid for that segment', 'model.ceiling=100000', 'ceiling'],
    ['an out-of-domain value', 'percentage=diagonal', 'percentage'],
    ['a missing equals sign', 'ctx.amber', 'ctx.amber'],
  ]) {
    test(`rejects ${name}`, () => {
      const r = set(null, assignment);
      assert.equal(r.changed, false);
      hasProblem(r, needle);
    });
  }
});
