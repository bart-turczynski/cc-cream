// Static pins on .gitlab-ci.yml and package.json: the version-tag pipeline
// tests the tree before `publish` ships it. CI behaviour itself only shows in a
// real tag pipeline; these checks read the file text, so they go red when the
// guard lines are edited away. No YAML library: the file is read by its
// top-level job blocks, which is all the checks need.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CI = fs.readFileSync(path.join(REPO, '.gitlab-ci.yml'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));

// Top-level key -> its body lines, comments and blank lines dropped.
function jobs(yaml) {
  const out = new Map();
  let current = null;
  for (const raw of yaml.split('\n')) {
    if (/^\s*(#|$)/.test(raw)) continue;
    const top = /^([A-Za-z_.][\w.-]*):/.exec(raw);
    if (top) {
      current = [];
      out.set(top[1], current);
    } else if (current) {
      current.push(raw);
    }
  }
  return out;
}

// The lines nested under `key:` inside one job block (or the inline value).
function section(lines, key) {
  const i = lines.findIndex((l) => new RegExp(`^\\s+${key}:`).test(l));
  if (i < 0) return [];
  const indent = lines[i].search(/\S/);
  const inline = lines[i].slice(lines[i].indexOf(':') + 1).trim();
  const body = [];
  for (const l of lines.slice(i + 1)) {
    // YAML allows a sequence at the key's own indent; anything else that
    // shallow starts the next key.
    const at = l.search(/\S/);
    if (at < indent || (at === indent && !l.trim().startsWith('-'))) break;
    body.push(l);
  }
  return inline ? [inline, ...body] : body;
}

function needsOf(lines) {
  const names = [];
  for (const l of section(lines, 'needs')) {
    const inline = /^\[(.*)\]$/.exec(l.trim());
    if (inline) names.push(...inline[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')));
    const item = /^\s*-\s*(?:job:\s*)?["']?([\w.-]+)["']?\s*$/.exec(l);
    if (item) names.push(item[1]);
  }
  return names.filter(Boolean);
}

function runsOnTags(lines) {
  return section(lines, 'rules').some((l) => /^\s*-?\s*if:.*\$CI_COMMIT_TAG\b/.test(l));
}

function publishCommands(lines) {
  return section(lines, 'script').filter((l) => /^\s*-\s*npm publish\b/.test(l));
}

// Every way the CI file could let an untested tree reach npm. Empty = safe.
function publishGuardProblems(yaml) {
  const j = jobs(yaml);
  const testJob = j.get('test') ?? [];
  const publish = j.get('publish') ?? [];
  const skipsScripts = publishCommands(publish).some((l) => l.includes('--ignore-scripts'));
  const problems = [];
  if (skipsScripts && !needsOf(publish).includes('test'))
    problems.push('publish skips prepublishOnly but does not need the test job');
  if (skipsScripts && !runsOnTags(testJob))
    problems.push('publish skips prepublishOnly but the test job does not run on tags');
  return problems;
}

test('CREAM-ahuiarsu: the test job runs the full gate on version tags', () => {
  const testJob = jobs(CI).get('test');
  assert.ok(testJob, '.gitlab-ci.yml has a test job');
  assert.ok(runsOnTags(testJob), 'test job has a $CI_COMMIT_TAG rule');
  assert.ok(
    section(testJob, 'script').some((l) => /^\s*-\s*pnpm test\s*$/.test(l)),
    'test job runs `pnpm test`',
  );
});

test('CREAM-ahuiarsu: publish waits on the tag test matrix and does not re-run the gate', () => {
  const publish = jobs(CI).get('publish');
  assert.ok(publish, '.gitlab-ci.yml has a publish job');
  assert.deepEqual(needsOf(publish), ['test']);
  const commands = publishCommands(publish);
  assert.equal(commands.length, 1, 'publish runs npm publish exactly once');
  assert.match(commands[0], /--ignore-scripts/);
});

test('CREAM-ahuiarsu: package.json keeps prepublishOnly as the full gate for hand publishes', () => {
  assert.equal(PKG.scripts?.prepublishOnly, 'pnpm test');
});

test('CREAM-ahuiarsu: the CI file never lets publish skip the gate unguarded', () => {
  assert.deepEqual(publishGuardProblems(CI), []);
});

test('CREAM-ahuiarsu: the guard check flags each unsafe publish shape', () => {
  const safe = [
    'test:',
    '  rules:',
    '    - if: $CI_PIPELINE_SOURCE == "merge_request_event"',
    '    - if: $CI_COMMIT_TAG',
    'publish:',
    '  needs: [test]',
    '  script:',
    '    - npm publish --ignore-scripts',
    '',
  ].join('\n');
  assert.deepEqual(publishGuardProblems(safe), []);
  assert.deepEqual(publishGuardProblems(safe.replace('  needs: [test]\n', '')), [
    'publish skips prepublishOnly but does not need the test job',
  ]);
  assert.deepEqual(publishGuardProblems(safe.replace('    - if: $CI_COMMIT_TAG\n', '')), [
    'publish skips prepublishOnly but the test job does not run on tags',
  ]);
  assert.deepEqual(publishGuardProblems(safe.replace('  needs: [test]', '  needs:\n    - job: test')), []);
});
