// orphan.js isOrphanedPluginRun(): is this renderer a plugin-cache copy the host
// registry no longer lists (the ghost-bar trap)? Called in-process so every
// registry branch is reached; the end-to-end ghost-bar path is feature 32.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isOrphanedPluginRun } from '../../plugin/src/orphan.js';

const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin', 'src', 'cc-cream.js');

// A renderer sitting in the host's versioned plugin-cache path, exactly as
// post-install. `registry` is written as installed_plugins.json: a string
// verbatim, an object as JSON, a function of the version dir, or undefined for
// no file at all.
function cachedEngine(t, registry) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cream-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const pluginsDir = path.join(home, '.claude', 'plugins');
  const versionDir = path.join(pluginsDir, 'cache', 'cc-cream', 'cc-cream', '0.2.0');
  fs.mkdirSync(path.join(versionDir, 'src'), { recursive: true });
  const engine = path.join(versionDir, 'src', 'cc-cream.js');
  fs.writeFileSync(engine, '// engine\n');
  const body = typeof registry === 'function' ? registry(versionDir, pluginsDir) : registry;
  if (body !== undefined) {
    fs.writeFileSync(path.join(pluginsDir, 'installed_plugins.json'), typeof body === 'string' ? body : JSON.stringify(body));
  }
  return engine;
}

test('CREAM-uadphjbe: a path not under the plugin cache is never an orphan', () => {
  assert.equal(isOrphanedPluginRun(ENGINE), false);
});

test('CREAM-uadphjbe: a cache path with no registry file (ENOENT) counts as orphaned', (t) => {
  assert.equal(isOrphanedPluginRun(cachedEngine(t, undefined)), true);
});

test('CREAM-uadphjbe: a cache path with a corrupt registry (non-ENOENT) is conservatively not orphaned', (t) => {
  assert.equal(isOrphanedPluginRun(cachedEngine(t, 'not json{{{')), false);
});

test('CREAM-uadphjbe: a registry listing only other plugins is orphaned', (t) => {
  const engine = cachedEngine(t, (_v, pluginsDir) => ({
    version: 2,
    plugins: {
      'fp@fiberplane-claude-code-plugins': [
        { installPath: path.join(pluginsDir, 'cache', 'fiberplane-claude-code-plugins', 'fp', '0.14.0'), version: '0.14.0' },
      ],
    },
  }));
  assert.equal(isOrphanedPluginRun(engine), true);
});

test('CREAM-uadphjbe: a registry listing cc-cream at a matching installPath is not orphaned', (t) => {
  const engine = cachedEngine(t, (versionDir) => ({
    version: 2,
    plugins: { 'cc-cream@cc-cream': [{ installPath: versionDir, version: '0.2.0' }] },
  }));
  assert.equal(isOrphanedPluginRun(engine), false);
});

test('CREAM-uadphjbe: a registry with the plugins key set to null counts as orphaned', (t) => {
  assert.equal(isOrphanedPluginRun(cachedEngine(t, { version: 2, plugins: null })), true);
});

test('CREAM-uadphjbe: a non-array plugins entry is skipped and counts as orphaned', (t) => {
  assert.equal(isOrphanedPluginRun(cachedEngine(t, { version: 2, plugins: { 'cc-cream@cc-cream': 'not-an-array' } })), true);
});

test('CREAM-uadphjbe: an entry with a non-string installPath is not matched and counts as orphaned', (t) => {
  const engine = cachedEngine(t, { version: 2, plugins: { 'cc-cream@cc-cream': [{ installPath: 42, version: '0.2.0' }] } });
  assert.equal(isOrphanedPluginRun(engine), true);
});

test('CREAM-uadphjbe: an entry with a non-existent installPath falls back to path.resolve and counts as orphaned', (t) => {
  const engine = cachedEngine(t, {
    version: 2,
    plugins: { 'cc-cream@cc-cream': [{ installPath: '/nonexistent/path/that/does/not/exist', version: '0.2.0' }] },
  });
  assert.equal(isOrphanedPluginRun(engine), true);
});
