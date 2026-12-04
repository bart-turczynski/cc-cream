// scripts/release.mjs pure helpers: nextVersion(), rollChangelog() and
// setJsonVersion(). The git/commit/tag orchestration is in
// release-sandbox.test.js.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextVersion, rollChangelog, setJsonVersion } from '../../scripts/release.mjs';

for (const [bump, expected] of [['patch', '0.2.1'], ['minor', '0.3.0'], ['major', '1.0.0'], ['4.5.6', '4.5.6']]) {
  test(`nextVersion bumps 0.2.0 by "${bump}" to ${expected}`, () => {
    assert.equal(nextVersion('0.2.0', bump), expected);
  });
}

test('CREAM-rkxwseym: nextVersion rejects an unrecognized bump keyword', () => {
  assert.throws(() => nextVersion('0.2.0', 'huge'), /unknown bump/i);
});

const CHANGELOG = `# Changelog

## [Unreleased]

### Fixed
- A real fix.

## [0.2.0] — 2026-05-30

### Added
- Older stuff.
`;

test('CREAM-rkxwseym: rollChangelog promotes Unreleased to a dated version and reopens Unreleased', () => {
  const rolled = rollChangelog(CHANGELOG, '0.3.0', '2026-06-01');

  const first = rolled.match(/^##\s*\[(\d+\.\d+\.\d+)\][^\n]*/m);
  assert.ok(first, `expected a version heading, got:\n${rolled}`);
  assert.equal(first[1], '0.3.0');
  assert.ok(first[0].includes('2026-06-01'), `first version heading must carry the date, got: ${first[0]}`);

  const unreleased = rolled.split('## [Unreleased]')[1].split(/\n## \[/)[0].trim();
  assert.equal(unreleased, '', '[Unreleased] must be empty after a roll');
  assert.ok(rolled.indexOf('## [Unreleased]') < rolled.search(/^##\s*\[\d/m),
    '[Unreleased] must stay above the first version heading');

  const section = rolled.split('## [0.3.0]')[1].split(/\n## \[/)[0];
  assert.ok(section.includes('A real fix.'), `the entry must sit under [0.3.0], got:\n${section}`);
});

test('CREAM-rkxwseym: rollChangelog refuses to release an empty Unreleased section', () => {
  const empty = `# Changelog

## [Unreleased]

## [0.2.0] — 2026-05-30

### Added
- Older stuff.
`;
  assert.throws(() => rollChangelog(empty, '0.3.0', '2026-06-01'), /nothing/i);
});

test('CREAM-rkxwseym: rollChangelog refuses a CHANGELOG with no Unreleased section', () => {
  assert.throws(() => rollChangelog('# Changelog\n\n## [0.2.0] — 2026-05-30\n', '0.3.0', '2026-06-01'), /no "## \[Unreleased\]"/);
});

test('CREAM-rkxwseym: setJsonVersion changes only the version value, preserving formatting', () => {
  const manifest = `{
  "name": "cc-cream",
  "version": "0.2.0",
  "keywords": ["a", "b", "c"]
}
`;
  const out = setJsonVersion(manifest, '0.3.0');
  assert.ok(out.includes('"version": "0.3.0"'), `manifest must carry version 0.3.0, got:\n${out}`);
  assert.ok(out.includes('"keywords": ["a", "b", "c"]'), `keywords array formatting must be preserved, got:\n${out}`);
  assert.equal(out, manifest.replace('"0.2.0"', '"0.3.0"'));
});

test('CREAM-rkxwseym: setJsonVersion refuses a document with no version field', () => {
  assert.throws(() => setJsonVersion('{ "name": "cc-cream" }', '0.3.0'), /No "version" field/);
});
