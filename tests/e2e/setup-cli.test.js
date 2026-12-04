// cc-cream-setup --hide / --set driven as a process against a sandbox HOME:
// the config file lands on disk, and a bad name exits non-zero naming it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const INSTALLER = path.join(REPO, 'plugin', 'src', 'install.js');

function setup(t, ...args) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cream-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(path.join(home, '.claude'));
  const res = spawnSync(process.execPath, [INSTALLER, ...args], {
    env: { ...process.env, HOME: home },
    encoding: 'utf8',
    timeout: 15000,
  });
  const configFile = path.join(home, '.claude', 'cc-cream.json');
  return {
    status: res.status,
    output: (res.stdout ?? '') + (res.stderr ?? ''),
    config: () => JSON.parse(fs.readFileSync(configFile, 'utf8')),
    configExists: () => fs.existsSync(configFile),
  };
}

test('--hide writes the config file to disk and exits zero', (t) => {
  const r = setup(t, '--hide', '5h,7d');
  assert.equal(r.status, 0, r.output);
  assert.equal(r.config().segments['5h'].on, false);
  assert.equal(r.config().segments['7d'].on, false);
});

test('--hide exits non-zero and prints the unknown segment on a bad name', (t) => {
  const r = setup(t, '--hide', 'ghost');
  assert.notEqual(r.status, 0, r.output);
  assert.ok(r.output.includes('ghost'), r.output);
  assert.equal(r.configExists(), false);
});

test('--set writes the config file to disk and exits zero', (t) => {
  const r = setup(t, '--set', 'percentage=remaining');
  assert.equal(r.status, 0, r.output);
  assert.equal(r.config().percentage, 'remaining');
});

test('--set accepts multiple flags', (t) => {
  const r = setup(t, '--set', 'ctx.ceiling=100000', '--set', 'ctx.amber=20');
  assert.equal(r.status, 0, r.output);
  assert.equal(r.config().segments.ctx.ceiling, 100000);
  assert.equal(r.config().segments.ctx.amber, 20);
});

test('--set exits non-zero on an unknown key', (t) => {
  const r = setup(t, '--set', 'colour=blue');
  assert.notEqual(r.status, 0, r.output);
  assert.ok(r.output.includes('colour'), r.output);
  assert.equal(r.configExists(), false);
});
