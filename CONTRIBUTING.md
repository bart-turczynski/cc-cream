# Contributing

cc-cream is maintained on a **best-effort basis** — issues are welcome and PRs
are reviewed when time allows, but there are no SLAs or roadmap commitments.

## Running the tests

Prerequisites: Node, pnpm, and `python3` (any recent 3.x) on `PATH` — `pnpm test` runs the citation check, a Python script.

```bash
pnpm install
pnpm run hooks  # one-time: register the pre-push git hook (runs coverage)
pnpm test
```

`pnpm test` runs Biome lint, knip (dead-code audit), plugin manifest validation,
the Cucumber scenarios under `features/` and the `node:test` files under
`tests/`. Everything must stay green.

> `pnpm run hooks` is opt-in rather than an automatic `prepare` step so the
> published package ships no install-time lifecycle scripts.

For coverage:
```bash
pnpm run coverage
```

For TDD (re-runs the `node:test` suite on file change):
```bash
pnpm run watch
```

## Writing tests

`features/` is frozen: no new `.feature` file or scenario. New tests are plain
`node:test` code — `tests/unit/` for units, `tests/e2e/` for the built product
driven from outside (CLI process, HTTP, browser, built artifact). When a
scenario gets in the way of a change, replace it with a plain test that checks
the same outcome, then delete it. A slice's tests carry its fp issue id in
their names (`test('CREAM-xxxxxxxx: …')`). A test that needs a live `claude`
skips itself when `command -v claude` fails: CI runners have none.

`pnpm test` loads `tests/support/git-env.js` into every test file (`--import`),
so a pre-push hook's `GIT_DIR` cannot point a test's git calls at this
repository. A test that runs git also imports it first, so a single-file
`node --test` run is safe too.

## Hard constraints

- **No runtime dependencies.** `plugin/src/` uses only Node built-ins and local modules.
- **Degrade, never crash.** Malformed or missing stdin, config, or state → exit 0.
- **ESM throughout.** No `require()`.

## Code style

Biome enforces the linting rules on `plugin/src/` and `plugin/hooks/`. The rules that matter most:
`noCommonJs` and `noUndeclaredDependencies` are errors. Run `pnpm run lint` to
check before pushing.

## Agent instructions

`AGENTS.md` — imported by `CLAUDE.md` — is the entry point for AI coding agents.

## Submitting a change

1. Open a GitLab issue to discuss non-trivial changes before investing time.
2. Branch from `main` with a `feature/`, `fix/`, or `chore/` prefix.
3. Keep commits small and focused; use imperative mood in commit messages.
4. Ensure `pnpm test` is green before opening a PR.

## License

By submitting a contribution you agree that it will be licensed under the
project's MIT license.
