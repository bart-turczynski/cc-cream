// Strip git's repository-locating variables before any test runs git.
//
// A pre-push hook in a linked worktree runs with GIT_DIR set to that worktree's
// git dir. Every git call a test makes inherits process.env, and so does
// scripts/release.mjs (makeGit/makeRun, run in-process). Left in place, those
// variables point a sandbox's `git init`, `commit`, `branch -M main` and `tag`
// at the real repository (CREAM-zdyjsqks). git itself lists the variables to
// drop.
//
// Import this module FIRST in every test file that spawns git, so it runs
// before any other import and before any test, however the file is launched.

import { spawnSync } from 'node:child_process';

const res = spawnSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' });
// Fail loudly: carrying on with GIT_DIR set would rewrite the real repository.
if (res.status !== 0) throw new Error(`git rev-parse --local-env-vars failed; refusing to run the suite:\n${res.error ?? res.stderr}`);
for (const name of res.stdout.split(/\r?\n/).filter(Boolean)) delete process.env[name];
