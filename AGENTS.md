# cc-cream

Node status-line tool for Claude Code: reads Claude Code's stdin JSON, prints a
colored ≤3-row bar. Zero tokens — the model never sees the output.

A *segment* is one field on the bar. A *slice* is one fp issue; its tests
carry the issue id in their names (`test('CREAM-xxxxxxxx: …')`).

`features/` is frozen: no new `.feature` file or scenario. New tests are plain code — `tests/unit/` for units, `tests/e2e/` for the built product driven from outside (CLI process, HTTP, browser, built artifact). When a scenario gets in the way of a change, replace it with a plain test that checks the same outcome, then delete it.

`pnpm test` loads `tests/support/git-env.js` into every test file (`--import`),
so no test's git call can reach this repository through a hook's `GIT_DIR`. A
test that runs git also imports it first, so a single-file run is safe too.

Gate done on `pnpm test`.

No runtime dependencies. Node built-ins only, ESM.

Degrade, never crash: malformed stdin, config or state exits 0 and hides the
segment.

`plugin/` carries no `package.json` on purpose — the plugin host runs
`npm install` on any in its cache.

The marketplace listing is a separate catalogue repo whose `cc-cream/`
directory CI generates from `plugin/`. Edit `plugin/`. No root
`marketplace.json`.

The publish runner has no `claude`. A test that shells out to a live `claude`
skips itself when `command -v claude` fails (a frozen scenario carries
`@needs-cli` instead).

`docs/` is gitignored, so `docs/PRD.md` and `docs/PRDv2.md` — the spec — are
absent from a fresh clone.

GitLab is the source of truth. GitHub carries a read-only push mirror with
Actions off: add no `.github/workflows/`, and never push there. Setup: seor
`design/github-mirror.md`.

`scripts/check-citation-nonr.py` (run by `pretest`) is vendored from seor:
change it there first, then copy it here byte for byte, never edit it here.

For module layout, data flow and diagnostics, see ARCHITECTURE.md.
For config keys and the segment catalog, see CONFIGURATION.md.
For plugin host, install and update mechanics, see PLUGIN-DISTRIBUTION.md.
For release setup and CI publishing, see RELEASING.md.
For dev commands and the contribution flow, see CONTRIBUTING.md.
