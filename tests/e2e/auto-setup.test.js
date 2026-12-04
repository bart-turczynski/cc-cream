// plugin/hooks/auto-setup.js (SessionStart keep-fresh) run as a process against a
// sandbox HOME: a cc-cream statusLine pinned to an old entrypoint is re-pinned to
// the current one, and the refreshInterval the user set on it survives.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const HOOK = path.join(REPO, 'plugin', 'hooks', 'auto-setup.js');
const CURRENT_ENTRY = path.join(REPO, 'plugin', 'src', 'cc-cream.js');

test('CREAM-aajpfnaw: the SessionStart hook re-pins an old cc-cream line and keeps its refreshInterval', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cream-hook-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));

  const claudeDir = path.join(home, '.claude');
  fs.mkdirSync(claudeDir);
  const settingsFile = path.join(claudeDir, 'settings.json');
  const oldEntry = path.join(home, 'old-plugin', 'src', 'cc-cream.js');
  fs.writeFileSync(settingsFile, `${JSON.stringify({
    theme: 'dark',
    statusLine: {
      type: 'command',
      command: `[ -f "${oldEntry}" ] || exit 0; exec "/usr/local/bin/node" "${oldEntry}"`,
      refreshInterval: 15,
    },
  }, null, 2)}\n`);

  const env = {
    ...process.env,
    HOME: home,
    CLAUDE_PLUGIN_ROOT: path.join(REPO, 'plugin'),
    CLAUDE_PLUGIN_DATA: path.join(home, 'plugin-data'),
  };
  delete env.CLAUDE_CONFIG_DIR;

  const res = spawnSync(process.execPath, [HOOK], { env, encoding: 'utf8', timeout: 15000 });
  assert.equal(res.status, 0, res.stderr);

  const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  assert.equal(settings.theme, 'dark');
  assert.equal(settings.statusLine.refreshInterval, 15);
  assert.ok(settings.statusLine.command.includes(CURRENT_ENTRY), settings.statusLine.command);
  assert.ok(!settings.statusLine.command.includes(oldEntry), settings.statusLine.command);
});
