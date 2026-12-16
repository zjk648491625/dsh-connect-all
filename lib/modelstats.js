/**
 * Per-model usage statistics for the model-selection page.
 *
 * The bridge records every upstream call (success/failure, duration, time) so
 * the model page can show how active a model has been and how reliable it is.
 * Counts are bucketed by Beijing calendar day and kept for two weeks; only the
 * last 7 days count as "activity".
 *
 * @module dsh-connect-all/modelstats
 */

import { join } from "node:path";
import { readJson, writeJson } from "./util/fs.js";

const DAY_MS = 86_400_000;
/** Days of daily buckets kept on disk. */
export const STATS_KEEP_DAYS = 14;
/** Days counted as "activity" in the model list. */
export const ACTIVITY_DAYS = 7;

export const modelStatsPath = (home) => join(home, "model-stats.json");

/** Beijing calendar day `YYYY-MM-DD` for a timestamp. */
export function statsDay(now = Date.now()) {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
	}).format(new Date(now));
}

export async function loadModelStats(home) {
	try {
		const doc = await readJson(modelStatsPath(home));
		if (doc && typeof doc === "object" && doc.wires && typeof doc.wires === "object") {
			return { wires: { ...doc.wires } };
		}
	} catch { /* a corrupt or missing file is simply empty */ }
	return { wires: {} };
}

/** Record one upstream call for `wire` (mutates `stats`). */
export function recordModelUse(stats, wire, { ok = true, ms = 0, now = Date.now() } = {}) {
	if (typeof wire !== "string" || wire.length === 0) return;
	if (!stats.wires || typeof stats.wires !== "object") stats.wires = {};
	const day = statsDay(now);
	const entry = stats.wires[wire] ?? (stats.wires[wire] = { total: 0, ok: 0, fail: 0, msSum: 0, lastAt: 0, days: {} });
	if (!entry.days || typeof entry.days !== "object") entry.days = {};
	entry.total = (Number(entry.total) || 0) + 1;
	if (ok) entry.ok = (Number(entry.ok) || 0) + 1;
	else entry.fail = (Number(entry.fail) || 0) + 1;
	const duration = Number.isFinite(ms) && ms > 0 ? Math.round(ms) : 0;
	entry.msSum = (Number(entry.msSum) || 0) + duration;
	entry.lastAt = Math.max(Number(entry.lastAt) || 0, now);
	const cell = entry.days[day] ?? (entry.days[day] = { n: 0, ok: 0, ms: 0 });
	cell.n = (Number(cell.n) || 0) + 1;
	if (ok) cell.ok = (Number(cell.ok) || 0) + 1;
	cell.ms = (Number(cell.ms) || 0) + duration;
}

/** Drop day buckets older than STATS_KEEP_DAYS (mutates `stats`). */
export function pruneModelStats(stats, now = Date.now()) {
	const cutoff = statsDay(now - STATS_KEEP_DAYS * DAY_MS);
	for (const [wire, entry] of Object.entries(stats.wires ?? {})) {
		const days = entry?.days ?? {};
		for (const day of Object.keys(days)) {
			if (day < cutoff) delete days[day];
		}
		if (entry && typeof entry === "object") entry.days = days;
		const lastAt = Number(entry?.lastAt) || 0;
		if (Object.keys(days).length === 0 && lastAt < now - STATS_KEEP_DAYS * DAY_MS) delete stats.wires[wire];
	}
	return stats;
}

export async function saveModelStats(home, stats, owner) {
	await writeJson(modelStatsPath(home), pruneModelStats(stats), { owner });
}

/**
 * Summarize one wire's usage for the UI.
 * `calls7` is the number of calls in the last 7 days (activity);
 * `reliability` is the all-time success rate in percent (0..100), or null when
 * the model has never been called through the bridge.
 */
export function summarizeUsage(stats, wire, now = Date.now()) {
	const entry = stats?.wires?.[wire];
	const empty = { calls7: 0, reliability: null, avgMs7: null, lastAt: 0, total: 0 };
	if (!entry || typeof entry !== "object") return empty;
	const days = entry.days ?? {};
	let n = 0;
	let ok = 0;
	let ms = 0;
	for (let i = 0; i < ACTIVITY_DAYS; i += 1) {
		const cell = days[statsDay(now - i * DAY_MS)];
		if (!cell) continue;
		n += Number(cell.n) || 0;
		ok += Number(cell.ok) || 0;
		ms += Number(cell.ms) || 0;
	}
	const total = Number(entry.total) || 0;
	const totalOk = Number(entry.ok) || 0;
	return {
		calls7: n,
		reliability: total > 0 ? Math.round((totalOk / total) * 100) : null,
		avgMs7: n > 0 ? Math.round(ms / n) : null,
		lastAt: Number(entry.lastAt) || 0,
		total
	};
}
