/**
 * Thinking-effort (reasoning) configuration.
 *
 * One config describes the reasoning levels a bridge model (or model group)
 * advertises to DSH, plus the level used when the caller names none:
 *
 *   { levels: ["off", "low", "medium", "high"], default: "high" }
 *
 *  - `levels` is a subset of THINKING_LEVELS in canonical escalation order.
 *    An empty list means "explicitly offer no thinking control" (a model group
 *    uses that to opt out of inheriting its members' levels).
 *  - `default` is one of `levels`; "off" (or an absent value) leaves the
 *    provider's own default in effect: no reasoning_effort is sent until DSH
 *    names a non-off level.
 *
 * The same config is used by the settings store (wire -> config), the adapter
 * (pi-ai model reasoning metadata), and the bridge (forwarding and clamping
 * reasoning_effort for group members and model groups).
 *
 * @module dsh-connect-all/thinking
 */

/** Every pi-ai thinking level, in escalation order. */
export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

/** The levels offered by the "base" preset. */
export const THINKING_BASE_LEVELS = ["off", "low", "medium", "high"];

/** The levels offered by the "full" preset. */
export const THINKING_FULL_LEVELS = [...THINKING_LEVELS];

/** Levels that actually ask the provider to think. */
export const THINKING_ACTIVE_LEVELS = THINKING_LEVELS.filter((level) => level !== "off");

/**
 * Validate and canonicalize one thinking config.
 * @param {unknown} input raw config from settings or a group definition
 * @returns {{levels: string[], default?: string} | null} null when the value is not a config
 */
export function normalizeThinkingConfig(input) {
	if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
	if (!Array.isArray(input.levels)) return null;
	const raw = input.levels;
	const seen = new Set();
	for (const value of raw) {
		if (typeof value !== "string") continue;
		const level = value.trim().toLowerCase();
		if (THINKING_LEVELS.includes(level)) seen.add(level);
	}
	// A list of only unrecognized values is malformed; an explicitly empty list
	// (or one that names only "off") means "no thinking control".
	if (raw.length > 0 && seen.size === 0) return null;
	const levels = THINKING_LEVELS.filter((level) => seen.has(level));
	if (!levels.some((level) => level !== "off")) return { levels: [] };
	const rawDefault = typeof input.default === "string" ? input.default.trim().toLowerCase() : "";
	if (rawDefault.length > 0 && levels.includes(rawDefault)) return { levels, default: rawDefault };
	return { levels };
}

/**
 * Normalize a wire -> config map, dropping malformed entries.
 * @param {unknown} input raw map from settings
 * @returns {Record<string, {levels: string[], default?: string}>}
 */
export function normalizeThinkingMap(input) {
	if (input === null || typeof input !== "object" || Array.isArray(input)) return {};
	const out = {};
	for (const [wire, config] of Object.entries(input)) {
		if (typeof wire !== "string" || wire.length === 0) continue;
		const normalized = normalizeThinkingConfig(config);
		if (normalized !== null) out[wire] = normalized;
	}
	return out;
}

/** Whether a config offers at least one level that makes the model think. */
export function hasThinkingLevels(config) {
	return Array.isArray(config?.levels) && config.levels.some((level) => level !== "off");
}

/**
 * The pi-ai `thinkingLevelMap` for a config: every level a model offers maps
 * to itself; levels it does not offer are masked with `null`. `off` is left
 * unmapped when offered so pi-ai omits reasoning_effort for it instead of
 * sending the literal "off" spelling.
 * @param {{levels: string[]}} config
 * @returns {Record<string, string | null> | undefined}
 */
export function thinkingLevelMap(config) {
	if (!hasThinkingLevels(config)) return undefined;
	const map = {};
	for (const level of THINKING_ACTIVE_LEVELS) {
		map[level] = config.levels.includes(level) ? level : null;
	}
	if (!config.levels.includes("off")) map.off = null;
	return map;
}

/**
 * The effort a request that names none should run at. Only an explicit
 * non-off default is materialized; "off"/absent keeps the provider default.
 * @param {{levels: string[], default?: string}} config
 * @returns {string | undefined}
 */
export function thinkingDefault(config) {
	if (!hasThinkingLevels(config)) return undefined;
	const level = typeof config.default === "string" ? config.default : "";
	return level.length > 0 && level !== "off" && config.levels.includes(level) ? level : undefined;
}

/**
 * Pick the requested level, or the closest level the config offers. A config
 * without thinking levels leaves the request untouched (the upstream decides).
 * @param {{levels: string[]} | null | undefined} config
 * @param {string | undefined} requested
 * @returns {string | undefined}
 */
export function clampThinkingLevel(config, requested) {
	if (typeof requested !== "string" || requested.length === 0) return undefined;
	const level = requested.trim().toLowerCase();
	if (!THINKING_LEVELS.includes(level)) return level;
	if (!hasThinkingLevels(config)) return level;
	if (level === "off") return "off";
	if (config.levels.includes(level)) return level;
	const start = THINKING_LEVELS.indexOf(level);
	for (let i = start; i < THINKING_LEVELS.length; i += 1) {
		if (config.levels.includes(THINKING_LEVELS[i])) return THINKING_LEVELS[i];
	}
	for (let i = start - 1; i >= 0; i -= 1) {
		if (config.levels.includes(THINKING_LEVELS[i])) return THINKING_LEVELS[i];
	}
	return "off";
}

/**
 * The reasoning_effort value to send upstream for a request, or undefined
 * when the parameter should be omitted (an "off" result).
 * @param {{levels: string[]} | null | undefined} config
 * @param {string | undefined} requested
 * @returns {string | undefined}
 */
export function reasoningEffortFor(config, requested) {
	const level = clampThinkingLevel(config, requested);
	return level === undefined || level === "off" ? undefined : level;
}

/**
 * A model group's effective thinking config.
 *
 *  - an explicit group config wins (`{ levels: [] }` opts out entirely);
 *  - otherwise the group inherits the levels every member advertises: a member
 *    without thinking levels leaves the group with none (the request may hit
 *    that member, so advertising levels it cannot take would be wrong);
 *  - the inherited default is "off" (the provider default) unless the group
 *    sets one itself.
 * @param {{thinking?: unknown, models?: string[]}} group
 * @param {Record<string, {levels: string[], default?: string}>} [thinkingMap]
 * @returns {{levels: string[], default?: string} | undefined}
 */
export function groupThinking(group, thinkingMap) {
	if (group?.thinking !== undefined) {
		const explicit = normalizeThinkingConfig(group.thinking);
		return explicit ?? { levels: [] };
	}
	const members = Array.isArray(group?.models) ? group.models : [];
	if (members.length === 0) return undefined;
	const configs = members.map((wire) => normalizeThinkingConfig(thinkingMap?.[wire]));
	if (configs.some((config) => !hasThinkingLevels(config))) return undefined;
	const levels = THINKING_LEVELS.filter((level) => configs.every((config) => config.levels.includes(level)));
	return hasThinkingLevels({ levels }) ? { levels } : undefined;
}
