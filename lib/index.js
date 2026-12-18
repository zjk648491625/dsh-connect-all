/**
 * dsh-connect-all
 *
 * A universal provider hub for DeepSeek Harness, modelled on FreeLLMAPI:
 *
 *  - reads FreeLLMAPI's own configuration (read-only) when it is installed;
 *  - adopts the credentials already on this machine — environment variables and
 *    any local client's sign-in — without asking which client it was;
 *  - can sign a vendor in through the browser when a vendor only issues tokens
 *    from a web page;
 *  - reports quota and runs daily check-in where the vendor supports it;
 *  - exposes every adopted model (plus local model groups) to DSH through one
 *    loopback bridge, with `auto` routing across providers.
 *
 * @module dsh-connect-all
 */

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

import {
	ACTION_PATH, MODELS_TTL_MS, PLUGIN_NAME, PROVIDER_DISPLAY_NAME, PROVIDER_ID, STATUS_PATH
} from "./constants.js";
import { createFreellmapiAdapter } from "./adapter.js";
import { DEFAULT_ENGINE_PORT, EngineHost, ensureMgmtSecret, installedEngineVersion, resolveEngineBinary } from "./engine-host.js";
import { Mgmt } from "./engine/mgmt.js";
import { TIER_LABELS, computeTiers, poolModelIds, poolSnapshot, resolvePoolMember } from "./freepool.js";
import { BRIDGE_MODEL, startChatBridge } from "./chat.js";
import { discoverCredentials } from "./discover.js";
import { detectLocal, summarizeLocal } from "./localdetect.js";
import { MODEL_META_TTL_MS, buildModelMetrics, loadModelMeta, modelMetaUrl, readCachedModelMeta } from "./modelmeta.js";
import { loadModelStats, recordModelUse, saveModelStats } from "./modelstats.js";
import { loadCatalog as loadFreeCatalog } from "./free/catalog.js";
import { loadCatalogs as loadWorkbuddyCatalogs } from "./bridge/runtime.js";
import { checkedInKinds } from "./checkin/index.js";
import {
	entriesToProviders, fetchProviderModels, maskKey,
	normalizeExtraProviders
} from "./extra.js";
import { buildImportPrompt, mergeModelEntries, parseImport } from "./importconfig.js";
import { summarizeError } from "./freellmapi.js";
import { offeredPresets, presetOf } from "./sources.js";
import { migrateLegacyState, stateDir } from "./paths.js";
import { SettingsStore } from "./settings.js";
import { groupThinking, normalizeThinkingConfig } from "./thinking.js";
import { canonicalId, probeQuota, vendorName, vendorOf, VENDORS } from "./vendors.js";
import { SignInRegistry, openBrowser } from "./webauth.js";

export const name = PLUGIN_NAME;
export const inject = ["llm"];

function json(res, status, body) {
	res.statusCode = status;
	res.setHeader("content-type", "application/json; charset=utf-8");
	res.setHeader("cache-control", "no-store");
	res.end(JSON.stringify(body));
}

function queryOf(url) {
	try { return new URL(url ?? "", "http://127.0.0.1").searchParams; }
	catch { return new URLSearchParams(); }
}

function actionOf(url) { return queryOf(url).get("action") ?? ""; }

async function readBody(req) {
	const chunks = [];
	for await (const chunk of req) chunks.push(chunk);
	if (chunks.length === 0) return {};
	try {
		const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch { return {}; }
}

const PROVIDER_UNAVAILABLE =
	"FreeLLMAPI 提供器未开启：到设置里打开开关后，模型即可用于对话与工具调用。";

export function apply(ctx) {
	// The plugin was renamed from dsh-connect-freellmapi to dsh-connect-all;
	// carry the old state directory over the first time the new one is loaded.
	migrateLegacyState();
	const settings = new SettingsStore();
	const signIns = new SignInRegistry();

	let catalog = [];
	let catalogReadAt = 0;
	let catalogLoading;
	let lastError = "";
	let upstream = { reachable: false, modelsCount: 0, error: "" };
	let extraModels = new Map();
	/** Current members of the three free-pool tiers. */
	let poolTiers = {};
	/** Parsed AI-import results awaiting confirmation (keys stay on the Host). */
	const pendingImports = new Map();
	/** Last check-in outcome per vendor. */
	let checkinState = { at: 0, results: [] };
	let checkinTimer;
	/** Cached local sign-in detection (browsers + CLIs are slow to probe). */
	let localState = { at: 0, entries: [] };
	const LOCAL_DETECT_TTL_MS = 60_000;
	/** Pending engine OAuth sign-ins, keyed by the engine's `state`. */
	const engineSignins = new Map();
	/** Pending OfficeAce (Huawei Cloud) browser logins, keyed by the OAuth `state`. */
	const pendingOfficeAce = new Map();

	const values = () => settings.all();
	const enabled = () => settings.get("enabled") === true;
	const baseUrl = () => {
		const raw = values().baseUrl;
		return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : "http://127.0.0.1:3001";
	};
	const extraProviders = () => {
		const list = values().extraProviders;
		return Array.isArray(list) ? list : [];
	};
	const currentCatalog = () => catalog;

	/**
	 * Detect which sources are signed in on this machine (desktop clients,
	 * CLIs, the bundled engine, browser sessions). Cached for a minute so a
	 * page polling the status endpoint does not rescan cookie databases.
	 */
	const refreshLocal = async ({ ids, force = false } = {}) => {
		if (!force && Array.isArray(ids) === false && Date.now() - localState.at < LOCAL_DETECT_TTL_MS) {
			return localState.entries;
		}
		const entries = await detectLocal(Array.isArray(ids) ? { ids } : {});
		if (Array.isArray(ids) && ids.length > 0) {
			// Merge partial results into the cache so status stays complete.
			const byId = new Map(localState.entries.map((entry) => [entry.id, entry]));
			for (const entry of entries) byId.set(entry.id, entry);
			localState = { at: Date.now(), entries: [...byId.values()] };
		} else {
			localState = { at: Date.now(), entries };
		}
		return entries;
	};
	const localEntries = async () => {
		if (localState.at === 0) {
			try { await refreshLocal({ force: true }); } catch { /* detection is best effort */ }
		} else if (Date.now() - localState.at > LOCAL_DETECT_TTL_MS) {
			// Stale-while-revalidate: status polling stays fast, and the refreshed
			// list lands on the next poll.
			void refreshLocal({ force: true }).catch(() => {});
		}
		return localState.entries;
	};

	// ------------------------------------------------------- model metrics

	/** Bridge usage counters (last 7 days = activity, success rate = stability). */
	let usageStats = { wires: {} };
	let usageLoaded = false;
	const pendingUsage = [];
	let statsTimer;
	let statsDirty = false;
	/** FreeLLMAPI public catalogue (speed/intelligence ranks), cached in stateDir. */
	let meta = null;
	let metaError = "";
	let metaAttemptAt = 0;
	let metaLoading;

	const flushStats = async () => {
		statsDirty = false;
		try { await saveModelStats(stateDir(), usageStats); } catch { /* metrics are best effort */ }
	};
	const scheduleStatsFlush = () => {
		statsDirty = true;
		if (statsTimer !== undefined) return;
		statsTimer = setTimeout(() => {
			statsTimer = undefined;
			void flushStats();
		}, 1_500);
		if (typeof statsTimer.unref === "function") statsTimer.unref();
	};
	const applyUsage = (usage) => {
		if (!usage || typeof usage.wire !== "string") return;
		const ok = usage.ok !== false;
		const now = Date.now();
		recordModelUse(usageStats, usage.wire, { ok, ms: usage.ms, now });
		if (typeof usage.requested === "string" && usage.requested.length > 0 && usage.requested !== usage.wire) {
			recordModelUse(usageStats, usage.requested, { ok, ms: usage.ms, now });
		}
		scheduleStatsFlush();
	};
	/** Called by the bridge after each upstream attempt. */
	const recordUsage = (usage) => {
		if (!usageLoaded) { pendingUsage.push(usage); return; }
		applyUsage(usage);
	};
	const usageReady = loadModelStats(stateDir()).then((doc) => {
		usageStats = doc;
		usageLoaded = true;
		for (const usage of pendingUsage.splice(0)) applyUsage(usage);
	}).catch(() => { usageLoaded = true; });
	const metaReady = readCachedModelMeta(stateDir()).then((doc) => {
		if (doc !== null) meta = doc;
	}).catch(() => {});

	/** Refresh the cached FreeLLMAPI catalogue (deduplicated, never throws). */
	const refreshMeta = async ({ force = false } = {}) => {
		metaAttemptAt = Date.now();
		if (metaLoading !== undefined) return metaLoading;
		metaLoading = loadModelMeta(stateDir(), { force, url: modelMetaUrl() })
			.then((out) => {
				if (out.meta !== null && out.meta !== undefined) meta = out.meta;
				metaError = out.error ?? "";
				return out;
			})
			.catch((error) => {
				metaError = error instanceof Error ? error.message : String(error);
				return { meta, error: metaError, fetched: false };
			})
			.finally(() => { metaLoading = undefined; });
		return metaLoading;
	};
	/** Kick a background refresh when the catalogue is missing or a day old. */
	const maybeRefreshMeta = () => {
		if (metaLoading !== undefined) return;
		const stale = meta === null || Date.now() - (meta.fetchedAt ?? 0) > MODEL_META_TTL_MS;
		if (!stale || Date.now() - metaAttemptAt < 5 * 60_000) return;
		void refreshMeta({ force: meta === null }).catch(() => {});
	};

	/** Build bridge entries from upstream models + extra providers + local groups. */
	const buildCatalogEntries = (extra, modelsByProvider, groups, engineModels = []) => {
		const entries = [];
		const seen = new Set();
		for (const provider of extra) {
			if (provider.enabled === false) continue;
			const models = modelsByProvider.get(provider.id) ?? [];
			const list = models.length > 0 ? models : provider.models.map((id) => ({ id, name: id }));
			for (const model of list) {
				const wire = `${provider.id}/${model.id}`;
				if (seen.has(wire)) continue;
				seen.add(wire);
				entries.push({
					wire,
					displayName: `${provider.name} · ${model.name || model.id}`,
					contextWindow: model.contextWindow,
					kind: "extra",
					ownedBy: provider.id,
					available: true
				});
			}
		}
		// Engine (subscription / OAuth) models.
		for (const model of engineModels) {
			if (!model || typeof model.wire !== "string" || seen.has(model.wire)) continue;
			seen.add(model.wire);
			entries.push({ ...model });
		}
		for (const group of groups) {
			if (group.enabled === false) continue;
			if (seen.has(group.name)) continue; // upstream model id wins over a group name
			seen.add(group.name);
			entries.push({
				wire: group.name,
				displayName: group.name,
				contextWindow: BRIDGE_MODEL.contextWindow,
				kind: "group",
				ownedBy: "local-group",
				available: true,
				strategy: group.strategy
			});
		}
		return entries;
	};

	const loadCatalog = async ({ force = false } = {}) => {
		if (!force && Date.now() - catalogReadAt < MODELS_TTL_MS) return catalog;
		if (catalogLoading !== undefined) return catalogLoading;
		catalogLoading = (async () => {
			try {
				const snapshot = settings.all();

				// Every provider is just a provider. FreeLLMAPI, when the user has
				// connected one, is one of them — nothing here treats it as the hub.
				const extras = Array.isArray(snapshot.extraProviders) ? snapshot.extraProviders : [];
				const nextExtra = new Map();
				const results = await Promise.all(extras.map(async (provider) => {
					if (provider.enabled === false) return [provider.id, []];
					const live = provider.baseUrl ? await fetchProviderModels(provider, { timeoutMs: 6_000 }) : [];
					const fallback = provider.models.map((id) => ({ id, name: id }));
					return [provider.id, live.length > 0 ? live : fallback];
				}));
				for (const [id, models] of results) nextExtra.set(id, models);
				extraModels = nextExtra;

				// The engine contributes the subscription/OAuth sources' models. Its
				// ids are already namespaced by provider (`codex/...`), so they join the
				// catalogue as their own kind and stay routable through the bridge.
				const engineEntries = [];
				if (engine.running) {
					const engineModels = await engine.models();
					for (const model of engineModels) {
						engineEntries.push({
							wire: model.id,
							displayName: model.name || model.id,
							kind: "engine",
							ownedBy: model.ownedBy || "engine",
							available: true
						});
					}
				}

				catalog = buildCatalogEntries(extras, extraModels, settings.get("groups") ?? [], engineEntries);

				// The free pool: three aggregate models over the adopted providers.
				try {
					const tiers = await computeTiers({
						home: stateDir(),
						providers: extras.map((provider) => ({ ...provider, local: provider.baseUrl?.startsWith("http://127.0.0.1") === true })),
						modelsByProvider: extraModels,
						config: settings.get("freePool") ?? {}
					});
					poolTiers = tiers;
					for (const wire of poolModelIds(tiers)) {
						if (catalog.some((entry) => entry.wire === wire)) continue;
						const tier = wire.split("/")[1];
						catalog.push({
							wire,
							displayName: TIER_LABELS[tier]?.zh ?? wire,
							kind: "freepool",
							ownedBy: "free",
							available: true,
							tier
						});
					}
				} catch (error) {
					ctx.logger?.warn?.(`${PLUGIN_NAME}: 免费池计算失败：${error instanceof Error ? error.message : String(error)}`);
				}

				// Thinking-effort configuration: model wires read the settings map;
				// groups inherit the levels their members share unless they opt out.
				const thinkingMap = snapshot.thinking && typeof snapshot.thinking === "object" ? snapshot.thinking : {};
				const groupByName = new Map((snapshot.groups ?? []).map((group) => [group.name, group]));
				for (const entry of catalog) {
					if (entry.kind === "group") {
						const effective = groupByName.has(entry.wire) ? groupThinking(groupByName.get(entry.wire), thinkingMap) : undefined;
						if (effective !== undefined) entry.thinking = effective;
					} else {
						const config = normalizeThinkingConfig(thinkingMap[entry.wire]);
						if (config !== null) entry.thinking = config;
					}
				}

				catalogReadAt = Date.now();
			} catch (error) {
				lastError = error instanceof Error ? error.message : String(error);
				ctx.logger?.warn?.(`${PLUGIN_NAME}: 读取模型目录失败：${lastError}`);
			} finally {
				catalogLoading = undefined;
			}
			return catalog;
		})();
		return catalogLoading;
	};

	let chatBridge;
	let chatBaseUrl;
	let bridgeStarting;
	/** The bundled CLIProxyAPI engine: subscription/OAuth sources live here. */
	const engine = new EngineHost({ logger: ctx.logger });
	/** Start the engine once (resolve binary, config, spawn, wait for ready). */
	const startEngineNow = async () => {
		try {
			await settings.load();
			const snapshot = settings.all();
			// Resolve the binary first: when the platform package is absent there is
			// nothing to start, and waiting on a health check would stall loading.
			const engineDir = join(stateDir(), "engine");
			if (resolveEngineBinary({ engineDir }) === undefined) {
				ctx.logger?.warn?.(`${PLUGIN_NAME}: 未安装引擎二进制，订阅类来源暂不可用`);
				return { ok: false, error: "engine-binary-missing" };
			}
			const key = typeof snapshot.engineKey === "string" && snapshot.engineKey.length > 0
				? snapshot.engineKey
				: randomUUID().replace(/-/g, "");
			const mgmtSecret = await ensureMgmtSecret(engineDir);
			const result = await engine.start({
				engineDir,
				port: Number(snapshot.enginePort) > 0 ? Number(snapshot.enginePort) : DEFAULT_ENGINE_PORT,
				apiKey: key,
				authDir: join(engineDir, "auth"),
				proxyUrl: typeof snapshot.proxyUrl === "string" ? snapshot.proxyUrl : "",
				mgmtSecret
			});
			if (!result.ok) {
				ctx.logger?.warn?.(`${PLUGIN_NAME}: 引擎未启动：${result.error}`);
				return result;
			}
			ctx.logger?.info?.(`${PLUGIN_NAME}: 引擎 ${result.version} 已就绪（127.0.0.1:${result.port}）`);
			if (snapshot.engineKey !== key) await settings.update({ engineKey: key });
			return result;
		} catch (error) {
			ctx.logger?.warn?.(`${PLUGIN_NAME}: 引擎启动失败：${error instanceof Error ? error.message : String(error)}`);
			return { ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	};
	let engineStarting;
	/** Start the engine, or reuse a start already in flight. */
	const ensureEngineRunning = () => {
		if (engine.running) return Promise.resolve({ ok: true, port: engine.port, version: installedEngineVersion() });
		if (engineStarting !== undefined) return engineStarting;
		engineStarting = startEngineNow().finally(() => { engineStarting = undefined; });
		return engineStarting;
	};
	/** Start the engine in the background; it is optional. */
	const engineStarted = ensureEngineRunning();
	/** Start the loopback bridge, or reuse a start already in flight. */
	const ensureBridgeRunning = () => {
		if (chatBaseUrl !== undefined) return Promise.resolve(chatBridge);
		if (bridgeStarting !== undefined) return bridgeStarting;
		bridgeStarting = startChatBridge({
		catalog: () => currentCatalog(),
		groups: () => settings.get("groups") ?? [],
		extraProviders: () => extraProviders(),
		extraModels: (providerId) => extraModels.get(providerId) ?? [],
		baseUrl,
		judgeModel: () => (typeof settings.get("judgeModel") === "string" ? settings.get("judgeModel") : ""),
		synthPrompt: () => (typeof settings.get("synthPrompt") === "string" ? settings.get("synthPrompt") : ""),
		engineHost: () => (engine.running
			? { baseUrl: `http://127.0.0.1:${engine.port}/v1`, apiKey: engine.apiKey }
			: { baseUrl: "", apiKey: "" }),
		resolveFreeMember: async (tier) => {
			try {
				const member = await resolvePoolMember({
					home: stateDir(),
					providers: extraProviders().map((provider) => ({
						...provider,
						local: provider.baseUrl?.startsWith("http://127.0.0.1") === true
					})),
					modelsByProvider: extraModels,
					config: settings.get("freePool") ?? {},
					tier
				});
				return member?.alias;
			} catch {
				return undefined;
			}
		},
		comboList: () => (Array.isArray(settings.get("combos")) ? settings.get("combos") : []),
		onUsage: recordUsage,
		logger: ctx.logger
		})
			.then((bridge) => { chatBridge = bridge; chatBaseUrl = bridge.baseUrl; return bridge; })
			.catch((error) => {
				ctx.logger?.warn?.(`${PLUGIN_NAME}: 桥接启动失败：${error instanceof Error ? error.message : String(error)}`);
				return undefined;
			})
			.finally(() => { bridgeStarting = undefined; });
		return bridgeStarting;
	};
	const bridgeStarted = ensureBridgeRunning();

	const { adapter, invalidate } = createFreellmapiAdapter({
		baseUrl: () => chatBaseUrl,
		enabled,
		catalog: () => currentCatalog(),
		hidden: () => settings.get("hiddenModelIds")
	});
	const release = ctx.llm.registerAdapter([PROVIDER_ID], adapter);

	const announceModels = () => {
		invalidate();
		try { release.replace([PROVIDER_ID]); }
		catch (error) {
			ctx.logger?.warn?.(`${PLUGIN_NAME}: 通知宿主模型变更失败：${error instanceof Error ? error.message : String(error)}`);
		}
	};

	ctx.effect(() => () => {
		void chatBridge?.close?.();
		void engine.stop();
		signIns.closeAll();
		if (checkinTimer !== undefined) clearInterval(checkinTimer);
		if (statsTimer !== undefined) clearTimeout(statsTimer);
		if (statsDirty) void flushStats();
	});

	// ---------------------------------------------------------------- quota

	/** Query every configured provider's quota and cache the results. */
	const refreshQuotas = async () => {
		const extras = extraProviders().filter((provider) => provider.enabled !== false && provider.apiKey);
		const results = await Promise.all(extras.map(async (provider) => {
			const vendor = vendorOf(provider.id);
			if (vendor?.quota === undefined) return [provider.id, { ok: false, error: "该厂商无配额接口" }];
			const quota = await probeQuota(vendor, provider.apiKey);
			return [provider.id, quota];
		}));
		const quotas = { ...(settings.get("quotas") ?? {}) };
		for (const [id, quota] of results) {
			if (quota.ok) quotas[id] = { available: quota.available, currency: quota.currency, label: quota.label, at: Date.now() };
		}
		await settings.update({ quotas });
		return quotas;
	};


	/**
	 * Ask a model for a one-shot answer, using whatever the harness already has.
	 *
	 * The importer must not depend on a gateway being installed: it asks the model
	 * the caller named, else the first model this plugin serves, else any provider
	 * the harness exposes. Streaming is collected into one string.
	 */
	const askModel = async (requested, messages) => {
		const candidates = [];
		if (typeof requested === "string" && requested.trim().length > 0) {
			candidates.push({ provider: PROVIDER_ID, model: requested.trim() });
		}
		for (const entry of currentCatalog().filter((entry) => entry.kind !== "group").slice(0, 3)) {
			candidates.push({ provider: PROVIDER_ID, model: entry.wire });
		}
		if (candidates.length === 0) {
			const providers = (await ctx.llm.listProviders?.().catch?.(() => [])) ?? [];
			for (const provider of providers ?? []) {
				const models = await ctx.llm.listModels(provider.id).catch(() => []);
				const first = models?.[0];
				if (first !== undefined) {
					candidates.push({ provider: provider.id, model: first.id });
					break;
				}
			}
		}
		if (candidates.length === 0) throw new Error("当前没有可用的模型来解析配置");
		let lastError;
		for (const candidate of candidates) {
			let text = "";
			try {
				for await (const chunk of ctx.llm.stream({
					provider: candidate.provider,
					model: candidate.model,
					messages: messages.map((message) => ({
						role: message.role,
						content: [{ type: "text", text: message.content }],
						source: { kind: "user" }
					})),
					maxTokens: 4_096
				})) {
					if (chunk.type === "text-delta" && typeof chunk.text === "string") text += chunk.text;
					if (chunk.type === "finish" && chunk.reason?.kind === "error") {
						throw new Error(chunk.reason.failure?.message ?? "模型返回错误");
					}
				}
				if (text.trim().length > 0) return text;
				lastError = new Error("模型没有返回内容");
			} catch (error) {
				lastError = error instanceof Error ? error : new Error(String(error));
			}
		}
		throw lastError ?? new Error("没有模型能完成解析");
	};

	// -------------------------------------------------------------- check-in

	/**
	 * Build the checker list the check-in subsystem runs.
	 *
	 * Each checker is `{ id, label, run() }` and returns
	 * `{ state: 'signed' | 'already' | 'failed', credit?, message? }`. The
	 * providers come from the ported subsystem (MiniMax, WPS Lingxi, DuMate,
	 * AStudio, CodeArts, Raccoon, TeleAgent and user-defined services), plus the
	 * API-key sources that expose a quota/check-in endpoint.
	 */
	const buildCheckers = async () => {
		const list = [];
		try {
			const { extCheckers } = await import("./checkin/ext.js");
			const extra = await extCheckers((message) => ctx.logger?.info?.(`${PLUGIN_NAME} checkin: ${message}`));
			for (const checker of extra) list.push(checker);
		} catch (error) {
			ctx.logger?.warn?.(`${PLUGIN_NAME}: 加载签到服务失败：${error instanceof Error ? error.message : String(error)}`);
		}
		try {
			const { localCheckers } = await import("./checkin/local.js");
			const homeOverride = process.env.DSH_CONNECT_LOCAL_HOME;
			const local = await localCheckers({
				userHome: homeOverride ?? undefined,
				dshHome: process.env.DSH_HOME ?? (homeOverride ? join(homeOverride, ".dsh") : undefined),
				stateHome: stateDir()
			});
			for (const checker of local) list.push(checker);
		} catch (error) {
			ctx.logger?.warn?.(`${PLUGIN_NAME}: 加载本机签到项失败：${error instanceof Error ? error.message : String(error)}`);
		}
		return list;
	};

	/**
	 * Which check-in kinds actually have a ready checker right now (a local
	 * client / browser / terminal sign-in or a saved check-in account). The list
	 * is cached because building checkers reads files and cookie stores.
	 */
	let checkinReady = { at: 0, kinds: new Map() };
	let checkinReadyStarting;
	let checkinReadyGeneration = 0;
	const checkinKindsOf = (checkers) => {
		const kinds = new Map();
		for (const checker of checkers ?? []) {
			const kind = String(checker?.id ?? "").split(":")[0];
			if (kind.length === 0) continue;
			kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
		}
		return kinds;
	};
	/** Build the readiness cache; only the newest build may store its result. */
	const buildCheckinReady = () => {
		const generation = ++checkinReadyGeneration;
		const pending = (async () => {
			try {
				const checkers = await buildCheckers();
				if (generation === checkinReadyGeneration) checkinReady = { at: Date.now(), kinds: checkinKindsOf(checkers) };
			} catch {
				// Keep the previous snapshot; the next call retries.
			} finally {
				if (generation === checkinReadyGeneration) checkinReadyStarting = undefined;
			}
			return checkinReady;
		})();
		checkinReadyStarting = pending;
		return pending;
	};
	/** Rebuild the readiness cache (deduplicated while a build is in flight). */
	const refreshCheckinReady = () => {
		if (checkinReadyStarting !== undefined) return checkinReadyStarting;
		return buildCheckinReady();
	};
	/** Mark the cache stale; the next status read rebuilds it before answering. */
	const invalidateCheckinReady = () => {
		checkinReadyGeneration += 1;
		checkinReadyStarting = undefined;
		checkinReady = { at: 0, kinds: checkinReady.kinds };
	};
	/** Build on first use; later answers come from the cache until something invalidates it. */
	const checkinReadyNow = async () => {
		if (checkinReady.at === 0) await refreshCheckinReady();
		return checkinReady;
	};

	/** Run check-in once; `force` re-tries items already marked done today. */
	const runCheckinNow = async ({ force = false } = {}) => {
		const generation = checkinReadyGeneration;
		const checkers = await buildCheckers();
		const { runCheckin } = await import("./checkin/index.js");
		await runCheckin(stateDir(), checkers, { force });
		// An account mutation may have invalidated readiness while the run was in
		// flight; only publish the snapshot when nothing newer replaced it.
		if (generation === checkinReadyGeneration) {
			checkinReady = { at: Date.now(), kinds: checkinKindsOf(checkers) };
		}
		const view = await readCheckin();
		checkinState = { at: Date.now(), results: view.results, streaks: view.streaks, totals: view.totals };
		return checkinState;
	};

	/** Today's recorded results (with advice, streaks and cumulative credits) without running anything. */
	const readCheckin = async () => {
		try {
			const { loadCheckin, todayResults, streakOf, totalCreditOf, checkinAdvice } = await import("./checkin/index.js");
			const file = await loadCheckin(stateDir());
			const results = (todayResults(file) ?? []).map((r) => ({
				...r,
				...(r.state === "failed" && typeof r.message === "string" ? { advice: checkinAdvice(r.id, r.message, r.relogin) } : {})
			}));
			const kinds = [...new Set(results.map((r) => String(r.id).split(":")[0]))];
			const streaks = {};
			const totals = {};
			for (const kind of kinds) {
				streaks[kind] = streakOf(file, kind);
				totals[kind] = totalCreditOf(file, kind);
			}
			return { auto: file.auto !== false, results, streaks, totals };
		} catch {
			return { auto: true, results: [], streaks: {}, totals: {} };
		}
	};

	/** Accounts configured for check-in (never returns secrets): manual fields, Qoder, Doubao, OfficeAce, custom services. */
	const checkinAccountsView = async () => {
		const acctCtx = { paths: { home: stateDir() } };
		const out = { manual: [], qoders: [], doubaos: [], officeaces: [], custom: [], prompt: "" };
		try {
			const ext = await import("./checkin/ext.js");
			out.manual = await ext.manualKinds();
		} catch { /* ignore */ }
		try {
			const accounts = await import("./checkin/accounts.js");
			out.qoders = (await accounts.loadQoders(acctCtx)).map((q) => ({ id: q.id, name: q.name ?? "", region: q.region === "intl" ? "intl" : "cn" }));
			out.doubaos = (await accounts.loadDoubaos(acctCtx)).map((d) => ({ id: d.id, name: d.name ?? "", from: d.from ?? "" }));
			out.officeaces = (await accounts.loadOfficeAces(acctCtx)).map((o) => ({ id: o.id, name: o.name ?? "" }));
		} catch { /* ignore */ }
		try {
			const ext = await import("./checkin/ext.js");
			const custom = await ext.listCustom();
			out.custom = custom.services ?? [];
			out.prompt = custom.prompt ?? "";
		} catch { /* ignore */ }
		return out;
	};

	/**
	 * Every supported check-in service (built-ins + user-defined), with today's
	 * state and whether this computer has what it needs to run it.
	 */
	const checkinServicesView = async (results, accounts, local, ready) => {
		let list = [];
		try {
			const mod = await import("./checkin/catalog.js");
			list = await mod.checkinServiceList();
		} catch { list = []; }
		const rank = { failed: 0, none: 1, waiting: 2, already: 3, signed: 4 };
		const best = new Map();
		for (const result of results ?? []) {
			const kind = String(result?.id ?? "").split(":")[0];
			const prev = best.get(kind);
			if (prev === undefined || (rank[result.state] ?? 0) > (rank[prev] ?? 0)) best.set(kind, result.state);
		}
		const localIds = new Set((local ?? []).filter((entry) => entry?.loggedIn === true).map((entry) => entry.id));
		const manualById = new Map((accounts?.manual ?? []).map((kind) => [kind.id, kind]));
		const accountCount = (id) => {
			if (id === "qoder") return (accounts?.qoders ?? []).length;
			if (id === "doubao") return (accounts?.doubaos ?? []).length;
			if (id === "officeace") return (accounts?.officeaces ?? []).length;
			return (manualById.get(id)?.accounts ?? []).length;
		};
		const isLocal = (id) => {
			if (id === "minimax") return localIds.has("minimaxcode");
			return localIds.has(id);
		};
		const readyKinds = ready?.kinds instanceof Map ? ready.kinds : new Map();
		const counts = new Map();
		for (const result of results ?? []) {
			const kind = String(result?.id ?? "").split(":")[0];
			counts.set(kind, (counts.get(kind) ?? 0) + 1);
		}
		return list.map((service) => {
			const localLoggedIn = isLocal(service.id);
			const accountTotal = accountCount(service.id);
			const readyAccounts = readyKinds.get(service.id) ?? 0;
			return {
				...service,
				state: best.get(service.id) ?? null,
				count: counts.get(service.id) ?? 0,
				local: localLoggedIn,
				accounts: accountTotal,
				readyAccounts,
				// "Already signed in / configured" accounts are the only ones the
				// Check-in page lists; the full catalogue stays available to pickers.
				loggedIn: localLoggedIn || accountTotal > 0 || readyAccounts > 0
			};
		});
	};

	/**
	 * Schedule the daily check-in: once after start (respecting the subsystem's
	 * own random delay), then hourly so a failed item is retried after an hour.
	 */
	const startCheckinSchedule = () => {
		if (checkinTimer !== undefined) { clearInterval(checkinTimer); checkinTimer = undefined; }
		checkinTimer = setInterval(() => {
			void (async () => {
				try {
					const { loadCheckin, autoDue } = await import("./checkin/index.js");
					const checkers = await buildCheckers();
					const file = await loadCheckin(stateDir());
					if (autoDue(file, checkers)) await runCheckinNow();
				} catch { /* the next tick retries */ }
			})();
		}, 60 * 60_000);
		if (typeof checkinTimer.unref === "function") checkinTimer.unref();
	};

	void Promise.all([settings.load(), bridgeStarted])
		.then(() => engineStarted)
		.then(() => loadCatalog())
		.then(() => {
			announceModels();
			startCheckinSchedule();
			void refreshCheckinReady();
		})
		.catch(() => {});

	// ---------------------------------------------------------------- views

	/** Settings view safe for the browser: keys are masked, never echoed raw. */
	const maskedSettings = () => {
		const all = settings.all();
		const extra = Array.isArray(all.extraProviders) ? all.extraProviders : [];
		return {
			enabled: all.enabled,
			baseUrl: all.baseUrl,
			freellmapiHome: all.freellmapiHome,
			dbPath: all.dbPath,
			hiddenModelIds: all.hiddenModelIds,
			groups: all.groups,
			thinking: all.thinking ?? {},
			judgeModel: all.judgeModel,
			synthPrompt: all.synthPrompt,
			checkin: all.checkin,
			quotas: all.quotas,
			hasApiKey: typeof all.apiKey === "string" && all.apiKey.trim().length > 0,
			apiKeyMasked: all.apiKey ? maskKey(all.apiKey) : "",
			extraProviders: extra.map((provider) => ({
				id: provider.id, name: provider.name, baseUrl: provider.baseUrl,
				enabled: provider.enabled !== false, models: provider.models,
				hasApiKey: typeof provider.apiKey === "string" && provider.apiKey.length > 0,
				apiKeyMasked: provider.apiKey ? maskKey(provider.apiKey) : ""
			}))
		};
	};

	const status = async () => {
		await Promise.all([usageReady, metaReady]);
		maybeRefreshMeta();
		const all = settings.all();
		const todayCheckin = await readCheckin().catch(() => ({ auto: true, results: [], streaks: {}, totals: {} }));
		const checkinAccounts = await checkinAccountsView().catch(() => ({ manual: [], qoders: [], doubaos: [], officeaces: [], custom: [], prompt: "" }));
		const local = await localEntries().catch(() => []);
		const checkinResults = (todayCheckin.results ?? []).length > 0 ? todayCheckin.results : (checkinState.results ?? []);
		const readiness = await checkinReadyNow();
		const checkinServices = await checkinServicesView(checkinResults, checkinAccounts, local, readiness).catch(() => []);
		const entries = currentCatalog();
		const hidden = new Set(Array.isArray(all.hiddenModelIds) ? all.hiddenModelIds : []);
		// Attach selection metrics (speed / intelligence / score / free / credits /
		// activity) to every catalog entry for the model page.
		const metrics = buildModelMetrics({
			entries,
			meta,
			freeCatalog: await loadFreeCatalog(stateDir()).catch(() => null),
			workbuddyCatalogs: await loadWorkbuddyCatalogs(stateDir()).catch(() => []),
			stats: usageStats,
			poolTiers,
			groups: all.groups ?? [],
			checkedIn: await checkedInKinds(stateDir()).catch(() => [])
		});
		const decorated = entries.map((entry) => (metrics.has(entry.wire) ? { ...entry, metrics: metrics.get(entry.wire) } : entry));
		const visible = decorated.filter((entry) => !hidden.has(entry.wire));

		const quotas = all.quotas ?? {};
		const extras = maskedSettings().extraProviders.map((provider) => {
			const vendor = vendorOf(provider.id);
			return {
				...provider,
				vendorName: vendor?.name ?? provider.name,
				quota: quotas[provider.id],
				canCheckin: vendor?.checkin !== undefined,
				canQuota: vendor?.quota !== undefined
			};
		});
		return {
			ok: true,
			plugin: PLUGIN_NAME,
			provider: PROVIDER_ID,
			displayName: PROVIDER_DISPLAY_NAME,
			enabled: enabled(),
			bridgeReady: chatBaseUrl !== undefined,
			providers: {
				extra: extras
			},
			vendors: VENDORS.map((vendor) => ({
				id: vendor.id, name: vendor.name, baseUrl: vendor.baseUrl,
				canQuota: vendor.quota !== undefined, canCheckin: vendor.checkin !== undefined,
				keyless: vendor.keyless === true, local: vendor.local === true
			})),
			/** The full "add provider" catalogue. */
			presets: offeredPresets(),
			/** Local sign-in detection: desktop clients, CLIs, engine OAuth, browser sessions. */
			local,
			localAt: localState.at || undefined,
			checkin: {
				at: checkinState.at || undefined,
				results: checkinResults,
				services: checkinServices,
				streaks: todayCheckin.streaks ?? {},
				totals: todayCheckin.totals ?? {},
				auto: todayCheckin.auto !== false,
				manual: checkinAccounts.manual,
				qoders: checkinAccounts.qoders,
				doubaos: checkinAccounts.doubaos,
				officeaces: checkinAccounts.officeaces,
				custom: checkinAccounts.custom,
				prompt: checkinAccounts.prompt
			},
			engine: {
				running: engine.running,
				port: engine.port ?? null,
				baseUrl: engine.running ? `http://127.0.0.1:${engine.port}/v1` : undefined,
				installed: installedEngineVersion() ?? undefined,
				canStart: resolveEngineBinary({ engineDir: join(stateDir(), "engine") }) !== undefined,
				management: engine.mgmtSecret !== undefined,
				models: entries.filter((entry) => entry.kind === "engine").length,
				log: engine.log.slice(-12)
			},
			freePool: {
				tiers: poolTiers,
				models: entries.filter((entry) => entry.kind === "freepool").map((entry) => entry.wire)
			},
			catalog: decorated,
			catalogVisible: visible,
			hiddenModelIds: all.hiddenModelIds ?? [],
			groups: all.groups ?? [],
			settings: maskedSettings(),
			modelMeta: {
				fetchedAt: meta?.fetchedAt ?? undefined,
				generatedAt: meta?.generatedAt,
				models: meta?.models?.length ?? 0,
				error: metaError || undefined
			},
			counts: {
				engine: decorated.filter((e) => e.kind === "engine").length,
				extra: decorated.filter((e) => e.kind === "extra").length,
				groups: decorated.filter((e) => e.kind === "group").length,
				visible: visible.length,
				hidden: decorated.length - visible.length
			},
			lastError: lastError || undefined,
			capabilities: {
				models: enabled() ? visible.map((entry) => entry.wire) : undefined,
				modelCount: enabled() ? visible.length : 0,
				chatModel: enabled() ? (visible[0]?.wire ?? undefined) : undefined,
				chatHidden: enabled() ? (all.hiddenModelIds ?? []) : undefined,
				reason: enabled() ? undefined : PROVIDER_UNAVAILABLE
			}
		};
	};

	ctx.inject(["webServer"], (webCtx) => {
		webCtx.effect(() => {
			const disposeStatus = webCtx.webServer.register({
				kind: "exact", path: STATUS_PATH,
				handler: async (req, res) => {
					if (req.method !== "GET") { json(res, 405, { error: "method not allowed" }); return; }
					try { json(res, 200, await status()); }
					catch (error) { json(res, 500, { error: error instanceof Error ? error.message : String(error) }); }
				}
			});
			const disposeAction = webCtx.webServer.register({
				kind: "exact", path: ACTION_PATH,
				handler: async (req, res) => {
					if (req.method !== "POST") { json(res, 405, { error: "method not allowed" }); return; }
					const action = actionOf(req.url);
					const body = await readBody(req);
					const startedAt = Date.now();
					try {
						switch (action) {
							case "refresh-models":
							case "refresh-providers": {
								await Promise.all([loadCatalog({ force: true }), refreshMeta({ force: true })]);
								announceModels();
								json(res, 200, {
									ok: true, action,
									message: `已刷新：${currentCatalog().length} 个模型`,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "update-settings": {
								const before = settings.all();
								const patch = { ...body };
								if (typeof patch.apiKey === "string" && patch.apiKey.includes("…")) delete patch.apiKey;
								if (Array.isArray(patch.extraProviders)) {
									const existing = new Map((before.extraProviders ?? []).map((p) => [p.id, p]));
									patch.extraProviders = patch.extraProviders.map((provider) => {
										const previous = existing.get(provider?.id);
										const hasRealKey = provider && typeof provider.apiKey === "string" && provider.apiKey.trim().length > 0 && !provider.apiKey.includes("…");
										if (previous && !hasRealKey) return { ...provider, apiKey: previous.apiKey };
										return provider;
									});
								}
								const next = await settings.update(patch);
								const toggled = before.enabled !== next.enabled;
								const hiddenChanged = JSON.stringify(before.hiddenModelIds ?? []) !== JSON.stringify(next.hiddenModelIds ?? []);
								const sourceChanged = ["baseUrl", "apiKey", "dbPath", "freellmapiHome", "extraProviders", "groups"]
									.some((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(next[key] ?? null));
								const thinkingChanged = JSON.stringify(before.thinking ?? null) !== JSON.stringify(next.thinking ?? null);
								const checkinChanged = JSON.stringify(before.checkin ?? null) !== JSON.stringify(next.checkin ?? null);
								if (toggled || sourceChanged || thinkingChanged) await loadCatalog({ force: true });
								if (toggled || hiddenChanged || sourceChanged || thinkingChanged) announceModels();
								if (checkinChanged) startCheckinSchedule();
								// Turning the provider on means "对外提供模型服务": if the loopback
								// bridge or the local engine is not up yet, start it now instead of
								// making the user hunt for a separate start button.
								let started = [];
								let warning;
								if (next.enabled === true) {
									if (chatBaseUrl === undefined) {
										await ensureBridgeRunning();
										if (chatBaseUrl === undefined) warning = "本机桥接未能启动，模型暂时不可用";
										else started.push("本机桥接");
									}
									if (!engine.running) {
										const result = await ensureEngineRunning();
										if (result?.ok === true) started.push("本地引擎");
										else if (result?.error !== "engine-binary-missing") warning = `本地引擎未启动：${result?.error ?? "未知原因"}`;
									}
								}
								json(res, 200, {
									ok: true, action,
									message: `设置已保存${started.length > 0 ? `；已自动启动${started.join("、")}` : ""}${warning ? `（${warning}）` : ""}`,
									settings: maskedSettings(), elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "ai-generate-group": {
								// Build a model-group suggestion from the models that are already
								// configured and visible. The AI picks; a deterministic fallback
								// still fills the form when no model can answer.
								const snapshot = settings.all();
								const hidden = new Set(Array.isArray(snapshot.hiddenModelIds) ? snapshot.hiddenModelIds : []);
								const candidates = currentCatalog().filter((entry) => entry && typeof entry.wire === "string" && entry.wire.length > 0 && entry.kind !== "group" && !hidden.has(entry.wire));
								if (candidates.length === 0) {
									json(res, 400, { ok: false, action, error: "当前没有可用模型：请先接入厂商或刷新模型" });
									return;
								}
								const strategy = ["random", "synthesize", "best_of"].includes(body.strategy) ? body.strategy : "random";
								const purpose = String(body.purpose ?? body.description ?? "").trim().slice(0, 600);
								const limit = Math.max(1, Math.min(12, Number(body.limit) > 0 ? Math.round(Number(body.limit)) : 4));
								const requestedName = String(body.name ?? "").trim();
								const listing = candidates.map((entry) => `- ${entry.wire}${entry.displayName ? ` （${entry.displayName}）` : ""}`).join("\n");
								const instruction = [
									"你是 DeepSeek Harness 的模型组配置助手。",
									"模型组会按策略调度成员模型：random = 随机挑一个并按顺序故障转移；synthesize = 所有成员回答后由评审模型整合；best_of = 所有成员回答后由评审模型择优。",
									"只能从用户给出的可用模型列表里选择成员，不能编造 id；挑选最适合用途的模型，数量不超过上限。",
									"只输出一个 JSON 对象，不要输出解释或代码块标记：{\"name\":\"组名\",\"description\":\"一句话描述\",\"models\":[\"wire1\",\"wire2\"]}。",
									"组名只能使用字母、数字、点、下划线和连字符。"
								].join("\n");
								let answer;
								let aiError;
								const model = typeof body.model === "string" && body.model.trim().length > 0
									? body.model.trim()
									: (typeof snapshot.judgeModel === "string" ? snapshot.judgeModel : "");
								try {
									answer = await askModel(model, [
										{ role: "system", content: instruction },
										{ role: "user", content: `用途 / 描述：${purpose || "（未指定，挑一组通用、稳定的组合）"}\n期望策略：${strategy}\n最多成员数：${limit}\n用户指定的组名：${requestedName || "（未指定，请起一个合适的）"}\n\n可用模型：\n${listing}\n\n只输出 JSON 对象：{"name":"组名","description":"一句话描述","models":["wire1","wire2"]}` }
									]);
								} catch (error) {
									aiError = error instanceof Error ? error.message : String(error);
								}
								let parsed;
								if (typeof answer === "string") {
									const cleaned = answer.replace(/```(?:json)?/gi, "").trim();
									const start = cleaned.indexOf("{");
									const end = cleaned.lastIndexOf("}");
									if (start >= 0 && end > start) {
										try { parsed = JSON.parse(cleaned.slice(start, end + 1)); } catch { /* unparseable answer → fallback */ }
									}
								}
								const known = new Map(candidates.map((entry) => [entry.wire, entry]));
								let models = Array.isArray(parsed?.models)
									? [...new Set(parsed.models.filter((wire) => typeof wire === "string" && known.has(wire)))]
									: [];
								models = models.slice(0, limit);
								const aiUsed = models.length > 0;
								if (!aiUsed) models = candidates.slice(0, limit).map((entry) => entry.wire);
								const nameOk = (value) => typeof value === "string" && /^[A-Za-z0-9._-]+$/.test(value.trim());
								let name = nameOk(parsed?.name) ? parsed.name.trim() : (nameOk(requestedName) ? requestedName : "");
								if (name.length === 0) name = "ai-group";
								const taken = new Set([
									...((Array.isArray(snapshot.groups) ? snapshot.groups : []).map((group) => group?.name)),
									...currentCatalog().map((entry) => entry.wire)
								]);
								if (taken.has(name)) {
									let n = 2;
									while (taken.has(`${name}-${n}`)) n += 1;
									name = `${name}-${n}`;
								}
								const description = typeof parsed?.description === "string" && parsed.description.trim().length > 0
									? parsed.description.trim().slice(0, 200)
									: (purpose || "AI 生成的模型组");
								const chosenStrategy = typeof parsed?.strategy === "string" && ["random", "synthesize", "best_of"].includes(parsed.strategy)
									? parsed.strategy
									: strategy;
								json(res, 200, {
									ok: true, action, aiUsed,
									...(aiError ? { aiError } : {}),
									group: { name, description, strategy: chosenStrategy, models, enabled: true },
									message: aiUsed
										? `AI 已生成模型组「${name}」，自动勾选 ${models.length} 个模型，请检查后保存`
										: `AI 未返回可用结果${aiError ? `（${aiError}）` : ""}，已按可用模型自动勾选 ${models.length} 个，请检查后保存`,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "save-groups": {
								const next = await settings.update({ groups: body.groups });
								await loadCatalog({ force: true });
								announceModels();
								json(res, 200, { ok: true, action, message: `已保存 ${next.groups.length} 个模型组`, groups: next.groups, elapsedMs: Date.now() - startedAt });
								return;
							}
							case "ai-import": {
								// One paste, many providers. Structured parsing first, then a model
								// only when the deterministic passes find nothing.
								const text = typeof body.text === "string" ? body.text : "";
								if (text.trim().length === 0) {
									json(res, 400, { ok: false, action, error: "请先粘贴要导入的配置" });
									return;
								}
								const parsed = parseImport(text);
								let entries = parsed.entries;
								let aiUsed = false;
								let aiError;
								if (entries.length === 0) {
									try {
										const answer = await askModel(body.model, [
											{ role: "system", content: buildImportPrompt() },
											{ role: "user", content: text }
										]);
										entries = mergeModelEntries(entries, answer);
										aiUsed = entries.length > 0;
									} catch (error) {
										aiError = error instanceof Error ? error.message : String(error);
									}
								}
								if (entries.length === 0) {
									json(res, 200, {
										ok: true, action, token: undefined,
										message: `没有解析出可用的厂商与密钥${aiError ? `（AI：${aiError}）` : ""}`,
										providers: [], method: parsed.method, aiUsed: false,
										elapsedMs: Date.now() - startedAt
									});
									return;
								}
								// Keys stay on the Host; the page gets masks plus a one-shot token.
								const providers = entriesToProviders(entries);
								const token = randomUUID();
								pendingImports.set(token, { providers, createdAt: Date.now() });
								for (const [key, value] of pendingImports) {
									if (Date.now() - value.createdAt > 600_000) pendingImports.delete(key);
								}
								json(res, 200, {
									ok: true, action, token,
									message: `解析出 ${providers.length} 个厂商${aiUsed ? "（模型解析）" : `（${parsed.method}）`}`,
									providers: providers.map((provider) => ({
										id: provider.id, name: provider.name, baseUrl: provider.baseUrl,
										models: provider.models, enabled: provider.enabled,
										keyHint: maskKey(provider.apiKey)
									})),
									method: parsed.method, aiUsed, aiError,
									counts: parsed.counts,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "apply-import": {
								const token = typeof body.token === "string" ? body.token : "";
								const pending = pendingImports.get(token);
								if (pending === undefined) {
									json(res, 400, { ok: false, action, error: "导入结果已过期，请重新解析" });
									return;
								}
								pendingImports.delete(token);
								const current = settings.get("extraProviders") ?? [];
								const byId = new Map(current.map((provider) => [provider.id, provider]));
								for (const provider of pending.providers) byId.set(provider.id, provider);
								const next = await settings.update({ extraProviders: [...byId.values()] });
								await loadCatalog({ force: true });
								announceModels();
								json(res, 200, {
									ok: true, action,
									message: `已导入 ${pending.providers.length} 个厂商（共 ${next.extraProviders.length} 个）`,
									settings: maskedSettings(), elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "save-providers": {
								const incoming = Array.isArray(body.providers) ? body.providers : [];
								const before = new Map((settings.get("extraProviders") ?? []).map((p) => [p.id, p]));
								const hydrated = incoming.map((provider) => {
									const previous = before.get(provider?.id);
									const hasRealKey = provider && typeof provider.apiKey === "string" && provider.apiKey.trim().length > 0 && !provider.apiKey.includes("…");
									if (previous && !hasRealKey) return { ...provider, apiKey: previous.apiKey };
									return provider;
								});
								const next = await settings.update({ extraProviders: normalizeExtraProviders(hydrated) });
								await loadCatalog({ force: true });
								announceModels();
								json(res, 200, {
									ok: true, action, message: `已保存 ${next.extraProviders.length} 个厂商`,
									settings: maskedSettings(), elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "add-provider": {
								// One vendor, picked from the preset catalogue: save its key (or
								// adopt a keyless vendor) and pull its model list. A vendor may be
								// known to the registry (base URL, quota) without being in the
								// preset catalogue, so fall back to it.
								const rawId = String(body.preset ?? body.id ?? "").trim().toLowerCase();
								const preset = presetOf(rawId);
								const known = vendorOf(rawId);
								if (preset === undefined && known === undefined) { json(res, 400, { ok: false, action, error: "未知厂商" }); return; }
								const vendorId = preset?.id ?? known.id;
								const vendorLabel = preset?.name ?? known.name;
								const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
								const keyless = preset?.keyless === true || known?.keyless === true;
								if (apiKey.length === 0 && !keyless) {
									json(res, 400, { ok: false, action, error: `${vendorLabel} 需要 API key` });
									return;
								}
								const baseUrl = typeof body.baseUrl === "string" && body.baseUrl.trim().length > 0
									? body.baseUrl.trim()
									: (known?.baseUrl ?? "");
								if (baseUrl.length === 0) {
									json(res, 400, { ok: false, action, error: `${vendorLabel} 还没有已知的 OpenAI 兼容地址，请填写 Base URL` });
									return;
								}
								const current = settings.get("extraProviders") ?? [];
								const byId = new Map(current.map((provider) => [provider.id, provider]));
								const previous = byId.get(vendorId);
								byId.set(vendorId, {
									id: vendorId,
									name: vendorLabel,
									baseUrl,
									apiKey,
									models: previous?.models ?? [],
									enabled: true
								});
								await settings.update({ extraProviders: [...byId.values()] });
								await loadCatalog({ force: true });
								announceModels();
								const added = (extraModels.get(vendorId) ?? []).length;
								json(res, 200, {
									ok: true, action,
									message: added > 0 ? `已接入 ${vendorLabel}（${added} 个模型）` : `已接入 ${vendorLabel}`,
									models: (extraModels.get(vendorId) ?? []).map((m) => m.id),
									settings: maskedSettings(), elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "import-session": {
								// Try to adopt a vendor credential that this machine already holds
								// from a prior sign-in — from any client, CLI or browser helper.
								const wanted = Array.isArray(body.ids) && body.ids.length > 0
									? body.ids.map((id) => String(id))
									: null;
								const discovered = await discoverCredentials({ saved: settings.get("extraProviders") ?? [] });
								const candidates = discovered.entries.filter((entry) => {
									if (entry.alreadySaved) return false;
									if (wanted !== null && !wanted.includes(entry.id)) return false;
									return true;
								});
								if (candidates.length === 0) {
									json(res, 200, {
										ok: true, action,
										message: wanted === null
											? "没有发现本机已登录的厂商 session"
											: "所选厂商没有可导入的 session",
										imported: [], settings: maskedSettings(), elapsedMs: Date.now() - startedAt
									});
									return;
								}
								const current = settings.get("extraProviders") ?? [];
								const byId = new Map(current.map((provider) => [provider.id, provider]));
								for (const entry of candidates) {
									byId.set(entry.id, {
										id: entry.id,
										name: entry.name,
										baseUrl: entry.baseUrl,
										apiKey: entry.apiKey,
										models: [],
										enabled: true
									});
								}
								await settings.update({ extraProviders: [...byId.values()] });
								await loadCatalog({ force: true });
								announceModels();
								json(res, 200, {
									ok: true, action,
									message: `已从本机 session 导入 ${candidates.length} 个厂商`,
									imported: candidates.map((entry) => entry.id),
									settings: maskedSettings(), elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "detect-sessions": {
								// Preview what could be imported, without importing it.
								const discovered = await discoverCredentials({ saved: settings.get("extraProviders") ?? [] });
								json(res, 200, {
									ok: true, action,
									message: `发现 ${discovered.entries.length} 个可用厂商（扫描 ${discovered.scanned} 个文件）`,
									providers: discovered.entries.map((entry) => ({
										id: entry.id,
										name: entry.name,
										baseUrl: entry.baseUrl,
										source: entry.source,
										detail: entry.detail,
										alreadySaved: entry.alreadySaved === true,
										hasKey: typeof entry.apiKey === "string" && entry.apiKey.length > 0,
										keyHint: entry.apiKey ? maskKey(entry.apiKey) : ""
									})),
									scanned: discovered.scanned,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "discover-providers": {
								// Universal discovery: env vars + any credential file on this
								// machine + what is already configured. No client is named.
								const discovered = await discoverCredentials({ saved: settings.get("extraProviders") ?? [] });
								json(res, 200, {
									ok: true, action,
									message: discovered.entries.length > 0
										? `发现 ${discovered.entries.length} 个厂商（扫描 ${discovered.scanned} 个文件）`
										: "没有发现可导入的厂商：可设置厂商环境变量、在本机登录客户端，或直接添加",
									providers: discovered.entries.map((entry) => ({
										id: entry.id,
										name: entry.name,
										baseUrl: entry.baseUrl,
										source: entry.source,
										detail: entry.detail,
										alreadySaved: entry.alreadySaved === true,
										hasKey: typeof entry.apiKey === "string" && entry.apiKey.length > 0,
										keyHint: entry.apiKey ? maskKey(entry.apiKey) : ""
									})),
									scanned: discovered.scanned,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "import-discovered": {
								const wanted = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string" && id.length > 0) : null;
								const discovered = await discoverCredentials({ saved: settings.get("extraProviders") ?? [] });
								const chosen = discovered.entries.filter((entry) => wanted === null ? !entry.alreadySaved : wanted.includes(entry.id));
								if (chosen.length === 0) {
									json(res, 200, { ok: true, action, message: "没有新的可导入厂商", settings: maskedSettings(), elapsedMs: Date.now() - startedAt });
									return;
								}
								const current = settings.get("extraProviders") ?? [];
								const byId = new Map(current.map((provider) => [provider.id, provider]));
								for (const entry of chosen) {
									byId.set(entry.id, {
										id: entry.id, name: entry.name, baseUrl: entry.baseUrl,
										apiKey: entry.apiKey, models: [], enabled: true
									});
								}
								const next = await settings.update({ extraProviders: [...byId.values()] });
								await loadCatalog({ force: true });
								announceModels();
								json(res, 200, {
									ok: true, action,
									message: `已导入 ${chosen.length} 个厂商（共 ${next.extraProviders.length} 个）`,
									added: chosen.map((entry) => entry.id),
									settings: maskedSettings(), elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "detect-local": {
								// Which sources are signed in on this machine? Works for a
								// selected batch (`ids`) as well as for everything.
								const ids = Array.isArray(body.ids)
									? body.ids.map((id) => String(id)).filter((id) => id.length > 0)
									: undefined;
								const list = ids !== undefined && ids.length > 0
									? await refreshLocal({ ids, force: true })
									: await refreshLocal({ force: true });
								const summary = summarizeLocal(list);
								// Re-read the credentials each check-in provider can actually use,
								// so the Check-in page reflects browser/client/terminal sign-ins too.
								invalidateCheckinReady();
								await refreshCheckinReady();
								const readyKinds = checkinReady.kinds ?? new Map();
								const readyAccounts = [...readyKinds.values()].reduce((sum, count) => sum + count, 0);
								const checkinText = readyAccounts > 0
									? `签到可用：${readyKinds.size} 个服务、${readyAccounts} 个账号`
									: "未发现可用的签到账号";
								const localText = ids !== undefined && ids.length > 0
									? `已检测 ${list.length} 个接入方：${list.filter((entry) => entry.loggedIn).length} 个已登录`
									: summary.text;
								json(res, 200, {
									ok: true, action, local: list, all: localState.entries,
									checkin: { services: readyKinds.size, accounts: readyAccounts },
									message: `${localText}；${checkinText}`,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "start-signin": {
								// Only sources whose `login` is device / paste / link can be
								// authorised in a browser. A key-only source must never show this
								// flow, so it is refused here as well as hidden in the page.
								const preset = presetOf(String(body.vendor ?? ""));
								if (preset === undefined) { json(res, 400, { ok: false, action, error: "未知厂商" }); return; }
								if (preset.kind === "engine") {
									// Subscription / OAuth sources are signed in through the bundled
									// engine's management API: it speaks the real provider OAuth flows
									// and writes the credential into its auth directory.
									if (!engine.running) {
										// The engine starts in the background with the plugin. If it is
										// not up yet (or an earlier start failed), try once more on
										// demand instead of pointing at a tab that no longer exists.
										const result = await ensureEngineRunning();
										if (!engine.running) {
											const reason = result?.error === "engine-binary-missing"
												? "未安装引擎二进制"
												: (result?.error ?? "启动失败");
											json(res, 400, { ok: false, action, error: `内置引擎未运行，无法开始订阅授权：${reason}（请检查引擎配置或重启插件）` });
											return;
										}
									}
									if (typeof engine.mgmtSecret !== "string" || engine.mgmtSecret.length === 0) {
										json(res, 500, { ok: false, action, error: "引擎管理接口尚未启用，请重启插件后再试" });
										return;
									}
									let started;
									try {
										started = await new Mgmt(engine.port, engine.mgmtSecret).authUrl(preset.engineProvider ?? preset.id);
									} catch (error) {
										json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error) });
										return;
									}
									const state = typeof started?.state === "string" ? started.state : "";
									const authorizeUrl = typeof started?.url === "string" ? started.url : "";
									if (state.length === 0 || authorizeUrl.length === 0) {
										json(res, 500, {
											ok: false, action,
											error: `${preset.name} 没有返回授权地址（${typeof started?.error === "string" ? started.error : "未知原因"}）`
										});
										return;
									}
									const flow = started?.flow === "device" ? "device" : "callback";
									engineSignins.set(state, {
										vendor: preset.id,
										provider: preset.engineProvider ?? preset.id,
										flow,
										createdAt: Date.now()
									});
									for (const [key, pending] of engineSignins) {
										if (Date.now() - pending.createdAt > 10 * 60_000) engineSignins.delete(key);
									}
									json(res, 200, {
										ok: true, action, id: state, engine: true, flow,
										authorizeUrl,
										userCode: typeof started?.user_code === "string" ? started.user_code : "",
										expiresIn: started?.expires_in,
										redirectUrl: "", opened: false,
										message: flow === "device" ? `已生成 ${preset.name} 的设备授权` : `已生成 ${preset.name} 授权链接`,
										elapsedMs: Date.now() - startedAt
									});
									return;
								}
								if (preset.webAuth !== true) {
									json(res, 400, { ok: false, action, error: `${preset.name} 需要填写 API key，不支持网页授权` });
									return;
								}
								const authorizeUrl = typeof preset.url === "string" ? preset.url : "";
								if (authorizeUrl.length === 0) {
									json(res, 400, { ok: false, action, error: `${preset.name} 没有可用的网页登录地址，请在本机客户端登录，或用 API key` });
									return;
								}
								const record = signIns.start({ vendor: preset.id });
								let redirectUrl = "";
								try {
									redirectUrl = await signIns.listen(record.id, { param: "token" });
								} catch (error) {
									signIns.cancel(record.id);
									json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error) });
									return;
								}
								json(res, 200, {
									ok: true, action, id: record.id,
									authorizeUrl, redirectUrl, opened: false, login: preset.login,
									flow: "callback", engine: false,
									message: `请打开授权页完成 ${preset.name} 登录`,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "poll-signin": {
								const id = String(body.id ?? "");
								const localSession = signIns.state(id);
								if (localSession !== undefined) {
									json(res, 200, { ok: true, action, ready: localSession.ready, vendor: localSession.vendor, redirectUrl: localSession.redirectUrl, error: localSession.error, elapsedMs: Date.now() - startedAt });
									return;
								}
								const pending = engineSignins.get(id);
								if (pending === undefined) { json(res, 400, { ok: false, action, error: "授权会话已过期" }); return; }
								try {
									const result = await new Mgmt(engine.port, engine.mgmtSecret).oauthStatus(id);
									json(res, 200, {
										ok: true, action, engine: true, vendor: pending.vendor, flow: pending.flow,
										ready: result?.status === "ok",
										state: result?.status ?? "wait",
										error: typeof result?.error === "string" ? result.error : undefined,
										elapsedMs: Date.now() - startedAt
									});
								} catch (error) {
									json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error), elapsedMs: Date.now() - startedAt });
								}
								return;
							}
							case "engine-callback": {
								// Callback-style engine OAuth: the user pastes the redirect URL
								// they were sent to, the engine exchanges the code itself.
								const id = String(body.id ?? "");
								const pending = engineSignins.get(id);
								if (pending === undefined) { json(res, 400, { ok: false, action, error: "授权会话已过期" }); return; }
								const redirectUrl = typeof body.redirectUrl === "string" ? body.redirectUrl.trim() : "";
								if (redirectUrl.length === 0) { json(res, 400, { ok: false, action, error: "请粘贴浏览器地址栏里的完整回调链接" }); return; }
								try {
									await new Mgmt(engine.port, engine.mgmtSecret).oauthCallback(pending.provider, redirectUrl);
									json(res, 200, { ok: true, action, message: "已提交回调，正在完成授权", elapsedMs: Date.now() - startedAt });
								} catch (error) {
									json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error), elapsedMs: Date.now() - startedAt });
								}
								return;
							}
							case "finish-signin": {
								const id = String(body.id ?? "");
								const state = signIns.state(id);
								if (state !== undefined) {
									let token = state.token;
									if (typeof body.token === "string" && body.token.trim().length > 0) {
										token = signIns.accept(id, body.token);
									}
									if (typeof token !== "string" || token.length === 0) {
										json(res, 400, { ok: false, action, error: "还没有拿到 token：请在浏览器完成登录，或直接粘贴 token" });
										return;
									}
									const preset = presetOf(state.vendor);
									const known = vendorOf(state.vendor);
									const current = settings.get("extraProviders") ?? [];
									const byId = new Map(current.map((provider) => [provider.id, provider]));
									const existing = byId.get(state.vendor);
									byId.set(state.vendor, {
										id: state.vendor,
										name: preset?.name ?? known?.name ?? state.vendor,
										baseUrl: existing?.baseUrl ?? known?.baseUrl ?? (preset?.kind === "engine" ? `engine://${state.vendor}` : ""),
										apiKey: token,
										models: existing?.models ?? [],
										enabled: true
									});
									signIns.consume(id);
									const next = await settings.update({ extraProviders: [...byId.values()] });
									await loadCatalog({ force: true });
									announceModels();
									json(res, 200, {
										ok: true, action,
										message: `已授权并保存 ${preset?.name ?? state.vendor}`,
										settings: maskedSettings(), count: next.extraProviders.length,
										elapsedMs: Date.now() - startedAt
									});
									return;
								}
								const pending = engineSignins.get(id);
								if (pending === undefined) { json(res, 400, { ok: false, action, error: "授权会话已过期" }); return; }
								try {
									const result = await new Mgmt(engine.port, engine.mgmtSecret).oauthStatus(id);
									if (result?.status !== "ok") {
										json(res, 400, { ok: false, action, error: "授权还没有完成，请继续在浏览器里完成登录" });
										return;
									}
									engineSignins.delete(id);
									await refreshLocal({ force: true });
									await loadCatalog({ force: true });
									announceModels();
									const preset = presetOf(pending.vendor);
									json(res, 200, {
										ok: true, action, engine: true,
										message: `已授权 ${preset?.name ?? pending.vendor}`,
										settings: maskedSettings(), elapsedMs: Date.now() - startedAt
									});
								} catch (error) {
									json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error), elapsedMs: Date.now() - startedAt });
								}
								return;
							}
							case "cancel-signin": {
								const id = String(body.id ?? "");
								signIns.cancel(id);
								const pending = engineSignins.get(id);
								if (pending !== undefined) {
									engineSignins.delete(id);
									try { await new Mgmt(engine.port, engine.mgmtSecret).cancel(id); } catch { /* session may already be gone */ }
								}
								json(res, 200, { ok: true, action, elapsedMs: Date.now() - startedAt });
								return;
							}
							case "refresh-quotas": {
								const quotas = await refreshQuotas();
								json(res, 200, {
									ok: true, action,
									message: `已更新 ${Object.keys(quotas).length} 个厂商的额度`,
									quotas, elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "run-checkin": {
								const state = await runCheckinNow({ force: body.force === true });
								const signed = state.results.filter((r) => r.state === "signed").length;
								const already = state.results.filter((r) => r.state === "already").length;
								const failed = state.results.filter((r) => r.state === "failed").length;
								json(res, 200, {
									ok: true, action,
									message: state.results.length === 0
										? "这台机器上没有可签到的服务"
										: `签到：${signed} 个领到，${already} 个今天已签${failed > 0 ? `，${failed} 个失败` : ""}`,
									checkin: state, elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "checkin-state": {
								const state = await readCheckin();
								json(res, 200, { ok: true, action, checkin: state, elapsedMs: Date.now() - startedAt });
								return;
							}
							case "checkin-set-auto": {
								const { setAuto } = await import("./checkin/index.js");
								await setAuto(stateDir(), body.on !== false);
								json(res, 200, { ok: true, action, message: body.on !== false ? "已开启自动签到" : "已关闭自动签到", elapsedMs: Date.now() - startedAt });
								return;
							}
							case "checkin-add-manual": {
								const { addManualAccount, manualKinds } = await import("./checkin/ext.js");
								const kind = String(body.kind ?? "");
								const fields = body.fields && typeof body.fields === "object" ? body.fields : {};
								const known = (await manualKinds()).find((k) => k.id === kind);
								if (known === undefined) { json(res, 400, { ok: false, action, error: "这个签到服务不能手动填凭据" }); return; }
								const payload = {};
								for (const f of known.fields ?? []) {
									const value = String(fields[f.key] ?? "").trim();
									if (value.length > 0) payload[f.key] = value;
								}
								try {
									await addManualAccount(kind, payload, typeof body.name === "string" ? body.name : "");
									invalidateCheckinReady();
									json(res, 200, { ok: true, action, message: `已添加 ${known.label} 的账号` });
								} catch (error) {
									json(res, 400, { ok: false, action, error: error instanceof Error ? error.message : String(error) });
								}
								return;
							}
							case "checkin-remove-manual": {
								const { removeManualAccount } = await import("./checkin/ext.js");
								const removed = await removeManualAccount(String(body.kind ?? ""), String(body.id ?? ""));
								invalidateCheckinReady();
								json(res, 200, { ok: true, action, message: removed ? "已删除账号" : "没有找到这个账号" });
								return;
							}
							case "checkin-add-qoder": {
								const accounts = await import("./checkin/accounts.js");
								const pat = String(body.pat ?? "").trim();
								if (pat.length < 20) { json(res, 400, { ok: false, action, error: "Qoder 个人访问令牌（PAT）不对：太短" }); return; }
								const id = await accounts.addQoder({ paths: { home: stateDir() } }, {
									pat,
									region: body.region === "intl" ? "intl" : "cn",
									name: typeof body.name === "string" ? body.name : ""
								});
								invalidateCheckinReady();
								json(res, 200, { ok: true, action, message: `已添加 Qoder 账号（#${id}）` });
								return;
							}
							case "checkin-remove-qoder": {
								const accounts = await import("./checkin/accounts.js");
								await accounts.removeQoder({ paths: { home: stateDir() } }, String(body.id ?? ""));
								invalidateCheckinReady();
								json(res, 200, { ok: true, action, message: "已删除 Qoder 账号" });
								return;
							}
							case "checkin-add-doubao": {
								const accounts = await import("./checkin/accounts.js");
								const cookie = String(body.cookie ?? "").trim();
								if (cookie.length < 8) { json(res, 400, { ok: false, action, error: "豆包 Cookie 看起来不完整" }); return; }
								const id = await accounts.addDoubao({ paths: { home: stateDir() } }, {
									cookie,
									name: typeof body.name === "string" ? body.name : ""
								});
								invalidateCheckinReady();
								json(res, 200, { ok: true, action, message: `已添加豆包账号（#${id}）` });
								return;
							}
							case "checkin-remove-doubao": {
								const accounts = await import("./checkin/accounts.js");
								await accounts.removeDoubao({ paths: { home: stateDir() } }, String(body.id ?? ""));
								invalidateCheckinReady();
								json(res, 200, { ok: true, action, message: "已删除豆包账号" });
								return;
							}
							case "checkin-remove-officeace": {
								const accounts = await import("./checkin/accounts.js");
								await accounts.removeOfficeAce({ paths: { home: stateDir() } }, String(body.id ?? ""));
								invalidateCheckinReady();
								json(res, 200, { ok: true, action, message: "已删除 OfficeAce 账号" });
								return;
							}
							case "checkin-scan-doubao": {
								if (process.env.DSH_CONNECT_LOCAL_NO_BROWSERS === "1") {
									json(res, 200, { ok: true, action, added: [], message: "已禁用本机浏览器 Cookie 读取" });
									return;
								}
								const { findDoubaoLogins, readDoubaoCookie } = await import("./checkin/browser-cookies.js");
								const accounts = await import("./checkin/accounts.js");
								const acctCtx = { paths: { home: stateDir() } };
								const userHome = process.env.DSH_CONNECT_LOCAL_HOME ?? undefined;
								let logins = [];
								try { logins = await findDoubaoLogins(userHome); } catch { logins = []; }
								const added = [];
								const seenLabels = new Set();
								for (const login of logins) {
									if (seenLabels.has(login.label)) continue;
									seenLabels.add(login.label);
									try {
										const cookie = await readDoubaoCookie(login, process.platform);
										if (typeof cookie !== "string" || cookie.trim().length < 8) continue;
										const id = await accounts.addDoubao(acctCtx, { cookie: cookie.trim(), name: `豆包（${login.label}）`, from: "browser" });
										added.push({ id, label: login.label });
									} catch { /* keychain / DPAPI refused */ }
								}
								if (added.length > 0) invalidateCheckinReady();
								json(res, 200, {
									ok: true, action, added,
									message: added.length > 0 ? `已从本机浏览器添加 ${added.length} 个豆包账号` : "本机浏览器里没有可读取的豆包登录"
								});
								return;
							}
							case "checkin-import-custom": {
								const { importCustom } = await import("./checkin/ext.js");
								try {
									const saved = await importCustom(String(body.text ?? ""));
									invalidateCheckinReady();
									json(res, 200, { ok: true, action, message: `已导入自定义签到服务：${saved.id}`, id: saved.id, targets: saved.targets });
								} catch (error) {
									json(res, 400, { ok: false, action, error: error instanceof Error ? error.message : String(error) });
								}
								return;
							}
							case "checkin-delete-custom": {
								const { deleteCustom } = await import("./checkin/ext.js");
								await deleteCustom(String(body.id ?? ""));
								invalidateCheckinReady();
								json(res, 200, { ok: true, action, message: "已删除自定义签到服务" });
								return;
							}
							case "officeace-login-start": {
								const { startOfficeAceLogin } = await import("./checkin/officeace.js");
								let started;
								try { started = await startOfficeAceLogin(); } catch (error) { json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error) }); return; }
								pendingOfficeAce.set(started.state, { codeVerifier: started.codeVerifier, dpopPrivateJwk: started.dpopPrivateJwk, createdAt: Date.now() });
								for (const [key, pending] of pendingOfficeAce) {
									if (Date.now() - pending.createdAt > 15 * 60_000) pendingOfficeAce.delete(key);
								}
								json(res, 200, { ok: true, action, id: started.state, authorizeUrl: started.url, message: "请打开授权页，用华为云账号登录" });
								return;
							}
							case "officeace-login-poll": {
								const id = String(body.id ?? "");
								const pending = pendingOfficeAce.get(id);
								if (pending === undefined) { json(res, 400, { ok: false, action, error: "授权会话已过期" }); return; }
								const officeace = await import("./checkin/officeace.js");
								const code = await officeace.pollOfficeAceCode(id);
								if (typeof code !== "string" || code.length === 0) { json(res, 200, { ok: true, action, ready: false }); return; }
								try {
									const cred = await officeace.exchangeOfficeAceCode(code, pending.codeVerifier, pending.dpopPrivateJwk);
									const accounts = await import("./checkin/accounts.js");
									const acctId = await accounts.addOfficeAce({ paths: { home: stateDir() } }, cred);
									pendingOfficeAce.delete(id);
									invalidateCheckinReady();
									json(res, 200, { ok: true, action, ready: true, accountId: acctId, message: `已添加 OfficeAce 账号（#${acctId}）` });
								} catch (error) {
									pendingOfficeAce.delete(id);
									json(res, 400, { ok: false, action, error: error instanceof Error ? error.message : String(error) });
								}
								return;
							}
							case "officeace-login-cancel": {
								pendingOfficeAce.delete(String(body.id ?? ""));
								json(res, 200, { ok: true, action });
								return;
							}
							case "route-check": {
								const routes = await ctx.llm.listModels(PROVIDER_ID).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }));
								json(res, 200, {
									ok: true, action, enabled: enabled(), bridgeReady: chatBaseUrl !== undefined,
									baseUrl: chatBaseUrl, routes, elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "self-test":
							case "test-model": {
								if (!enabled()) {
									json(res, 400, { ok: false, action, error: "提供器未开启，请先到设置里打开开关。" });
									return;
								}
								const wanted = typeof body.model === "string" && body.model.trim().length > 0
									? body.model.trim()
									: queryOf(req.url).get("model") ?? "";
								const probeModel = wanted || currentCatalog().find((entry) => !(settings.get("hiddenModelIds") ?? []).includes(entry.wire))?.wire || "";
								if (probeModel.length === 0) { json(res, 400, { ok: false, action, error: "没有可测试的模型：请先刷新模型目录或连接 FreeLLMAPI" }); return; }
								let reply = "", failure, kinds = [];
								try {
									for await (const chunk of ctx.llm.stream({
										provider: PROVIDER_ID, model: probeModel,
										systemPrompt: "你是一个简洁的助手。",
										messages: [{ role: "user", content: [{ type: "text", text: "只回复两个字：通了" }], source: { kind: "user" } }],
										maxTokens: 512
									})) {
										kinds.push(chunk.type);
										if (chunk.type === "text-delta" && typeof chunk.text === "string") reply += chunk.text;
										if (chunk.type === "finish" && chunk.reason?.kind === "error") {
											failure = chunk.reason.failure?.message ?? "stream finished with an error";
										}
									}
								} catch (error) { failure = error instanceof Error ? error.message : String(error); }
								const ok = failure === undefined && reply.length > 0;
								json(res, 200, {
									ok, action, model: probeModel,
									reply: reply.length > 0 ? reply : undefined,
									chunks: kinds.join(","), error: ok ? undefined : failure ?? "没有收到文本回复",
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "open-dashboard": {
								const target = typeof body.url === "string" && body.url.trim().length > 0 ? body.url.trim() : baseUrl();
								const opened = openBrowser(target);
								json(res, 200, { ok: opened, action, message: opened ? `已在浏览器打开 ${target}` : `无法打开链接：${target}`, elapsedMs: Date.now() - startedAt });
								return;
							}
							default:
								json(res, 400, { ok: false, action, error: `未知操作：${action}` });
						}
					} catch (error) {
						json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error), elapsedMs: Date.now() - startedAt });
					}
				}
			});
			return () => { disposeStatus(); disposeAction(); };
		});
	});

	ctx.logger?.info?.(`${PLUGIN_NAME}: 已挂载模型提供器`);
}

export { PROVIDER_UNAVAILABLE, summarizeError };
