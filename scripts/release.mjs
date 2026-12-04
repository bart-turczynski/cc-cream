#!/usr/bin/env node
// One-command release. Every prior release hand-synced three version locations
// (package.json, .claude-plugin/plugin.json, and the CHANGELOG's first
// `## [x.y.z]` heading) and the CI gate punished any drift. This script bumps
// them in lockstep, along with the citation metadata (.zenodo.json `version`,
// CITATION.cff `version:` and `date-released:`), rolls the CHANGELOG's `[Unreleased]` section into a
// dated version section (leaving a fresh empty `[Unreleased]`), gates on the
// test suite, then commits + tags. With --publish it also pushes the tag, which
// is what triggers the OIDC npm publish on GitLab CI.
//
//   node scripts/release.mjs <patch|minor|major|X.Y.Z> [--publish] [--skip-tests]
//
// Preflight fails fast (must be on a clean main, [Unreleased] must have content),
// so it never leaves a half-bumped tree. The pure helpers are exported for tests.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Compute the next version from a bump keyword or accept an explicit X.Y.Z.
export function nextVersion(current, bump) {
  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump;
  const [maj, min, pat] = current.split('.').map(Number);
  if (bump === 'major') return `${maj + 1}.0.0`;
  if (bump === 'minor') return `${maj}.${min + 1}.0`;
  if (bump === 'patch') return `${maj}.${min}.${pat + 1}`;
  throw new Error(`Unknown bump "${bump}" — use patch | minor | major | X.Y.Z`);
}

// Roll the CHANGELOG: the content currently under `## [Unreleased]` becomes the
// new `## [version] — date` section, with a fresh empty `## [Unreleased]` left on
// top for the next cycle. Throws if there's nothing to release.
export function rollChangelog(text, version, date) {
  const marker = '## [Unreleased]';
  const idx = text.indexOf(marker);
  if (idx === -1) throw new Error('CHANGELOG.md has no "## [Unreleased]" section.');
  const body = text.slice(idx + marker.length).split(/\n## \[/)[0].trim();
  if (!body) throw new Error('Nothing under "## [Unreleased]" — add entries before releasing.');
  return text.replace(marker, `## [Unreleased]\n\n## [${version}] — ${date}`);
}

// Replace only the top-level "version" value, preserving the file's existing
// formatting — a full JSON.parse/stringify round-trip would reformat unrelated
// parts (e.g. expand a one-line keywords array), churning the release commit.
export function setJsonVersion(text, version, file = 'the manifest') {
  const next = text.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${version}"`);
  if (next === text) throw new Error(`No "version" field in ${file} to update.`);
  return next;
}

// CITATION.cff: replace the top-level `version:` and `date-released:` scalars
// (column 0 only, so a nested `version:` under another key is left alone),
// keeping any trailing comment. Line edits rather than a YAML round-trip, for
// the same no-churn reason as setJsonVersion and because Node has no YAML.
// The whole line must match — key, one quoted or plain value, optional
// ` # comment` — so an empty or comment-only value throws instead of being
// skipped, and a plain value is replaced whole (YAML only starts a comment at
// a `#` after whitespace, so `1.2.3#x` is one value).
export function setCffVersion(text, version, date) {
  const scalar = (key, value) => (src) => {
    if (!new RegExp(`^${key}:`, 'm').test(src)) throw new Error(`No top-level "${key}:" in CITATION.cff to update.`);
    const line = new RegExp(`^(${key}:[ \\t]*)("[^"\\n]*"|'[^'\\n]*'|[^\\s"'#]\\S*)((?:[ \\t]+#.*)?[ \\t]*)$`, 'm');
    if (!line.test(src)) throw new Error(`Top-level "${key}:" in CITATION.cff has no value to update.`);
    return src.replace(line, (_m, head, old, tail) => {
      const q = /^["']/.test(old) ? old[0] : '';
      return `${head}${q}${value}${q}${tail}`;
    });
  };
  return scalar('date-released', date)(scalar('version', version)(text));
}

// Real collaborators are built from a repo root so the orchestration can be
// re-pointed at a sandbox repo in tests. `git` captures stdout (it's queried);
// `run` inherits stdio (it's a side effect — test gate, commit, push, release).
function makeGit(root) {
  return (...args) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed:\n${r.stderr}`);
    return r.stdout.trim();
  };
}

function makeRun(root) {
  return (cmd, ...args) => {
    const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} exited ${r.status}`);
  };
}

// The orchestration. Every side-effecting collaborator (git query, command
// runner, loggers) is injectable so the whole flow — preflight refusals, the
// lockstep bump, the test gate, commit/tag, and the publish path — can be
// driven against a sandbox repo in tests without shelling out to a real remote.
// Returns a process exit code (0 = success). Pure helpers still throw; that
// propagates exactly as before (Node prints the stack and exits non-zero).
export function runRelease({
  argv = process.argv.slice(2),
  root = ROOT,
  git = makeGit(root),
  run = makeRun(root),
  log = console.log,
  errorLog = console.error,
} = {}) {
  const at = (...segs) => path.join(root, ...segs);
  const bump = argv.find((a) => !a.startsWith('--'));
  const publish = argv.includes('--publish');
  const skipTests = argv.includes('--skip-tests');
  if (!bump) {
    errorLog('Usage: node scripts/release.mjs <patch|minor|major|X.Y.Z> [--publish] [--skip-tests]');
    return 1;
  }

  // Preflight — fail before mutating anything.
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') {
    errorLog('Refusing to release: not on main (releases are cut from main — RELEASING.md).');
    return 1;
  }
  // Tracked changes only — stray untracked files (scratch notes, editor configs)
  // must neither block a release nor get swept into the release commit.
  if (git('status', '--porcelain', '--untracked-files=no')) {
    errorLog('Refusing to release: tracked files have uncommitted changes (the release commit must be just the bump).');
    return 1;
  }
  const current = JSON.parse(fs.readFileSync(at('package.json'), 'utf8')).version;
  const version = nextVersion(current, bump);
  const tag = `v${version}`;
  const date = new Date().toISOString().slice(0, 10);
  const rolled = rollChangelog(fs.readFileSync(at('CHANGELOG.md'), 'utf8'), version, date); // throws if [Unreleased] empty

  log(`Releasing ${current} → ${version} (${tag}, ${date})`);

  // Bump every version location in lockstep. The citation metadata is among
  // them: the citation check in `pretest` fails unless .zenodo.json and
  // CITATION.cff name the package.json version. Every new text is computed
  // before the first write, so a file that can't be bumped leaves none bumped.
  const read = (...segs) => fs.readFileSync(at(...segs), 'utf8');
  const bumped = [
    ['package.json', setJsonVersion(read('package.json'), version, 'package.json')],
    ['plugin/.claude-plugin/plugin.json', setJsonVersion(read('plugin', '.claude-plugin', 'plugin.json'), version, 'plugin/.claude-plugin/plugin.json')],
    ['CHANGELOG.md', rolled],
    ['.zenodo.json', setJsonVersion(read('.zenodo.json'), version, '.zenodo.json')],
    ['CITATION.cff', setCffVersion(read('CITATION.cff'), version, date)],
  ];
  for (const [file, text] of bumped) fs.writeFileSync(at(file), text);

  // Gate, then commit + tag — staging ONLY the bump files, never a stray
  // untracked file that happens to be lying around.
  if (!skipTests) run('pnpm', 'test');
  run('git', 'add', ...bumped.map(([file]) => file));
  run('git', 'commit', '-m', `Release ${tag}`);
  // Annotated (not lightweight) so `git push --follow-tags` actually pushes it —
  // a lightweight tag is silently skipped, which strands the tag locally and means
  // the publish pipeline never fires.
  run('git', 'tag', '-a', tag, '-m', `Release ${tag}`);

  if (publish) {
    run('git', 'push', '--follow-tags');
    log(`\nReleased ${tag}. Pushing the tag starts the publish pipeline (OIDC).`);
  } else {
    log(`\nStaged ${tag} locally. To publish:\n  git push --follow-tags`);
  }
  return 0;
}

// Run only when invoked directly, so tests can import the pure helpers.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(runRelease());
}
