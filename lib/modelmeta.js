/**
 * Model metadata and selection metrics.
 *
 * FreeLLMAPI publishes a public model catalogue (the free-tier snapshot) at
 * `https://api.freellmapi.co/v1/latest`. Each row carries the model's capability
 * tier (`sizeLabel`), an in-tier `intelligenceRank` and a hand-assigned
 * `speedRank` (1 = fastest). We fetch that catalogue once a day, cache it in
 * the plugin state directory, and match its rows to this plugin's models by
 * provider + model id (or by model id alone as a fallback).
 *
 * The derived metrics are:
 *  - `speed`      0..100 from `speedRank` (percentile; higher = faster)
 *  - `intel`      0..100 from FreeLLMAPI's tier-first intelligence composite
 *                 (`tier*1000 - sqrt(rank)*31`, see their MIT-licensed
 *                 `services/scoring.ts`), normalized by percentile
 *  - `score`      0..100 = stability 50% + speed 25% + intelligence 25%,
 *                 FreeLLMAPI's "balanced" routing weights. Stability is the
 *                 measured success rate of this plugin's own bridge calls; a
 *                 model with no calls yet gets the neutral 50.
 *  - `calls7`     activity: bridge calls in the last 7 days (see modelstats.js)
 *  - `free`       proven free: free catalogue proof, a `:free`/`-free` model id,
 *                 a WorkBuddy `x0.00` billing row, or an exact FreeLLMAPI
 *                 catalogue row (the catalogue only lists free offerings)
 *  - `credits`    credits multiplier when a source reports one (WorkBuddy
 *                 billing `x0.79` → 0.79); free models show 0; several rows for
 *                 the same model are averaged
 *
 * When the catalogue cannot be fetched (offline) the cached copy is used; with
 * no cache the metadata is simply unknown and the metrics degrade to activity
 * and stability.
 *
 * @module dsh-connect-all/modelmeta
 */

import { join } from "node:path";
import { readJson, writeJson } from "./util/fs.js";
import { activeEntries } from "./free/catalog.js";
import { freeProof } from "./free/pool.js";
import { summarizeUsage } from "./modelstats.js";

export const DEFAULT_MODEL_META_URL = "https://api.freellmapi.co/v1/latest";
export const MODEL_META_TTL_MS = 24 * 60 * 60 * 1000;

export const modelMetaPath = (home) => join(home, "modelmeta.json");

/** The catalogue URL; "off" disables network refreshes (cache only). */
export function modelMetaUrl() {
	const raw = process.env.DSH_CONNECT_META_URL;
	if (typeof raw === "string" && raw.trim().length > 0) return raw.trim();
	return DEFAULT_MODEL_META_URL;
}

/** FreeLLMAPI capability tiers; anything else is "no tier" (intelligence unknown). */
const TIER_VALUE = { frontier: 4, large: 3, medium: 2, small: 1 };
export const tierValue = (sizeLabel) => TIER_VALUE[String(sizeLabel ?? "").trim().toLowerCase()] ?? 0;
/** FreeLLMAPI's tier-first, sqrt-compressed intelligence composite (higher is better). */
export function intelligenceComposite(sizeLabel, rank) {
	const r = Number.isFinite(rank) && rank > 0 ? rank : 1000;
	return tierValue(sizeLabel) * 1000 - Math.sqrt(Math.max(1, r)) * 31;
}

/** Parse the downloaded catalogue into the compact cached shape. */
export function parseModelMeta(doc, now = Date.now()) {
	const raw = Array.isArray(doc?.models) ? doc.models : null;
	if (raw === null) return null;
	const models = [];
	for (const row of raw) {
		if (!row || typeof row.modelId !== "string" || row.modelId.trim().length === 0) continue;
		const intel = Number(row.intelligenceRank);
		const speed = Number(row.speedRank);
		models.push({
			platform: typeof row.platform === "string" ? row.platform.trim().toLowerCase() : "",
			modelId: row.modelId.trim(),
			displayName: typeof row.displayName === "string" ? row.displayName : row.modelId,
			sizeLabel: typeof row.sizeLabel === "string" ? row.sizeLabel : "",
			...(Number.isFinite(intel) && intel > 0 ? { intelligenceRank: intel } : {}),
			...(Number.isFinite(speed) && speed > 0 ? { speedRank: speed } : {}),
			...(Number.isFinite(Number(row.contextWindow)) ? { contextWindow: Number(row.contextWindow) } : {}),
			...(typeof row.monthlyTokenBudget === "string" ? { monthlyTokenBudget: row.monthlyTokenBudget } : {})
		});
	}
	return {
		version: typeof doc.version === "string" ? doc.version : "",
		generatedAt: typeof doc.generatedAt === "string" ? doc.generatedAt : new Date(now).toISOString(),
		fetchedAt: typeof doc.fetchedAt === "number" ? doc.fetchedAt : now,
		source: typeof doc.source === "string" ? doc.source : undefined,
		models
	};
}

/** Read the cached catalogue without touching the network. */
export async function readCachedModelMeta(home) {
	try {
		return parseModelMeta(await readJson(modelMetaPath(home)));
	} catch {
		return null;
	}
}

/**
 * Return the cached catalogue, refreshing it when stale or when `force` is set.
 * Never throws: a failed fetch keeps the cached copy and reports `error`.
 */
export async function loadModelMeta(home, {
	force = false,
	fetchImpl = globalThis.fetch,
	url = modelMetaUrl(),
	now = Date.now(),
	timeoutMs = 20_000,
	owner
} = {}) {
	const cached = await readCachedModelMeta(home);
	const fresh = cached !== null && now - (cached.fetchedAt ?? 0) < MODEL_META_TTL_MS;
	if (!force && fresh) return { meta: cached, error: "", fetched: false, skipped: false };
	if (url === "off" || url === "" || typeof fetchImpl !== "function") {
		return { meta: cached, error: "", fetched: false, skipped: true };
	}
	try {
		const response = await fetchImpl(url, {
			headers: { accept: "application/json", "user-agent": "dsh-connect-all" },
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const parsed = parseModelMeta(await response.json(), now);
		if (parsed === null || parsed.models.length === 0) throw new Error("模型目录为空");
		const doc = { ...parsed, fetchedAt: now, source: url };
		await writeJson(modelMetaPath(home), doc, { owner });
		return { meta: doc, error: "", fetched: true, skipped: false };
	} catch (error) {
		return { meta: cached, error: error instanceof Error ? error.message : String(error), fetched: false, skipped: false };
	}
}

const lower = (value) => (typeof value === "string" ? value.toLowerCase() : "");
/** Last path segment of a model id (`vendor/model:free` → `model:free`). */
export function modelTail(modelId) {
	const s = lower(modelId);
	const slash = s.lastIndexOf("/");
	return slash >= 0 ? s.slice(slash + 1) : s;
}
/** Drop an OpenRouter-style trailing `:free`/`:nitro`/`:online` tag. */
export function stripModelTag(modelId) {
	return lower(modelId).replace(/:(?:free|nitro|online|extended|exacto)$/i, "");
}

function lowerBound(sorted, value) {
	let lo = 0;
	let hi = sorted.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (sorted[mid] < value) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}
function upperBound(sorted, value) {
	let lo = 0;
	let hi = sorted.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (sorted[mid] <= value) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}
/** Percentile of `value` among `sorted`, counting worse values plus half the ties (higher is better). */
function percentileHigher(sorted, value) {
	if (sorted.length === 0) return 0;
	const lo = lowerBound(sorted, value);
	const hi = upperBound(sorted, value);
	return ((lo + (hi - lo) / 2) / sorted.length) * 100;
}
/** Percentile of a low-is-better rank (higher score = faster). */
function percentileLowerBetter(sorted, value) {
	if (sorted.length === 0) return 0;
	const lo = lowerBound(sorted, value);
	const hi = upperBound(sorted, value);
	return (((sorted.length - hi) + (hi - lo) / 2) / sorted.length) * 100;
}

function pushTo(map, key, row) {
	if (typeof key !== "string" || key.length === 0) return;
	const list = map.get(key);
	if (list) list.push(row);
	else map.set(key, [row]);
}

/**
 * Precompute lookup tables and 0..100 scores for the catalogue rows.
 */
export function buildMetaIndex(meta) {
	const rows = [];
	for (const m of meta?.models ?? []) {
		const intelComposite = m.intelligenceRank !== undefined && tierValue(m.sizeLabel) > 0
			? intelligenceComposite(m.sizeLabel, m.intelligenceRank)
			: undefined;
		rows.push({ ...m, intelComposite });
	}
	const comps = rows.map((r) => r.intelComposite).filter(Number.isFinite).sort((a, b) => a - b);
	const speeds = rows.map((r) => r.speedRank).filter(Number.isFinite).sort((a, b) => a - b);
	const byKey = new Map();
	const byModel = new Map();
	const byTail = new Map();
	for (const row of rows) {
		row.intelScore = row.intelComposite !== undefined ? Math.round(percentileHigher(comps, row.intelComposite)) : undefined;
		row.speedScore = row.speedRank !== undefined ? Math.round(percentileLowerBetter(speeds, row.speedRank)) : undefined;
		const modelKey = lower(row.modelId);
		const tail = modelTail(row.modelId);
		const base = stripModelTag(row.modelId);
		pushTo(byKey, `${row.platform}|${modelKey}`, row);
		if (base !== modelKey) pushTo(byKey, `${row.platform}|${base}`, row);
		pushTo(byModel, modelKey, row);
		if (base !== modelKey) pushTo(byModel, base, row);
		pushTo(byTail, tail, row);
		if (stripModelTag(tail) !== tail) pushTo(byTail, stripModelTag(tail), row);
	}
	return { rows, byKey, byModel, byTail, updatedAt: meta?.fetchedAt ?? 0 };
}

/** The model id an entry refers to inside its provider (the part after `provider/`). */
export function modelIdOf(entry) {
	if (entry?.kind === "extra" && typeof entry.ownedBy === "string" && entry.wire.startsWith(`${entry.ownedBy}/`)) {
		return entry.wire.slice(entry.ownedBy.length + 1);
	}
	return entry?.wire ?? "";
}

/**
 * Find the catalogue rows that describe this entry.
 * `exact` holds rows whose provider id equals the entry's `ownedBy`.
 */
export function matchMeta(index, entry) {
	if (!index || typeof entry?.wire !== "string") return { rows: [], exact: [] };
	const modelId = lower(modelIdOf(entry));
	const platform = lower(entry.ownedBy);
	if (platform.length > 0) {
		const exact = index.byKey.get(`${platform}|${modelId}`) ?? index.byKey.get(`${platform}|${stripModelTag(modelId)}`) ?? [];
		if (exact.length > 0) return { rows: exact, exact };
	}
	const byModel = index.byModel.get(modelId) ?? index.byModel.get(stripModelTag(modelId)) ?? [];
	if (byModel.length > 0) return { rows: byModel, exact: [] };
	const tail = modelTail(modelId);
	const byTail = index.byTail.get(tail) ?? index.byTail.get(stripModelTag(tail)) ?? [];
	return { rows: byTail, exact: [] };
}

/** Parse `x0.79 credits` → 0.79. */
export function parseCredits(raw) {
	if (typeof raw !== "string") return undefined;
	let text = raw.trim().replace(/\s+credits?$/i, "").trim();
	if (text.length === 0 || /^credits?$/i.test(text)) return undefined;
	text = text.replace(/^x/i, "");
	const value = Number(text);
	return Number.isFinite(value) ? value : undefined;
}

/** Index WorkBuddy bridge catalogues (when this plugin has one) for credits. */
export function buildCreditsIndex(catalogs) {
	const byId = new Map();
	const byPrefix = new Map();
	for (const catalog of catalogs ?? []) {
		for (const model of catalog?.models ?? []) {
			if (!model || typeof model.id !== "string") continue;
			const value = parseCredits(model?.billing?.credits);
			if (value === undefined) continue;
			const row = { prefix: lower(catalog.prefix), value, free: model.billing?.free === true || value === 0 };
			const id = lower(model.id);
			const tail = modelTail(model.id);
			const base = stripModelTag(id);
			const tailBase = stripModelTag(tail);
			const idKeys = new Set([id, tail, base, tailBase]);
			for (const key of idKeys) pushTo(byId, key, row);
			const prefixKeys = new Set([...idKeys].map((key) => `${row.prefix}|${key}`));
			for (const key of prefixKeys) pushTo(byPrefix, key, row);
		}
	}
	return { byId, byPrefix };
}

function creditsFor(entry, creditsIndex) {
	if (!creditsIndex || creditsIndex.byId.size === 0) return [];
	const modelId = lower(modelIdOf(entry));
	const platform = lower(entry.ownedBy);
	if (platform.length > 0) {
		const exact = creditsIndex.byPrefix.get(`${platform}|${modelId}`) ?? creditsIndex.byPrefix.get(`${platform}|${stripModelTag(modelId)}`);
		if (exact?.length) return exact;
	}
	return creditsIndex.byId.get(modelId) ?? creditsIndex.byId.get(stripModelTag(modelId)) ?? [];
}

const average = (values) => {
	const nums = values.filter((v) => Number.isFinite(v));
	return nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : undefined;
};

/** 0..100 composite: stability 50% + speed 25% + intelligence 25% (weights renormalized over known parts). */
export function computeScore({ intel, speed, reliability }) {
	const parts = [[Number.isFinite(reliability) ? reliability : 50, 0.5]];
	if (Number.isFinite(speed)) parts.push([speed, 0.25]);
	if (Number.isFinite(intel)) parts.push([intel, 0.25]);
	const totalWeight = parts.reduce((sum, [, w]) => sum + w, 0);
	if (totalWeight <= 0) return 50;
	return Math.round(parts.reduce((sum, [v, w]) => sum + v * w, 0) / totalWeight);
}

const FREE_ID_RE = /(?:^|[/:._-])free(?:$|[/:._-])/i;

/** Is this entry's model id explicitly marked free (`:free`, `-free`, `_free`)? */
export const freeById = (entry) => FREE_ID_RE.test(modelIdOf(entry));

function baseMetrics({ entry, index, freeEntries, freeCfg, creditsIndex, stats, now }) {
	const usage = stats(entry.wire);
	const match = matchMeta(index, entry);
	const intel = average(match.rows.map((r) => r.intelScore));
	const speed = average(match.rows.map((r) => r.speedScore));
	const proof = entry.kind === "extra" ? (() => {
		try { return freeProof(entry.ownedBy, { id: modelIdOf(entry) }, freeEntries, freeCfg); }
		catch { return null; }
	})() : null;
	const creditRows = creditsFor(entry, creditsIndex);
	const free = proof !== null || match.exact.length > 0 || freeById(entry) || creditRows.some((r) => r.free);
	let credits = free ? 0 : average(creditRows.map((r) => r.value));
	if (credits !== undefined) credits = Math.round(credits * 1000) / 1000;
	return {
		free,
		...(credits !== undefined ? { credits } : {}),
		...(creditRows.length > 0 ? { creditSamples: creditRows.length } : {}),
		...(Number.isFinite(intel) ? { intel: Math.round(intel) } : {}),
		...(Number.isFinite(speed) ? { speed: Math.round(speed) } : {}),
		score: computeScore({
			intel: Number.isFinite(intel) ? Math.round(intel) : undefined,
			speed: Number.isFinite(speed) ? Math.round(speed) : undefined,
			reliability: usage.reliability
		}),
		calls7: usage.calls7,
		lastAt: usage.lastAt,
		...(usage.reliability !== null ? { reliability: usage.reliability } : {}),
		...(usage.avgMs7 !== null ? { avgMs: usage.avgMs7 } : {}),
		...(match.rows.length > 0 ? { metaMatches: match.rows.length } : {}),
		...(match.rows[0]?.sizeLabel ? { sizeLabel: match.rows[0].sizeLabel } : {})
	};
}

function aggregateMetrics({ entry, memberWires, map, stats }) {
	const members = [];
	for (const wire of memberWires ?? []) {
		const m = map.get(wire);
		if (m) members.push(m);
	}
	const intel = average(members.map((m) => m.intel));
	const speed = average(members.map((m) => m.speed));
	const credits = average(members.map((m) => m.credits));
	const free = entry.kind === "freepool"
		? true
		: (members.length > 0 && members.every((m) => m.free === true));
	const usage = stats(entry.wire);
	const score = computeScore({
		intel: Number.isFinite(intel) ? Math.round(intel) : undefined,
		speed: Number.isFinite(speed) ? Math.round(speed) : undefined,
		reliability: usage.reliability
	});
	return {
		free,
		...(free ? { credits: 0 } : Number.isFinite(credits) ? { credits: Math.round(credits * 1000) / 1000 } : {}),
		...(Number.isFinite(intel) ? { intel: Math.round(intel) } : {}),
		...(Number.isFinite(speed) ? { speed: Math.round(speed) } : {}),
		score,
		calls7: usage.calls7,
		lastAt: usage.lastAt,
		...(usage.reliability !== null ? { reliability: usage.reliability } : {}),
		...(usage.avgMs7 !== null ? { avgMs: usage.avgMs7 } : {}),
		members: members.length
	};
}

/**
 * Build the metrics map for every catalog entry.
 *
 * @param {object} options
 * @param {Array<object>} options.entries          full catalog (extra/engine/group/freepool)
 * @param {object|null} [options.meta]             cached FreeLLMAPI catalogue
 * @param {object|null} [options.freeCatalog]      loaded free-catalog.json (with live prices)
 * @param {Array<object>} [options.workbuddyCatalogs] bridge catalogues (credits)
 * @param {object} [options.stats]                 model-stats.json contents
 * @param {Record<string, Array<{alias: string}>>} [options.poolTiers]
 * @param {Array<object>} [options.groups]
 * @param {string[]} [options.checkedIn]           kinds checked in today
 * @param {number} [options.now]
 * @returns {Map<string, object>}
 */
export function buildModelMetrics({
	entries,
	meta,
	freeCatalog,
	workbuddyCatalogs,
	stats,
	poolTiers,
	groups,
	checkedIn,
	now = Date.now()
} = {}) {
	const index = buildMetaIndex(meta);
	const creditsIndex = buildCreditsIndex(workbuddyCatalogs);
	const freeEntries = activeEntries(freeCatalog ?? { entries: [] });
	const freeCfg = { confirmed: [], checkedIn: Array.isArray(checkedIn) ? checkedIn : [] };
	const summarize = (wire) => (stats ? summarizeUsageSafe(stats, wire, now) : emptyUsage());
	const map = new Map();
	for (const entry of entries ?? []) {
		if (!entry || typeof entry.wire !== "string" || entry.kind === "group" || entry.kind === "freepool") continue;
		map.set(entry.wire, baseMetrics({ entry, index, freeEntries, freeCfg, creditsIndex, stats: summarize, now }));
	}
	// Free pool tiers aggregate their current members.
	for (const entry of entries ?? []) {
		if (!entry || typeof entry.wire !== "string" || entry.kind !== "freepool") continue;
		const tier = entry.wire.includes("/") ? entry.wire.split("/")[1] : "";
		const members = (poolTiers?.[tier] ?? []).map((m) => m.alias);
		map.set(entry.wire, aggregateMetrics({ entry, memberWires: members, map, stats: summarize }));
	}
	// Model groups aggregate their members (which may include free-pool tiers).
	for (const entry of entries ?? []) {
		if (!entry || typeof entry.wire !== "string" || entry.kind !== "group") continue;
		const group = (groups ?? []).find((g) => g?.name === entry.wire);
		map.set(entry.wire, aggregateMetrics({ entry, memberWires: group?.models ?? [], map, stats: summarize }));
	}
	return map;
}

function summarizeUsageSafe(stats, wire, now) {
	try { return summarizeUsage(stats, wire, now); }
	catch { return emptyUsage(); }
}
function emptyUsage() {
	return { calls7: 0, reliability: null, avgMs7: null, lastAt: 0, total: 0 };
}
