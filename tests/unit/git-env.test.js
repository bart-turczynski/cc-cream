// GIT_DIR isolation (CREAM-zdyjsqks). A pre-push hook in a linked worktree runs
// with GIT_DIR pointing at that worktree's git dir, and every git call in the
// suite inherits the environment. Unless ../support/git-env.js strips it, the
// sandbox's `git init`, `commit`, `branch -M main` and `tag` rewrite the
// repository GIT_DIR names instead. This reruns the sandbox release tests in a
// child `node --test` with GIT_DIR aimed at a decoy repo and checks the decoy
// comes through unchanged.

import '../support/git-env.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const SANDBOX_TESTS = path.join(HERE, 'release-sandbox.test.js');

function snapshot(dir) {
  const gitDir = path.join(dir, '.git');
  const refs = spawnSync('git', ['--git-dir', gitDir, 'for-each-ref', '--format=%(refname) %(objectname)'], { encoding: 'utf8' }).stdout;
  return [refs, fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8'), fs.readFileSync(path.join(gitDir, 'config'), 'utf8')].join('\n---\n');
}

test('CREAM-zdyjsqks: the sandbox release tests leave the repository GIT_DIR names untouched', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cream-decoy-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const decoy = path.join(home, 'decoy');
  fs.mkdirSync(decoy);
  fs.writeFileSync(path.join(decoy, 'README'), 'decoy\n');
  for (const args of [['init', '-q'], ['add', 'README'], ['-c', 'user.name=Decoy', '-c', 'user.email=decoy@example.com', 'commit', '-q', '-m', 'decoy']]) {
    const r = spawnSync('git', args, { cwd: decoy, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')} in decoy failed:\n${r.stderr}`);
  }
  const before = snapshot(decoy);

  const env = { ...process.env, GIT_DIR: path.join(decoy, '.git') };
  // A runner that inherits NODE_TEST_CONTEXT acts as a child of this one and
  // reports over its protocol instead of running standalone.
  delete env.NODE_TEST_CONTEXT;
  // spawnSync blocks the event loop, so the child gets its own timeout: a hung
  // git (a lock, a gpg prompt) must not hang the push.
  const nested = spawnSync(process.execPath, ['--test', '--test-reporter=tap', SANDBOX_TESTS], {
    cwd: REPO,
    env,
    encoding: 'utf8',
    timeout: 120_000,
  });

  assert.equal(nested.status, 0, `nested run failed:\n${nested.stdout}\n${nested.stderr}`);
  const pass = Number(nested.stdout.match(/^# pass (\d+)$/m)?.[1] ?? 0);
  const fail = nested.stdout.match(/^# fail (\d+)$/m)?.[1];
  assert.ok(pass > 0 && fail === '0', `expected every sandbox release test to run and pass:\n${nested.stdout}`);
  assert.equal(snapshot(decoy), before, "the decoy repo's refs, HEAD and config must be unchanged");
});
