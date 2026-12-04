# Configuration Reference — cc-cream

Configuration lives at `~/.claude/cc-cream.json`. It is strict JSON with no comments. **Every field falls back to its built-in default if missing or malformed** — a typo degrades one value rather than breaking the bar; a whole-file parse error falls back to all defaults.

## Configuring from the command line

All three flags write to `~/.claude/cc-cream.json` and are idempotent — re-running makes no further change when the config already matches. Plugin users pass them to `/cc-cream:setup`; npm / manual users pass them to `cc-cream-setup`.

### --show / --hide — toggle segments

```
/cc-cream:setup --hide 5h,7d,peak
/cc-cream:setup --show all --hide peak
/cc-cream:setup --show effort,thinking
```

`--show all` re-enables everything. When both flags name the same segment, `--hide` wins.

### --set — set any config field

`--set key=value` accepts top-level keys and `segment.field` dot-paths. Multiple `--set` flags are allowed in one call.

```
# flip percentage direction
/cc-cream:setup --set percentage=remaining

# switch ctx warnings to a fixed-token ceiling (useful on large-context models)
/cc-cream:setup --set ctx.basis=ceiling --set ctx.ceiling=100000

# tighten color thresholds on ctx
/cc-cream:setup --set ctx.amber=20 --set ctx.orange=30 --set ctx.red=40

# raise rate-limit warning bands
/cc-cream:setup --set 5h.amber=80 --set 5h.red=95
```

Top-level keys accepted by `--set`: `percentage`, `numbers`, `ttl`.
Per-segment dot-paths: `segment.field` — any field listed in the segment catalog below (e.g. `ctx.ceiling`, `ctx.basis`, `5h.amber`, `peak.lead`).
Invalid keys and out-of-domain values exit non-zero with an error message; use `--check-config` to validate the result.

## Hand-editing

Run the doctor after editing by hand to catch typos and out-of-domain values:
```bash
cc-cream-setup --check-config
```

The statusLine refresh interval lives in `settings.json`, not here: set `refreshInterval` (seconds, default 60) on the statusLine entry, and cc-cream keeps your value through setup and plugin updates. Only a number of 1 or more is kept; anything else (0, a negative number, a quoted "15") is reset to 60.

## Default config

```json
{
  "numbers": "compact",
  "ttl": "auto",
  "percentage": "consumed",
  "segments": {
    "ctx":          { "on": true, "row": 1, "order": 2, "amber": 30, "orange": 40, "red": 50, "basis": "window", "ceiling": 200000, "display": "basis" },
    "cache":        { "on": true, "row": 1, "order": 3, "drop": 20, "drop_recover": 80 },
    "write":        { "on": true, "row": 1, "order": 3.5 },
    "ttl":          { "on": true, "row": 1, "order": 4, "amber": 50, "red": 80 },
    "miss":         { "on": true, "row": 1, "order": 4.5, "window": 5 },
    "cost":         { "on": true, "row": 1, "order": 5 },
    "api_ratio":    { "on": true, "row": 1, "order": 6 },
    "tokens_in":    { "on": true, "row": 1, "order": 7 },
    "tokens_out":   { "on": true, "row": 1, "order": 8 },
    "5h":           { "on": true, "row": 2, "order": 1, "amber": 75, "red": 90 },
    "burn":         { "on": true, "row": 2, "order": 1.5 },
    "7d":           { "on": true, "row": 2, "order": 2, "amber": 75, "red": 90 },
    "peak":         { "on": true, "row": 2, "order": 3, "start": 5, "end": 11, "lead": 60 },
    "model":        { "on": true, "row": 3, "order": 0.5 },
    "thinking":     { "on": true, "row": 3, "order": 0.6 },
    "effort":       { "on": true, "row": 3, "order": 0.7 },
    "session_name": { "on": true, "row": 3, "order": 1 }
  }
}
```

## Global keys

- `numbers`: `compact` (e.g. `38k`) or `exact` (`38000`) for token magnitudes.
- `ttl`: cache time-to-live used to color the `ttl` segment when Claude Code does not report it — `auto` (recommended), `60`, or `5` minutes. `auto` infers from rate-limit data when available. Precedence: stdin's `prompt_cache` (Claude Code ≥ 2.1.251; Claude Code changelog, 2.1.251) wins, then `FORCE_PROMPT_CACHING_5M`, then this pin, then `auto`. The env var and the pin decide the whole countdown when `prompt_cache` is absent (older Claude Code, or before the first response) or unusable (malformed, or an `expires_at` more than 65 minutes ahead), and the color band when `prompt_cache` reports a `ttl` other than `5m` or `1h`.
- `percentage`: `consumed` (default) counts up — `ctx:19%` means 19% of the context is used (see `ctx` below for which window), `5h:67%` means 67% of the 5h budget is gone. `remaining` flips the budget/occupancy segments to count down (`ctx:81%`, `5h:33%`). Only `ctx`, `5h`, and `7d` flip; `cache%` (a hit-rate, not a budget) and `ttl` (a countdown) are unaffected. Thresholds are always expressed in consumed terms regardless of this setting.

## Per-segment keys

Every segment accepts:
- `on` (boolean) — whether to show the segment
- `row` (1, 2, or 3) — which row to place it on
- `order` (any number) — lower = further left within the row

Colored segments additionally accept threshold keys. Thresholds mark the **lower bound** where that color begins.

## Segment catalog

| Segment | Row | Example | Meaning | Color |
|---|---|---|---|---|
| `ctx` | 1 | `ctx:19% [38k]` | context occupancy as `/context` shows it (auto-compact window on CC ≥ 2.1.336, full window with auto-compact off; Claude Code changelog, 2.1.336) + input-token magnitude | `<30` green · `30–40` amber · `40–50` orange · `≥50` red |
| `cache` | 1 | `cache:95%` | last-turn cache hit rate (reads / total tokens) | neutral; **red** on a sharp drop (see below) |
| `write` | 1 | `write:4%` | last-turn cache creation rate (new writes / total tokens) | neutral |
| `ttl` | 1 | `ttl:52` · `ttl:cold` | minutes left before the prompt cache expires; `cold` once it has | `<50%` green · `50–80%` amber · `≥80%` red; `cold` neutral |
| `miss` | 1 | `miss:tools_changed` | cause of a prompt-cache miss in the last few minutes (requires CC ≥ 2.1.260; Claude Code changelog, 2.1.260) | red; hidden when no recent miss |
| `cost` | 1 | `~$4.50` | session cost incl. subagents; `~` = CC's estimate | neutral; hidden when zero |
| `api_ratio` | 1 | `∿ api:74%` | fraction of wall time spent on API calls | neutral |
| `tokens_in` | 1 | `in:30k` | input tokens in the context window | neutral |
| `tokens_out` | 1 | `out:452` | output tokens of the latest API call | neutral |
| `5h` | 2 | `5h:23% ↺ 2h14m` | 5-hour rate-limit window + reset countdown | `≥75` amber · `≥90` red |
| `burn` | 2 | `~38m` | estimated minutes until 5h cap at current pace | neutral; hidden when ETA > 5h or no prior sample |
| `7d` | 2 | `7d:41% ↺ 4d` | weekly rate-limit window + reset countdown | same as 5h |
| `peak` | 2 | `peak until 11:00` · `peak in 47m` | weekday Pacific-time window where 5h drains faster | amber; hidden outside window |
| `model` | 3 | `Sonnet 4.6` | current model name | none |
| `session_name` | 3 | `My project session` | conversation name from CC | none |
| `effort` | 3 | `effort:high` | reasoning effort level | neutral |
| `thinking` | 3 | `think:on` | thinking mode indicator | neutral |

All segments default to **on**. Use `--hide` / `--show` (see above) or set `"on": false` in `~/.claude/cc-cream.json` to hide any you don't need.

Any segment hides cleanly when its source field is absent — API users have no `rate_limits`; `current_usage` is null right after `/compact`; etc.

Row 2 is hidden entirely for API users (no `rate_limits` in stdin). Row 3 suppresses itself when all its segments are hidden.

## Row 1 layout

Row 1 has two zones separated by ` | `:

```
[ctx · cache · write · ttl · miss · api_ratio · tokens_in · tokens_out] | [cost]
```

Segments within the left zone are also separated by ` | `, and the zone sorts by `order`. A segment set to `row: 1` that no zone names joins the left zone, so it needs no zone entry, and lands there by its `order`. With the default orders, `model`, `thinking`, `effort`, `5h`, `session_name` and `burn` land left of `ctx`, and `7d` and `peak` land right of it. A higher `order` moves a segment further right, but it stays in the left zone, so it never lands right of `cost`.

## `ctx` — specific keys

- `basis`: `window` (default) colors based on Claude Code's own `used_percentage`, the figure `/context` shows. Since Claude Code 2.1.336 that figure counts against the auto-compact window (near 400K on most current 1M models), or against the full `context_window_size` when auto-compact is off; before 2.1.336 it was always the full window (Claude Code changelog, 2.1.336). `ceiling` colors based on `total_input_tokens / ceiling`, so the warning fires at the same absolute token count on any window size.
- `ceiling`: token count the `ceiling` basis measures against. Default `200000`.
- `display`: which % the segment shows; the color always follows `basis`.
  - `basis` (default) shows the % the color uses, so number and color agree.
  - `window` always shows `used_percentage`; under `basis: "ceiling"` it still colors by the ceiling.
  - `full` shows `round(total_input_tokens × 100 / context_window_size)`, the fill of the whole window. When either field is missing or not a positive number it falls back to `used_percentage`.

  `basis` and `window` show the same figure under `basis: "window"`.

Thresholds — default: `amber: 30`, `orange: 40`, `red: 50` (percent consumed). Under `basis: "window"` they apply to `used_percentage`, so since 2.1.336 (Claude Code changelog, 2.1.336) they track the auto-compact window: on a ~400K window, about 120K, 160K and 200K tokens. With auto-compact off they track the full window.

## `cache` — drop detection

The `cache` segment stays neutral while the hit rate is healthy, but turns **red** when it falls sharply from one turn to the next — a cue that the prompt cache was just invalidated. Relies on per-session state, so it only fires when `session_id` is present in stdin.

- `drop`: percentage-point fall from the previous turn that trips red. Default `20` (95% → 74% trips; 95% → 80% does not).
- `drop_recover`: once tripped, the segment stays red until the hit rate climbs back to at least this value. Default `80`.

## `ttl` — source and thresholds

With Claude Code ≥ 2.1.251, stdin carries `prompt_cache` (Claude Code changelog, 2.1.251) and `ttl` reads it: a warm cache counts down to its `expires_at`, colored against its own `ttl` (`5m` or `1h`). When the cache is cold (not warm, or past `expires_at`), the segment reads `ttl:cold`, uncolored, once caching has been seen this session, and hides before that. Without a usable `prompt_cache` (older Claude Code, before the first response, a malformed object, or an `expires_at` more than 65 minutes ahead), `ttl` infers the window from the global `ttl` key and counts down from the last API activity. Set `CC_CREAM_DEBUG=1` to see which source drew the bar: the debug log names the countdown source as `ttlSource=prompt_cache` or `ttlSource=inferred`, and the color band's source as `ttlBand=` (inferred when `prompt_cache.ttl` is neither `5m` nor `1h`).

Default: `amber: 50`, `red: 80` (percent of the TTL consumed).

## `miss` — cache-miss cause

Requires Claude Code ≥ 2.1.260 (Claude Code changelog, 2.1.260). After a prompt-cache miss, `miss` shows what Claude Code says caused it, in red, with several causes joined by `+` (`miss:tools_changed+system_prompt_changed`). When Claude Code found no cause it reads `miss:?`. It hides once the miss is older than `window` minutes, and whenever `prompt_cache` is absent.

- `window`: minutes a miss stays shown. Default `5`.

## `5h` / `7d` — thresholds

Default: `amber: 75`, `red: 90` (absolute `used_percentage`).

## `peak` — specific keys

- `start` / `end`: hours in Pacific time (0–23, exclusive end) bounding Anthropic's faster-drain window. Defaults `5`–`11`. Weekday-only (Mon–Fri) and the `America/Los_Angeles` timezone are hardcoded policy facts, not config.
- `lead`: minutes before `start` that the approaching countdown appears. Default `60`. Inside the window the segment reads `peak until HH:MM` (the window's close in **your local timezone**); in the `lead` minutes before it opens, it counts down `peak in Nm`.
