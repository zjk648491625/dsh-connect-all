/**
 * The free pool: `free/auto`, `free/smart`, `free/fast`.
 *
 * These are not vendors. Each one is a *view over the vendors already
 * connected*: the models their free quota covers, ordered so the soonest-resetting
 * quota is tried first, with a source cooling down until its reset once it
 * reports a limit. The heavy lifting is the ported `free/pool.js` (candidate
 * selection, ordering, cooldown); this module adapts it to the plugin's own
 * provider list and exposes the three model ids to the bridge.
 *
 * @module dsh-connect-freellmapi/freepool
 */

import { activeEntries, loadCatalog } from "./free/catalog.js";
import { FREE_PREFIX, TIERS, loadPoolState, poolCandidates, poolOrder, savePoolState } from "./free/pool.js";

/** Human labels for the three tiers. */
export const TIER_LABELS = {
	auto: { zh: "免费池 · 全部免费模型", en: "Free pool · every free model" },
	smart: { zh: "免费池 · 只要大模型", en: "Free pool · large models only" },
	fast: { zh: "免费池 · 小而快", en: "Free pool · small and fast" }
};

/**
 * Build the pool's source list from the providers this plugin already adopted.
 * Only providers that carry a key (or are local) can serve the pool.
 */
export function poolSourcesFrom(providers, modelsByProvider) {
	const out = [];
	for (const provider of providers) {
		if (provider === null || typeof provider !== "object") continue;
		if (provider.enabled === false) continue;
		const models = modelsByProvider.get(provider.id) ?? [];
		if (models.length === 0) continue;
		out.push({
			id: provider.id,
			name: provider.name ?? provider.id,
			models: models.map((model) => ({ id: model.id, name: model.name ?? model.id })),
			local: provider.local === true || provider.baseUrl?.startsWith("http://127.0.0.1") === true,
			custom: provider.freeCycle !== undefined ? { cycle: provider.freeCycle } : undefined
		});
	}
	return out;
}

/**
 * Compute the three tiers' member lists right now.
 * @returns {Promise<Record<string, Array<{alias: string, source: string, model: string}>>>}
 */
export async function computeTiers({ home, providers, modelsByProvider, config = {} }) {
	const sources = poolSourcesFrom(providers, modelsByProvider);
	const state = await loadPoolState(home);
	let catalog;
	try {
		catalog = await loadCatalog(home);
	} catch {
		catalog = { entries: [] };
	}
	const entries = activeEntries(catalog);
	const candidates = poolCandidates(sources, entries, config, state);
	const out = {};
	for (const tier of TIERS) {
		out[tier] = poolOrder(candidates, tier, state).map((candidate) => ({
			alias: candidate.alias,
			source: candidate.source,
			model: candidate.model
		}));
	}
	return out;
}

/** The model ids the pool exposes, given which tiers currently have members. */
export function poolModelIds(tiers) {
	return TIERS
		.filter((tier) => (tiers[tier] ?? []).length > 0)
		.map((tier) => `${FREE_PREFIX}/${tier}`);
}

/**
 * Resolve one `free/<tier>` request to a concrete provider model, skipping any
 * source that is currently cooling down.
 *
 * @returns {{alias: string, source: string, model: string} | undefined}
 */
export async function resolvePoolMember({ home, providers, modelsByProvider, config = {}, tier }) {
	const sources = poolSourcesFrom(providers, modelsByProvider);
	const state = await loadPoolState(home);
	let catalog;
	try {
		catalog = await loadCatalog(home);
	} catch {
		catalog = { entries: [] };
	}
	const candidates = poolCandidates(sources, activeEntries(catalog), config, state);
	const ordered = poolOrder(candidates, tier, state);
	const now = Date.now();
	const usable = ordered.find((candidate) => {
		// `state.cooldown` maps source → epoch ms; a source still cooling is skipped.
		const until = Number(state.cooldown?.[candidate.source] ?? 0);
		return !Number.isFinite(until) || until <= now;
	});
	if (usable === undefined) return undefined;
	return { alias: usable.alias, source: usable.source, model: usable.model };
}

/** Record a rate-limit / exhaustion so that source cools down until its reset. */
export async function coolDownSource({ home, source, until }) {
	const state = await loadPoolState(home);
	state.cooldown = state.cooldown ?? {};
	state.cooldown[source] = until;
	await savePoolState(home, state);
	return state.cooldown;
}

/** Pool state for the settings page. */
export async function poolSnapshot({ home, providers, modelsByProvider, config = {} }) {
	const state = await loadPoolState(home);
	const tiers = await computeTiers({ home, providers, modelsByProvider, config });
	const now = Date.now();
	const cooldowns = Object.entries(state.cooldown ?? {})
		.map(([source, until]) => ({ source, until, active: Number(until) > now }))
		.filter((entry) => entry.active);
	return {
		tiers: Object.fromEntries(TIERS.map((tier) => [tier, tiers[tier] ?? []])),
		models: poolModelIds(tiers),
		cooldowns,
		labels: TIER_LABELS
	};
}

