// Unit tests for the model metadata/activity layer (lib/modelmeta.js,
// lib/modelstats.js). No network: fetch is injected.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	buildCreditsIndex, buildMetaIndex, buildModelMetrics, computeScore, intelligenceComposite,
	loadModelMeta, matchMeta, modelIdOf, modelMetaPath, modelTail, parseCredits, parseModelMeta,
	readCachedModelMeta, stripModelTag
} from "../lib/modelmeta.js";
import {
	ACTIVITY_DAYS, loadModelStats, modelStatsPath, pruneModelStats, recordModelUse, saveModelStats,
	statsDay, summarizeUsage
} from "../lib/modelstats.js";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
	if (cond) { passed++; console.log("  PASS", name); }
	else { failed++; console.log("  FAIL", name, detail ?? ""); }
};
const home = await mkdtemp(join(tmpdir(), "flapi-meta-"));
const now = Date.UTC(2026, 11, 16, 6, 0, 0);
const beijingToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));

// ------------------------------------------------------------- catalogue fetch/cache
const payload = {
	version: "2026.12.16",
	generatedAt: "2026-12-16T00:00:00.000Z",
	models: [
		{ platform: "openai", modelId: "m1", displayName: "M1", sizeLabel: "Frontier", intelligenceRank: 5, speedRank: 1, monthlyTokenBudget: "~1M" },
		{ platform: "openai", modelId: "m2", displayName: "M2", sizeLabel: "Small", intelligenceRank: 50, speedRank: 10 },
		{ platform: "openrouter", modelId: "nvidia/nemotron-x:free", displayName: "Nemotron", sizeLabel: "Large", intelligenceRank: 20, speedRank: 5 },
		{ platform: "groq", modelId: "openai/gpt-oss-120b", displayName: "GPT OSS", sizeLabel: "Medium", intelligenceRank: 80, speedRank: 2 },
		{ platform: "zhipu", modelId: "glm-x", displayName: "GLM", sizeLabel: "Gateway", intelligenceRank: 10, speedRank: 3 },
		{ platform: "bad", modelId: "" }
	]
};
let fetchCalls = 0;
const fakeFetch = async (url) => {
	fetchCalls += 1;
	if (String(url).includes("fail")) throw new Error("network down");
	return { ok: true, status: 200, json: async () => payload };
};
{
	const first = await loadModelMeta(home, { url: "https://meta.test/v1/latest", fetchImpl: fakeFetch, now });
	check("metadata fetched", first.fetched === true && first.meta?.models?.length === 5, JSON.stringify(first.meta?.models?.length));
	check("metadata cached on disk", (await readCachedModelMeta(home))?.models?.length === 5);
	check("invalid rows dropped", first.meta.models.every((m) => typeof m.modelId === "string" && m.modelId.length > 0));
	check("rank fields kept", first.meta.models[0].intelligenceRank === 5 && first.meta.models[0].speedRank === 1);
	check("platform lowercased", parseModelMeta({ models: [{ platform: "OpenAI", modelId: "X" }] }).models[0].platform === "openai");
	const second = await loadModelMeta(home, { url: "https://meta.test/v1/latest", fetchImpl: fakeFetch, now: now + 1000 });
	check("fresh cache skips fetch", second.fetched === false && fetchCalls === 1, String(fetchCalls));
	const forced = await loadModelMeta(home, { force: true, url: "https://meta.test/v1/latest", fetchImpl: fakeFetch, now: now + 2000 });
	check("force refetches", forced.fetched === true && fetchCalls === 2, String(fetchCalls));
	const failed = await loadModelMeta(home, { force: true, url: "https://meta.test/fail", fetchImpl: fakeFetch, now: now + 3000 });
	check("failed refresh keeps cached copy", failed.meta?.models?.length === 5 && typeof failed.error === "string" && failed.error.length > 0, JSON.stringify({ err: failed.error }));
	const off = await loadModelMeta(home, { force: true, url: "off", fetchImpl: fakeFetch, now: now + 4000 });
	check("url off uses cache only", off.skipped === true && off.meta?.models?.length === 5 && fetchCalls === 3, String(fetchCalls));
	const missing = await loadModelMeta(join(home, "empty"), { url: "off" });
	check("url off without cache yields null", missing.meta === null);
	check("catalogue path is under state home", modelMetaPath(home).endsWith("modelmeta.json"));
}

// ------------------------------------------------------------- index + matching
const meta = parseModelMeta(payload, now);
const index = buildMetaIndex(meta);
{
	check("intelligence composite tier-first", intelligenceComposite("Frontier", 5) > intelligenceComposite("Large", 5) && intelligenceComposite("Large", 5) > intelligenceComposite("Medium", 5));
	check("no tier → no intelligence score", index.byModel.get("glm-x")?.[0]?.intelScore === undefined);
	check("frontier scores above small", (index.byKey.get("openai|m1")?.[0]?.intelScore ?? 0) > (index.byKey.get("openai|m2")?.[0]?.intelScore ?? 0));
	check("faster rank scores higher", (index.byKey.get("openai|m1")?.[0]?.speedScore ?? 0) > (index.byKey.get("openai|m2")?.[0]?.speedScore ?? 0));
	check("scores are 0..100", index.rows.every((r) => (r.intelScore === undefined || (r.intelScore >= 0 && r.intelScore <= 100)) && (r.speedScore === undefined || (r.speedScore >= 0 && r.speedScore <= 100))));

	const exact = matchMeta(index, { wire: "openai/m1", kind: "extra", ownedBy: "openai" });
	check("exact provider+model match", exact.exact.length === 1 && exact.rows[0].modelId === "m1");
	const freeTag = matchMeta(index, { wire: "openrouter/nvidia/nemotron-x", kind: "extra", ownedBy: "openrouter" });
	check("matches after dropping :free tag", freeTag.rows.length === 1 && freeTag.rows[0].modelId === "nvidia/nemotron-x:free", JSON.stringify(freeTag.rows.map((r) => r.modelId)));
	const tailMatch = matchMeta(index, { wire: "gpt-oss-120b", kind: "engine", ownedBy: "moonshot" });
	check("fallback matches by model tail", tailMatch.rows.length === 1 && tailMatch.exact.length === 0, JSON.stringify(tailMatch.rows.map((r) => r.modelId)));
	const none = matchMeta(index, { wire: "unknown-model", kind: "engine", ownedBy: "x" });
	check("unknown model has no match", none.rows.length === 0);
	check("modelIdOf strips provider for extras", modelIdOf({ wire: "openai/m1", kind: "extra", ownedBy: "openai" }) === "m1");
	check("modelIdOf keeps engine wire", modelIdOf({ wire: "kimi-k3", kind: "engine", ownedBy: "moonshot" }) === "kimi-k3");
	check("modelTail handles paths", modelTail("nvidia/nemotron-x:free") === "nemotron-x:free");
	check("stripModelTag drops :free", stripModelTag("NVIDIA/Nemotron:Free") === "nvidia/nemotron");
}

// ------------------------------------------------------------- free / credits / aggregation
{
	const freeEntries = [{ id: "sf-free", kind: "api", source: "siliconflow", cycle: "forever", name: "SF", url: "https://example.test/", charges: false, pool: "list", freeModels: ["m1"], verifiedAt: beijingToday }];
	const entries = [
		{ wire: "siliconflow/m1", kind: "extra", ownedBy: "siliconflow" },
		{ wire: "openai/m1", kind: "extra", ownedBy: "openai" },
		{ wire: "openrouter/nvidia/nemotron-x:free", kind: "extra", ownedBy: "openrouter" },
		{ wire: "workbuddy/m1", kind: "extra", ownedBy: "workbuddy" },
		{ wire: "workbuddy/m2", kind: "extra", ownedBy: "workbuddy" },
		{ wire: "coding", kind: "group" },
		{ wire: "free/auto", kind: "freepool" },
		{ wire: "kimi-k3", kind: "engine", ownedBy: "moonshot" }
	];
	const workbuddyCatalogs = [
		{ prefix: "workbuddy", models: [
			{ id: "m1", billing: { credits: "x0.79 credits", free: false } },
			{ id: "m2", billing: { credits: "x0.00 credits", free: true } }
		] },
		{ prefix: "workbuddy", models: [{ id: "m1", billing: { credits: "x0.41" } }] },
		{ prefix: "other", models: [{ id: "m1", billing: { credits: "x0.41" } }] }
	];
	check("credits parsed", parseCredits("x0.79 credits") === 0.79 && parseCredits("x0.00") === 0 && parseCredits("credits") === undefined);
	const creditsIndex = buildCreditsIndex(workbuddyCatalogs);
	check("credits index builds prefix and id keys", creditsIndex.byPrefix.get("workbuddy|m1")?.length === 2 && (creditsIndex.byId.get("m1")?.length ?? 0) === 3);

	const stats = { wires: {} };
	recordModelUse(stats, "openai/m1", { ok: true, ms: 1000, now });
	recordModelUse(stats, "openai/m1", { ok: false, ms: 500, now });
	recordModelUse(stats, "openai/m1", { ok: true, ms: 100, now: now - 30 * 86_400_000 });
	const metrics = buildModelMetrics({
		entries, meta, freeCatalog: { entries: freeEntries }, workbuddyCatalogs, stats,
		poolTiers: { auto: [{ alias: "openai/m1" }, { alias: "openrouter/nvidia/nemotron-x:free" }] },
		groups: [{ name: "coding", models: ["openai/m1", "siliconflow/m1"] }],
		checkedIn: [], now
	});
	const sf = metrics.get("siliconflow/m1");
	check("free catalogue proof marks free with credits 0", sf?.free === true && sf?.credits === 0, JSON.stringify(sf));
	const oa = metrics.get("openai/m1");
	check("exact free catalogue platform match marks free", oa?.free === true && oa?.credits === 0, JSON.stringify(oa));
	check("intelligence/speed attached", oa?.intel > 0 && oa?.speed > 0, JSON.stringify(oa));
	check("activity counts last 7 days only", oa?.calls7 === 2, JSON.stringify(oa));
	check("reliability is success rate", oa?.reliability === 67, JSON.stringify(oa));
	check("average latency reported", oa?.avgMs === 750, JSON.stringify(oa));
	check("score combines stability/speed/intelligence", oa?.score === computeScore({ intel: oa?.intel, speed: oa?.speed, reliability: oa?.reliability }), JSON.stringify(oa));
	const tagged = metrics.get("openrouter/nvidia/nemotron-x:free");
	check(":free id marked free", tagged?.free === true && tagged?.intel > 0 && tagged?.speed > 0, JSON.stringify(tagged));
	const wb1 = metrics.get("workbuddy/m1");
	check("multiple credit rows averaged", wb1?.credits === 0.6 && wb1?.creditSamples === 2, JSON.stringify(wb1));
	check("workbuddy row is not free", wb1?.free === false);
	const wb2 = metrics.get("workbuddy/m2");
	check("x0.00 billing marks free", wb2?.free === true && wb2?.credits === 0, JSON.stringify(wb2));
	const engine = metrics.get("kimi-k3");
	check("engine model without metadata still has metrics", engine?.free === false && engine?.score === 50 && engine?.calls7 === 0, JSON.stringify(engine));
	const group = metrics.get("coding");
	check("group aggregates members", group?.members === 2 && group?.free === true && group?.intel > 0 && group?.speed > 0, JSON.stringify(group));
	const pool = metrics.get("free/auto");
	check("free pool is free and aggregates members", pool?.free === true && pool?.credits === 0 && pool?.members === 2 && pool?.intel > 0, JSON.stringify(pool));
	check("computeScore renormalizes unknown parts", computeScore({ reliability: 80 }) === 80 && computeScore({ intel: 80, speed: 80, reliability: 80 }) === 80);
	check("computeScore default reliability is neutral", computeScore({ intel: 100, speed: 100 }) === 75);
}

// ------------------------------------------------------------- usage stats file
{
	const statsHome = join(home, "stats");
	let stats = await loadModelStats(statsHome);
	check("empty stats file", Object.keys(stats.wires).length === 0);
	recordModelUse(stats, "a/b", { ok: true, ms: 100, now });
	recordModelUse(stats, "a/b", { ok: true, ms: 300, now });
	recordModelUse(stats, "a/b", { ok: true, ms: 100, now: now - (ACTIVITY_DAYS + 2) * 86_400_000 });
	await saveModelStats(statsHome, stats, undefined);
	const loaded = await loadModelStats(statsHome);
	const summary = summarizeUsage(loaded, "a/b", now);
	check("saved stats survive round trip", summary.calls7 === 2 && summary.total === 3 && summary.reliability === 100, JSON.stringify(summary));
	check("avg latency of 7-day window", summary.avgMs7 === 200, JSON.stringify(summary));
	check("prune keeps recent days only", Object.keys(loaded.wires["a/b"].days).length === 2, JSON.stringify(Object.keys(loaded.wires["a/b"].days)));
	check("stats path", modelStatsPath(statsHome).endsWith("model-stats.json") && statsDay(now).length === 10);
	const pruned = pruneModelStats({ wires: { old: { total: 1, ok: 1, fail: 0, msSum: 1, lastAt: now - 60 * 86_400_000, days: { "2020-01-01": { n: 1, ok: 1, ms: 1 } } } } }, now);
	check("stale wires pruned", Object.keys(pruned.wires).length === 0);
}

await rm(home, { recursive: true, force: true });
console.log(`RESULT: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
