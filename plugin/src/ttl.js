import { isNum, numOr } from './utils.js';

const envOn = (v) => typeof v === 'string' && v !== '' && v !== '0' && v.toLowerCase() !== 'false';

export function hasWindow(rl) {
  return !!(rl && typeof rl === 'object' && (rl.five_hour || rl.seven_day));
}

function overCap(rl) {
  return [rl.five_hour, rl.seven_day].some((w) => w && numOr(w.used_percentage, 0) >= 100);
}

export function resolveTtl({ rateLimits, config, env }) {
  const e = env || {};
  // FORCE override wins over the rest of the inference (PRD §10). A usable
  // prompt_cache outranks all of it; see promptCacheTtl() and buildSegments().
  if (envOn(e.FORCE_PROMPT_CACHING_5M)) return 5;
  // Explicit config pin.
  const pin = config ? config.ttl : 'auto';
  if (pin === 5) return 5;
  if (pin === 60) return 60;
  // auto resolution.
  if (hasWindow(rateLimits)) {
    return overCap(rateLimits) ? 5 : 60; // subscriber
  }
  return envOn(e.ENABLE_PROMPT_CACHING_1H) ? 60 : 5; // API user
}

// The longest TTL (1h) plus 5 minutes of clock slack: an `expires_at` further
// ahead than this (milliseconds, garbage) is unusable.
const MAX_AHEAD_MS = 65 * 60000;

// stdin's `prompt_cache` (Claude Code 2.1.251+), read as the TTL source. Returns
// null — fall back to the inference above — when it is absent or its TTL fields
// are malformed: not an object, `warm` not a boolean, `expires_at` neither a
// number nor null, or more than MAX_AHEAD_MS past `now`. `ttlMin` is null for a
// `ttl` other than "5m" or "1h".
export function promptCacheTtl(pc, now) {
  if (!pc || typeof pc !== 'object' || Array.isArray(pc)) return null;
  if (typeof pc.warm !== 'boolean') return null;
  const exp = pc.expires_at;
  if (exp != null && !isNum(exp)) return null;
  if (isNum(exp) && exp * 1000 - now > MAX_AHEAD_MS) return null;
  return {
    warm: pc.warm,
    expiresMs: isNum(exp) ? exp * 1000 : null,
    ttlMin: pc.ttl === '5m' ? 5 : pc.ttl === '1h' ? 60 : null,
    observed: pc.caching_observed === true,
  };
}
