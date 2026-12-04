# cc-cream

[![CI](https://gitlab.com/bart-turczynski/cc-cream/badges/main/pipeline.svg)](https://gitlab.com/bart-turczynski/cc-cream/-/pipelines)
[![coverage](https://gitlab.com/bart-turczynski/cc-cream/badges/main/coverage.svg)](https://gitlab.com/bart-turczynski/cc-cream/-/pipelines)
[![npm version](https://img.shields.io/npm/v/cc-cream)](https://www.npmjs.com/package/cc-cream)
[![Socket Badge](https://socket.dev/api/badge/npm/package/cc-cream)](https://socket.dev/npm/package/cc-cream)
[![Snyk security](https://snyk.io/test/npm/cc-cream/badge.svg)](https://security.snyk.io/package/npm/cc-cream)
[![install size](https://img.shields.io/bundlephobia/minzip/cc-cream)](https://bundlephobia.com/package/cc-cream)
[![License: MIT](https://img.shields.io/npm/l/cc-cream)](https://gitlab.com/bart-turczynski/cc-cream/-/blob/main/LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24837520.svg)](https://doi.org/10.5281/zenodo.24837520)

**The status bar Claude Code should have shipped with.**

*C.R.E.A.M. — Claude Code · Cache Rules Everything Around Me*

![cc-cream status bar](assets/screenshot.png)

Keeps your cache health, context fill, rate-limit budgets, and session cost visible at all times — in a colored ≤3-row bar the model never sees. Zero tokens.

With all segments enabled:

```
ctx:21% [43k] | cache:99% | write:2% | ttl:60 | ∿ api:74% | in:43k | out:812 | ~$0.23
5h:13% ↺2h57m | ~3h12m | 7d:6% ↺Sat 21:00 | peak until 11:00
Sonnet 4.6 | think:on | effort:high | My project session
```

**Row 1 — this session:** context-window fill, cache hit rate, cache write rate, TTL countdown, recent cache-miss cause, API time ratio, input and output tokens, session cost.

**Row 2 — rate-limit budgets:** 5h and 7d window usage with reset countdowns and a burn-rate projection. Hidden for API users.

**Row 3 — identity:** model name, thinking mode, effort level and session name.

Use `--hide` to remove any segments you don't need: `/cc-cream:setup --hide write,api_ratio,thinking`.

## Features

**Cache health.** `cache` shows your hit rate each turn and turns red when it drops sharply — the only signal you'll get that a compaction, a far-back edit, or a large tool result just invalidated your cache prefix. `ttl` counts down to when the cache goes cold, turning amber then red as the window closes, and reads `ttl:cold` once it has. On Claude Code 2.1.251 and later it takes the expiry and the 5-minute or 60-minute TTL straight from Claude Code (Claude Code changelog, 2.1.251); on older versions it infers them. From 2.1.260, `miss` names why the cache last missed (`miss:tools_changed`) for a few minutes afterwards (Claude Code changelog, 2.1.260); on older versions it stays hidden.

**Rate-limit budgets.** `5h` and `7d` show how much of your rolling usage is gone and when each window resets. `burn` adds a live projection based on your current pace — useful before committing to a long agent run.

**Peak hours.** Anthropic's rate-limit drain accelerates Mon–Fri during Pacific business hours. The `peak` segment tells you when the current window closes (`peak until 11:00`, in your local time) while you're in it, and counts down to the next one (`peak in 47m`) in the hour before it opens — so you can pace yourself or wait it out. No other Claude Code status tool surfaces this.

**Context window.** `ctx` shows occupancy and input-token magnitude. The % is the one `/context` shows: since Claude Code 2.1.336 it counts against the auto-compact window, not the full window, unless auto-compact is off (Claude Code changelog, 2.1.336). Set `ctx.display=full` to show the fill of the whole window instead, or set a fixed-token ceiling so warnings fire at the same absolute count regardless of window size.

**Session cost.** Cumulative spend including subagents, as estimated by Claude Code. Hidden when zero.

## Trust

No network calls, no telemetry, no runtime dependencies — Node built-ins only. The only output is a string written to stdout; the model never receives it. The only file written is `~/.claude/cc-cream-state.json` (session samples for the burn projection and drop detection). See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## Requirements

- **Node.js** — already present; Claude Code is a Node app.
- **Claude Code ≥ 2.1.132**. That release fixed the status line's `context_window` token counts, which until then reported cumulative session totals instead of current context usage, so `ctx` and the token segments read wrong numbers on older versions (Claude Code changelog, 2.1.132).

## Platform support

macOS and Linux. Windows is a planned fast-follow.

## Install

### Option 1 — Claude Code plugin (recommended)

```bash
/plugin marketplace add https://gitlab.com/bart-turczynski/claude-plugins.git
/plugin install cc-cream
```

On the first session after install cc-cream auto-wires its `statusLine` into `~/.claude/settings.json`. It only does this when the slot is free — it never overwrites a statusLine you set for something else, and it never re-adds the bar after you remove it.

If you already have a statusLine and want to replace it with cc-cream's:
```
/cc-cream:setup
```

Updates are automatic: `/plugin update` drops a new version into the cache; the next render picks it up.

### Option 2 — npm

```bash
npm install -g cc-cream
cc-cream-setup
```

Or without a global install:
```bash
npx -y -p cc-cream cc-cream-setup
```

### Option 3 — Manual

Download or clone the repository, then run the consent installer:

```bash
git clone https://gitlab.com/bart-turczynski/cc-cream.git
node cc-cream/plugin/src/install.js
```

The installer detects an existing `statusLine` and asks before replacing it, preserves any `padding` you have set, and is idempotent.

After install, Claude Code must be **trusted** for the directory (if prompted) and you may need to **restart** for the bar to appear.

> **Pick one install method.** If you wire cc-cream via npm/manual and then install the plugin, run `/cc-cream:setup` to switch to the auto-updating plugin path. Nothing breaks either way — it just stays on whichever method wired it.

## Uninstall

Plugin users — run in this order:
```
/cc-cream:uninstall
/plugin uninstall cc-cream
```

npm / manual users:
```bash
cc-cream-setup --uninstall
```

Add `--purge` to either to also remove your `~/.claude/cc-cream.json` config. See [UNINSTALL.md](UNINSTALL.md) for edge cases and manual cleanup.

## Configuration

### Toggle segments

**Plugin users** — pass flags directly to `/cc-cream:setup`:
```
/cc-cream:setup --hide 5h,7d,peak
/cc-cream:setup --show all --hide peak
/cc-cream:setup --show effort,thinking
```

**npm / manual users** — same flags via `cc-cream-setup`:
```bash
cc-cream-setup --hide 5h,7d,peak
cc-cream-setup --show all
```

`--show all` re-enables everything. `--hide` overrides `--show` when both name the same segment. Valid segment names: `ctx` `cache` `write` `ttl` `miss` `effort` `thinking` `api_ratio` `tokens_in` `tokens_out` `cost` `5h` `7d` `burn` `peak` `model` `session_name`.

### Set config values

`--set key=value` sets any config field. Multiple `--set` flags are allowed in one call.

```
# flip percentage direction
/cc-cream:setup --set percentage=remaining

# set a fixed-token ceiling for ctx warnings (useful on large-context models)
/cc-cream:setup --set ctx.basis=ceiling --set ctx.ceiling=100000

# tighten color thresholds
/cc-cream:setup --set ctx.amber=20 --set ctx.orange=30 --set ctx.red=40

# adjust rate-limit warning bands
/cc-cream:setup --set 5h.amber=80 --set 5h.red=95
```

npm / manual users replace `/cc-cream:setup` with `cc-cream-setup`.

Top-level keys: `percentage` (`consumed`|`remaining`), `numbers` (`compact`|`exact`), `ttl` (`auto`|`60`|`5`). Per-segment dot-paths: `segment.field` — e.g. `ctx.ceiling`, `ctx.basis`, `5h.amber`. Full field reference in [CONFIGURATION.md](CONFIGURATION.md).

The flags write to `~/.claude/cc-cream.json`; the bar reflects the change on the next render.

### Fine-tuning

Every display decision is also configurable by hand in `~/.claude/cc-cream.json` — thresholds, row assignments, color bands, TTL mode, and more. Run the doctor after editing to catch typos:
```bash
cc-cream-setup --check-config
```

The statusLine refresh interval lives in `~/.claude/settings.json`: set `refreshInterval` (seconds, default 60) on the statusLine entry, and cc-cream keeps your value through setup and plugin updates. Only a number of 1 or more is kept; anything else (0, a negative number, a quoted "15") is reset to 60.

Full reference: [CONFIGURATION.md](CONFIGURATION.md).

## Troubleshooting

cc-cream degrades silently — missing or malformed data hides the segment rather than crashing. When the bar is unexpectedly empty or shorter than expected:

```bash
export CC_CREAM_DEBUG=1   # then trigger a render in Claude Code
```

Each render appends a diagnostic line to `~/.claude/cc-cream-debug.log` (override with `CC_CREAM_DEBUG_LOG`) listing which segments rendered, which were dropped, the resolved TTL, and stdin size. Unset to turn off.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). The runtime uses only Node built-ins — no runtime dependencies.

## Citation

Each release is archived on Zenodo. Cite the concept DOI
[10.5281/zenodo.24837520](https://doi.org/10.5281/zenodo.24837520) to
refer to cc-cream in general; it always resolves to the latest release.
Use the version-specific DOI shown on the [Zenodo
record](https://doi.org/10.5281/zenodo.24837520) for a particular release,
or see [`CITATION.cff`](https://gitlab.com/bart-turczynski/cc-cream/-/blob/main/CITATION.cff).

## License

MIT — see [LICENSE](LICENSE).
