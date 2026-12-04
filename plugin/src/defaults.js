// The segment registry: the one table every segment is defined in. Each entry
// carries its id, its row-1 `zone` and its config defaults; DEFAULTS.segments
// and ROW1_ZONES below are derived from it. Its render function lives in
// segments.js under the same id.
//
// Entry order is load-bearing: it is DEFAULTS.segments' key order, which breaks
// `order` ties on rows 2 and 3, drives the mergeConfig loop and `--show all`.
//
// `zone` places the segment on row 1, which renders as visual zones separated
// by " | " (PRD §4.3): 0 is the main zone, 1 the cost zone. `null` means no
// zone; render.js puts such a segment in zone 0 when it is moved to row 1.
//
// In the defaults, each colored segment names the LOWER BOUND where a color
// begins; the color function tests `red` first, then `orange` (ctx only), then
// `amber`, else green.
const REGISTRY = [
  { id: 'model', zone: null, defaults: { on: true, row: 3, order: 0.5 } },
  // `basis` picks the fullness reference the color (and, by default, the
  // shown %) measures against: 'window' = Claude Code's own used_percentage,
  // the figure /context shows (since 2.1.336 measured against the auto-compact
  // window, or the full window when auto-compact is off); 'ceiling' =
  // total_input_tokens / `ceiling`, so the warning fires at a fixed absolute
  // size on any window. `display` governs the shown %: 'basis' tracks the
  // coloring basis (number and color agree), 'window' pins it to
  // used_percentage regardless, 'full' shows total_input_tokens /
  // context_window_size, the whole window, falling back to used_percentage
  // (PRD §4.4).
  { id: 'ctx', zone: 0, defaults: { on: true, row: 1, order: 2, amber: 30, orange: 40, red: 50, basis: 'window', ceiling: 200000, display: 'basis' } },
  { id: 'cache', zone: 0, defaults: { on: true, row: 1, order: 3, drop: 20, drop_recover: 80 } },
  { id: 'ttl', zone: 0, defaults: { on: true, row: 1, order: 4, amber: 50, red: 80 } },
  // miss: the last prompt-cache miss and its cause, from stdin's prompt_cache,
  // shown for `window` minutes after it happened.
  { id: 'miss', zone: 0, defaults: { on: true, row: 1, order: 4.5, window: 5 } },
  { id: 'cost', zone: 1, defaults: { on: true, row: 1, order: 5 } },
  { id: '5h', zone: null, defaults: { on: true, row: 2, order: 1, amber: 75, red: 90 } },
  { id: '7d', zone: null, defaults: { on: true, row: 2, order: 2, amber: 75, red: 90 } },
  // peak: amber peak-window indicator (PRDv2 §2). start/end are Pacific-time
  // hours (0–23, exclusive end); weekday (Mon–Fri) and the America/Los_Angeles
  // timezone are hardcoded policy facts, not config. Inside the window it reads
  // "peak until HH:MM" (local close time); the `lead` minutes before it opens it
  // counts down "peak in Nm".
  { id: 'peak', zone: null, defaults: { on: true, row: 2, order: 3, start: 5, end: 11, lead: 60 } },
  { id: 'burn', zone: null, defaults: { on: true, row: 2, order: 1.5 } },
  { id: 'effort', zone: null, defaults: { on: true, row: 3, order: 0.7 } },
  { id: 'thinking', zone: null, defaults: { on: true, row: 3, order: 0.6 } },
  { id: 'api_ratio', zone: 0, defaults: { on: true, row: 1, order: 6 } },
  { id: 'session_name', zone: null, defaults: { on: true, row: 3, order: 1 } },
  { id: 'write', zone: 0, defaults: { on: true, row: 1, order: 3.5 } },
  { id: 'tokens_in', zone: 0, defaults: { on: true, row: 1, order: 7 } },
  { id: 'tokens_out', zone: 0, defaults: { on: true, row: 1, order: 8 } },
];

// Built-in defaults (PRD §6, minus the dropped `width` key — §14.2).
export const DEFAULTS = {
  numbers: 'compact',     // 'compact' | 'exact'
  ttl: 'auto',            // 'auto' | 60 | 5
  percentage: 'consumed', // 'consumed' | 'remaining' — display-only flip of ctx/5h/7d (PRDv2 §3)
  segments: Object.fromEntries(REGISTRY.map(({ id, defaults }) => [id, defaults])),
};

// Row 1's zones, each listing its members by default `order` (a stable sort, so
// a tie keeps registry order). Within a zone, list position breaks a config
// `order` tie. Empty zones drop out, so a model-only bar is just the name with
// no separators.
export const ROW1_ZONES = [0, 1].map((zone) =>
  REGISTRY.filter((s) => s.zone === zone)
    .sort((a, b) => a.defaults.order - b.defaults.order)
    .map((s) => s.id),
);

export const ANSI = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  amber: '\x1b[33m',
  orange: '\x1b[38;5;208m',
};
