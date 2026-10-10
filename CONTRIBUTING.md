# Contributing

cc-cream is maintained on a **best-effort basis** — issues are welcome and PRs
are reviewed when time allows, but there are no SLAs or roadmap commitments.

## Running the tests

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

For TDD (re-runs on file change):
```bash
node --test --watch "tests/**/*.test.js"
```

## Writing tests

`features/` is frozen: no new `.feature` file or scenario. New tests are plain
`node:test` code — `tests/unit/` for units, `tests/e2e/` for the built product
driven from outside (CLI process, HTTP, browser, built artifact). When a
scenario gets in the way of a change, replace it with a plain test that checks
the same outcome, then delete it. Slices link to fp issues by test name.

A test that runs git imports `tests/support/git-env.js` before anything else,
so a pre-push hook's `GIT_DIR` cannot point its git calls at this repository.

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
