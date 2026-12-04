// scripts/release.mjs runRelease() driven end-to-end against a throwaway
// sandbox git repo. No real remote is involved: the dry-run path runs real git
// locally; the publish path swaps in a recording runner that captures the
// would-be commands instead of executing them. Pushing the tag IS the publish
// trigger on GitLab CI, so there is no separate release-creation command.
//
// git-env.test.js reruns this file with GIT_DIR aimed at a decoy repo, so every
// git call here must go through the stripped environment.

import '../support/git-env.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runRelease } from '../../scripts/release.mjs';

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} in sandbox failed:\n${r.stderr}`);
  return r.stdout.trim();
}

// A committed repo on `main` carrying every version location at `version`
// (citation metadata included) and one entry under [Unreleased].
function sandboxRepo(t, version) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cream-release-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, 'repo');
  fs.mkdirSync(path.join(dir, 'plugin', '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), `{\n  "name": "cc-cream",\n  "version": "${version}"\n}\n`);
  fs.writeFileSync(path.join(dir, 'plugin', '.claude-plugin', 'plugin.json'), `{\n  "name": "cc-cream",\n  "version": "${version}"\n}\n`);
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'),
    `# Changelog\n\n## [Unreleased]\n\n### Fixed\n- A real fix.\n\n## [${version}] — 2026-05-30\n\n### Added\n- Older stuff.\n`);
  fs.writeFileSync(path.join(dir, '.zenodo.json'), `{\n  "upload_type": "software",\n  "version": "${version}"\n}\n`);
  fs.writeFileSync(path.join(dir, 'CITATION.cff'),
    `cff-version: 1.2.0\ntitle: "cc-cream"\nversion: ${version}\ndate-released: "2026-05-30"\nauthors:\n  - family-names: Test\n`);
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'initial');
  git(dir, 'branch', '-M', 'main'); // normalize the default branch name across git versions
  return dir;
}

// Real git + real runner (local-only commit/tag) unless `record` is set, in
// which case preflight still uses real git but the runner only records.
function release(dir, argstr, { record = false } = {}) {
  const out = { logs: [], errs: [], recorded: [] };
  out.exit = runRelease({
    argv: argstr.split(' ').filter(Boolean),
    root: dir,
    ...(record ? { run: (cmd, ...args) => out.recorded.push([cmd, ...args].join(' ')) } : {}),
    log: (m) => out.logs.push(String(m)),
    errorLog: (m) => out.errs.push(String(m)),
  });
  return out;
}

const readVersion = (...segs) => JSON.parse(fs.readFileSync(path.join(...segs), 'utf8')).version;

test('CREAM-rkxwseym: a dry run bumps all three version locations in lockstep and tags locally', (t) => {
  const dir = sandboxRepo(t, '0.2.0');
  const r = release(dir, 'patch --skip-tests');
  assert.equal(r.exit, 0, r.errs.join('\n'));
  assert.equal(readVersion(dir, 'package.json'), '0.2.1');
  assert.equal(readVersion(dir, 'plugin', '.claude-plugin', 'plugin.json'), '0.2.1');
  const changelog = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8');
  assert.equal(changelog.match(/^##\s*\[(\d+\.\d+\.\d+)\]/m)?.[1], '0.2.1');
  assert.equal(git(dir, 'log', '-1', '--format=%s'), 'Release v0.2.1');
  assert.equal(git(dir, 'cat-file', '-t', 'v0.2.1'), 'tag', 'v0.2.1 must be an annotated tag object');
});

test('CREAM-uubecjqz: a dry run bumps the citation metadata in lockstep and commits it', (t) => {
  const dir = sandboxRepo(t, '0.2.0');
  const r = release(dir, 'patch --skip-tests');
  assert.equal(r.exit, 0, r.errs.join('\n'));
  assert.equal(readVersion(dir, '.zenodo.json'), '0.2.1');
  const cff = fs.readFileSync(path.join(dir, 'CITATION.cff'), 'utf8');
  assert.match(cff, /^version: 0\.2\.1$/m);
  const changelog = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8');
  const date = changelog.match(/^## \[0\.2\.1\] — (\d{4}-\d{2}-\d{2})$/m)?.[1];
  assert.ok(date, `expected a dated 0.2.1 heading, got:\n${changelog}`);
  assert.match(cff, new RegExp(`^date-released: "${date}"$`, 'm'));
  assert.equal(git(dir, 'status', '--porcelain'), '', 'the release commit must carry both citation files');
});

test('CREAM-uubecjqz: a missing CITATION.cff stops the release before any file is bumped', (t) => {
  const dir = sandboxRepo(t, '0.2.0');
  git(dir, 'rm', '-q', 'CITATION.cff');
  git(dir, 'commit', '-q', '-m', 'drop citation');
  assert.throws(() => release(dir, 'patch --skip-tests'), /CITATION\.cff/);
  assert.equal(readVersion(dir, 'package.json'), '0.2.0');
  assert.equal(readVersion(dir, '.zenodo.json'), '0.2.0');
});

test('CREAM-rkxwseym: the publish path runs the test gate, commits, tags, and pushes', (t) => {
  const dir = sandboxRepo(t, '0.2.0');
  const r = release(dir, 'patch --publish', { record: true });
  assert.equal(r.exit, 0, r.errs.join('\n'));
  for (const cmd of [
    'pnpm test',
    'git add package.json plugin/.claude-plugin/plugin.json CHANGELOG.md .zenodo.json CITATION.cff',
    'git commit -m Release v0.2.1',
    'git tag -a v0.2.1 -m Release v0.2.1',
    'git push --follow-tags',
  ]) {
    assert.ok(r.recorded.includes(cmd), `expected recorded commands to include "${cmd}", got:\n${r.recorded.join('\n')}`);
  }
  assert.ok(r.logs.join('\n').includes('Released v0.2.1'), `got:\n${r.logs.join('\n')}`);
});

test('CREAM-rkxwseym: it refuses to release from a branch other than main', (t) => {
  const dir = sandboxRepo(t, '0.2.0');
  git(dir, 'checkout', '-q', '-b', 'feature/wip');
  const r = release(dir, 'patch --skip-tests');
  assert.equal(r.exit, 1);
  assert.ok(r.errs.join('\n').includes('not on main'), `got:\n${r.errs.join('\n')}`);
  assert.equal(readVersion(dir, 'package.json'), '0.2.0');
});

test('CREAM-rkxwseym: it refuses to release with uncommitted tracked changes', (t) => {
  const dir = sandboxRepo(t, '0.2.0');
  fs.appendFileSync(path.join(dir, 'CHANGELOG.md'), '\nstray edit\n');
  const r = release(dir, 'patch --skip-tests');
  assert.equal(r.exit, 1);
  assert.ok(r.errs.join('\n').includes('uncommitted changes'), `got:\n${r.errs.join('\n')}`);
  assert.equal(readVersion(dir, 'package.json'), '0.2.0');
});

test('CREAM-rkxwseym: it prints usage when no bump is given', (t) => {
  const dir = sandboxRepo(t, '0.2.0');
  const r = release(dir, '--skip-tests');
  assert.equal(r.exit, 1);
  assert.ok(r.errs.join('\n').includes('Usage'), `got:\n${r.errs.join('\n')}`);
});
