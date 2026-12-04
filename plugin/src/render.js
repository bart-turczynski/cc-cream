import { ROW1_ZONES } from './defaults.js';
import { renderSegments } from './segments.js';
import { promptCacheTtl, resolveTtl } from './ttl.js';
import { paint } from './utils.js';

// Build the raw segment map (id → {text,color}|null) plus the resolved ttlMin
// and where the countdown (`ttlSource`) and its band minutes (`ttlBand`) came
// from. Shared by render() and the CC_CREAM_DEBUG diagnostics so the segment
// logic runs through exactly one path. `ttlAnchorMs` is injected by the I/O
// layer. A usable stdin `prompt_cache` drives the countdown, and its `ttl` the
// band when it is "5m" or "1h"; otherwise the inference (FORCE_PROMPT_CACHING_5M,
// the `ttl` pin, auto) supplies them.
export function buildSegments(data, cfg, env, now, prevSessionState = null, ttlAnchorMs = null) {
  const inferred = resolveTtl({ rateLimits: data?.rate_limits, config: cfg, env });
  const pc = promptCacheTtl(data?.prompt_cache, now);
  const ttlSource = pc ? 'prompt_cache' : 'inferred';
  const ttlBand = pc?.ttlMin != null ? 'prompt_cache' : 'inferred';
  const ttlMin = pc?.ttlMin ?? inferred;
  // CC_CREAM_TZ is an internal test/diagnostic seam, not a documented config key.
  const tz = env?.CC_CREAM_TZ || 'America/Los_Angeles';
  return { ttlMin, ttlSource, ttlBand, segs: renderSegments(data, cfg, ttlMin, now, prevSessionState, tz, ttlAnchorMs) };
}

// Assemble enabled+visible segments into up to three rows. `ttlAnchorMs` (the
// resolved cache-window reset time) is computed by the I/O layer and injected so
// render and the segments stay free of filesystem access.
export function render(data, cfg, env, now, prevSessionState = null, ttlAnchorMs = null) {
  const { segs } = buildSegments(data, cfg, env, now, prevSessionState, ttlAnchorMs);

  const visible = (id, row) => cfg.segments[id]?.on && segs[id] && cfg.segments[id].row === row;
  const byOrder = (a, b) => cfg.segments[a].order - cfg.segments[b].order;
  const draw = (id) => paint(segs[id].text, segs[id].color);

  // A row-1 segment that no zone names still lands on row 1: it joins the main zone
  // (ROW1_ZONES[0], registry zone 0), which sorts by `order` like every zone does.
  const zoned = new Set(ROW1_ZONES.flat());
  const unzoned = Object.keys(cfg.segments).filter((id) => !zoned.has(id));
  const zones = ROW1_ZONES.map((zone, i) => (i === 0 ? [...zone, ...unzoned] : zone));

  const row1 = zones.map((zone) => zone.filter((id) => visible(id, 1)).sort(byOrder).map(draw).join(' | '))
    .filter((z) => z.length > 0)
    .join(' | ');

  const row2 = Object.keys(cfg.segments)
    .filter((id) => visible(id, 2))
    .sort(byOrder)
    .map(draw)
    .join(' | ');

  const row3 = Object.keys(cfg.segments)
    .filter((id) => visible(id, 3))
    .sort(byOrder)
    .map(draw)
    .join(' | ');

  return [row1, row2, row3].filter((r) => r.length > 0).join('\n');
}
