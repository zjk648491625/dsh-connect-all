/**
 * dsh-connect-freellmapi
 *
 * Connects DeepSeek Harness to a FreeLLMAPI gateway: reads FreeLLMAPI's SQLite
 * configuration (providers, models, unified API key, its own custom model
 * groups), exposes the gateway's `/v1` models as an ordinary DSH model provider
 * through a loopback bridge, and layers local model groups (random /
 * synthesize / best_of) plus extra OpenAI-compatible providers on top.
 *
 * @module dsh-connect-freellmapi
 */

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";

import {
	ACTION_PATH, MODELS_TTL_MS, PLUGIN_NAME, PROVIDER_DISPLAY_NAME, PROVIDER_ID,
	STATUS_PATH
} from "./constants.js";
import { createFreellmapiAdapter } from "./adapter.js";
import { BRIDGE_MODEL, startChatBridge } from "./chat.js";
import {
	completeOnce, dbCandidates, fetchModels, readDbConfig, resolveDbPath, summarizeError, v1Url
} from "./freellmapi.js";
import { detectProviders, maskDetected } from "./detect.js";
import { buildAiImportPrompt, entriesToProviders, fetchProviderModels, KNOWN_VENDORS, maskKey, normalizeExtraProviders, parseAiEntries, parseConfigText } from "./extra.js";
import { readOpencodeConfig, writeOpencodeConfig } from "./opencode.js";
import { opencodeAuthPath } from "./paths.js";
import { SettingsStore } from "./settings.js";
import { dshHome } from "./paths.js";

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
	"FreeLLMAPI 提供器未开启：到设置里打开开关后，FreeLLMAPI 的模型即可用于对话与工具调用。";

/** Open a URL in the OS default browser (best effort, loopback only). */
function openExternal(url) {
	const safe = typeof url === "string" && /^https?:\/\//i.test(url) ? url : "";
	if (safe.length === 0) return false;
	try {
		let child;
		if (process.platform === "win32") child = spawn("cmd", ["/c", "start", "", safe], { detached: true, stdio: "ignore" });
		else if (process.platform === "darwin") child = spawn("open", [safe], { detached: true, stdio: "ignore" });
		else child = spawn("xdg-open", [safe], { detached: true, stdio: "ignore" });
		child.on("error", () => {});
		child.unref();
		return true;
	} catch {
		return false;
	}
}

/** List other dsh-connect-* plugins that have state on this machine. */
async function listLocalConnectors() {
	try {
		const entries = await readdir(`${dshHome()}/state`, { withFileTypes: true });
		return entries
			.filter((entry) => entry.isDirectory() && entry.name.startsWith("dsh-connect-") && entry.name !== PLUGIN_NAME)
			.map((entry) => entry.name.slice("dsh-connect-".length))
			.sort();
	} catch {
		return [];
	}
}

export function apply(ctx) {
	const settings = new SettingsStore();

	let catalog = [];
	let catalogReadAt = 0;
	let catalogLoading;
	let lastError = "";
	let upstream = { reachable: false, modelsCount: 0, error: "" };
	let dbInfo = { found: false, path: "", providers: [], models: [], groups: [] };
	let extraModels = new Map();
	let resolvedApiKey = "";
	/**
	 * Parsed AI-import results waiting for the user's confirmation. They are kept
	 * on the Host so the plaintext keys never travel back to the browser; the
	 * page only ever holds a one-shot token and masked previews.
	 */
	const pendingImports = new Map();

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

	/** Build bridge entries from upstream models + extra providers + local groups. */
	const buildCatalogEntries = (upstreamModels, extra, groups) => {
		const entries = [];
		const seen = new Set();
		for (const model of upstreamModels) {
			if (!model || typeof model.id !== "string" || seen.has(model.id)) continue;
			seen.add(model.id);
			entries.push({
				wire: model.id,
				displayName: model.name || model.id,
				contextWindow: model.contextWindow,
				kind: model.kind ?? "model",
				ownedBy: model.ownedBy ?? "",
				available: model.available !== false
			});
		}
		for (const provider of extra) {
			if (provider.enabled === false) continue;
			const models = extra.get(provider.id) ?? [];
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
				const values = settings.all();
				const db = await readDbConfig(values).catch((error) => ({ found: false, path: "", providers: [], models: [], groups: [], error: error instanceof Error ? error.message : String(error) }));
				dbInfo = db;
				resolvedApiKey = (typeof values.apiKey === "string" && values.apiKey.trim().length > 0)
					? values.apiKey.trim()
					: (typeof db.unifiedApiKey === "string" ? db.unifiedApiKey : "");

				const fetched = await fetchModels({ baseUrl: values.baseUrl, apiKey: resolvedApiKey, timeoutMs: 8_000 });
				let upstreamModels = [];
				if (fetched.ok) {
					upstreamModels = fetched.models;
					upstream = { reachable: true, modelsCount: fetched.models.length, error: "" };
					lastError = "";
				} else {
					upstream = { reachable: false, modelsCount: 0, error: fetched.error ?? "无法连接 FreeLLMAPI" };
					upstreamModels = db.models ?? [];
					lastError = upstream.error;
				}

				// Extra providers: live /models first, static list as fallback.
				const nextExtra = new Map();
				const extras = Array.isArray(values.extraProviders) ? values.extraProviders : [];
				const results = await Promise.all(extras.map(async (provider) => {
					if (provider.enabled === false) return [provider.id, []];
					const live = provider.baseUrl ? await fetchProviderModels(provider, { timeoutMs: 6_000 }) : [];
					const fallback = provider.models.map((id) => ({ id, name: id }));
					return [provider.id, live.length > 0 ? live : fallback];
				}));
				for (const [id, models] of results) nextExtra.set(id, models);
				extraModels = nextExtra;

				catalog = buildCatalogEntries(upstreamModels, extras, settings.get("groups") ?? []);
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
	const bridgeStarted = startChatBridge({
		catalog: () => currentCatalog(),
		groups: () => settings.get("groups") ?? [],
		extraProviders: () => extraProviders(),
		baseUrl,
		apiKey: () => resolvedApiKey,
		judgeModel: () => (typeof settings.get("judgeModel") === "string" ? settings.get("judgeModel") : ""),
		synthPrompt: () => (typeof settings.get("synthPrompt") === "string" ? settings.get("synthPrompt") : ""),
		logger: ctx.logger
	})
		.then((bridge) => { chatBridge = bridge; chatBaseUrl = bridge.baseUrl; return bridge; })
		.catch((error) => {
			ctx.logger?.warn?.(`${PLUGIN_NAME}: 桥接启动失败：${error instanceof Error ? error.message : String(error)}`);
			return undefined;
		});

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

	ctx.effect(() => () => { void chatBridge?.close?.(); });

	void Promise.all([settings.load(), bridgeStarted])
		.then(() => loadCatalog())
		.then(() => announceModels())
		.catch(() => {});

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
			judgeModel: all.judgeModel,
			synthPrompt: all.synthPrompt,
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
		const all = settings.all();
		const localConnectors = await listLocalConnectors();
		const entries = currentCatalog();
		const hidden = new Set(Array.isArray(all.hiddenModelIds) ? all.hiddenModelIds : []);
		const visible = entries.filter((entry) => !hidden.has(entry.wire));
		const dbProviders = (dbInfo.providers ?? []).map((provider) => ({
			...provider,
			displayName: KNOWN_VENDORS[provider.platform]?.name ?? provider.platform
		}));
		return {
			ok: true,
			plugin: PLUGIN_NAME,
			provider: PROVIDER_ID,
			displayName: PROVIDER_DISPLAY_NAME,
			enabled: enabled(),
			bridgeReady: chatBaseUrl !== undefined,
			upstream: {
				baseUrl: baseUrl(),
				v1: v1Url(baseUrl()),
				reachable: upstream.reachable,
				modelsCount: upstream.modelsCount,
				error: upstream.error || undefined
			},
			db: {
				found: dbInfo.found === true,
				path: dbInfo.path || resolveDbPath(all) || "",
				searched: dbCandidates(all),
				unifiedKeyFound: typeof dbInfo.unifiedApiKey === "string" && dbInfo.unifiedApiKey.length > 0,
				error: dbInfo.error || undefined,
				groups: dbInfo.groups ?? []
			},
			providers: {
				freellmapi: dbProviders,
				extra: maskedSettings().extraProviders,
				// Where adoptable credentials can come from. OpenCode is one source
				// here, not a separate feature: `detect-providers` reads them all.
				sources: [
					{ id: "env", label: "环境变量" },
					{ id: "opencode", label: "OpenCode 凭据", path: opencodeAuthPath() },
					{ id: "local", label: "本机服务（Ollama / LM Studio）" },
					{ id: "saved", label: "已导入" }
				],
				localConnectors
			},
			catalog: entries,
			catalogVisible: visible,
			hiddenModelIds: all.hiddenModelIds ?? [],
			groups: all.groups ?? [],
			settings: maskedSettings(),
			counts: {
				upstream: entries.filter((e) => e.kind !== "group" && e.kind !== "extra").length,
				extra: entries.filter((e) => e.kind === "extra").length,
				groups: entries.filter((e) => e.kind === "group").length,
				visible: visible.length,
				hidden: entries.length - visible.length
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
								await loadCatalog({ force: true });
								announceModels();
								json(res, 200, {
									ok: true, action,
									message: `已刷新：${currentCatalog().length} 个模型${upstream.reachable ? "" : "（FreeLLMAPI 未连接，使用数据库中的模型）"}`,
									upstream, elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "update-settings": {
								const before = settings.all();
								const patch = { ...body };
								if (typeof patch.apiKey === "string" && patch.apiKey.includes("…")) delete patch.apiKey;
								if (Array.isArray(patch.extraProviders)) {
									// Keep existing keys when the UI sends masked entries back unchanged.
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
								if (toggled || sourceChanged) await loadCatalog({ force: true });
								if (toggled || hiddenChanged || sourceChanged) announceModels();
								json(res, 200, { ok: true, action, message: "设置已保存", settings: maskedSettings(), elapsedMs: Date.now() - startedAt });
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
								const text = typeof body.text === "string" ? body.text : "";
								if (text.trim().length === 0) { json(res, 400, { ok: false, action, error: "请先粘贴要导入的配置文本" }); return; }
								const ruleEntries = parseConfigText(text);
								let aiEntries = [];
								let aiError;
								const model = typeof body.model === "string" && body.model.trim().length > 0 ? body.model.trim() : "auto";
								try {
									const payload = await completeOnce({
										baseUrl: baseUrl(), apiKey: resolvedApiKey,
										body: {
											model,
											messages: [
												{ role: "system", content: buildAiImportPrompt() },
												{ role: "user", content: text }
											],
											temperature: 0
										},
										signal: AbortSignal.timeout(120_000)
									});
									const message = payload?.choices?.[0]?.message?.content;
									const textAnswer = typeof message === "string" ? message : Array.isArray(message) ? message.map((part) => part?.text ?? "").join("") : "";
									aiEntries = parseAiEntries(textAnswer);
								} catch (error) {
									aiError = error instanceof Error ? error.message : String(error);
								}
								const merged = [...ruleEntries];
								const seen = new Set(ruleEntries.map((entry) => entry.apiKey));
								for (const entry of aiEntries) {
									if (seen.has(entry.apiKey)) continue;
									seen.add(entry.apiKey);
									merged.push(entry);
								}
								// The parsed keys stay on the Host: the browser only gets
								// masked previews plus a one-shot token, so a plaintext key
								// never travels back over the wire (nor into a renderer log).
								const providers = entriesToProviders(merged);
								const token = randomUUID();
								pendingImports.set(token, { providers, createdAt: Date.now() });
								// Keep the preview cache small: drop entries older than 10 minutes.
								for (const [key, value] of pendingImports) {
									if (Date.now() - value.createdAt > 600_000) pendingImports.delete(key);
								}
								json(res, 200, {
									ok: true, action, token,
									message: merged.length === 0
										? `没有解析出可用的厂商与密钥${aiError ? `（AI：${aiError}）` : ""}`
										: `解析出 ${merged.length} 条配置${aiEntries.length > 0 ? "（规则 + AI）" : ""}`,
									providers: providers.map((provider) => ({
										id: provider.id, name: provider.name, baseUrl: provider.baseUrl,
										models: provider.models, enabled: provider.enabled,
										keyHint: maskKey(provider.apiKey)
									})),
									ruleCount: ruleEntries.length, aiCount: aiEntries.length, aiError,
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
									ok: true, action, message: `已保存 ${next.extraProviders.length} 个其他厂商`,
									settings: maskedSettings(), elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "detect-providers": {
								// One click: look at env vars, local clients' credential stores
								// (OpenCode among them) and loopback services, and report what
								// can be adopted. Keys stay on the Host; the page sees masks.
								const detected = await detectProviders({ saved: settings.get("extraProviders") ?? [] });
								json(res, 200, {
									ok: true, action,
									message: detected.entries.length > 0
										? `检测到 ${detected.entries.length} 个厂商`
										: "没有检测到可导入的厂商：请设置厂商环境变量、登录本地客户端，或直接添加",
									providers: detected.entries.map(maskDetected),
									sources: detected.sources,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "import-detected": {
								const wanted = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string" && id.length > 0) : null;
								const detected = await detectProviders({ saved: settings.get("extraProviders") ?? [] });
								const chosen = detected.entries.filter((entry) => wanted === null ? !entry.alreadySaved : wanted.includes(entry.id));
								if (chosen.length === 0) {
									json(res, 200, { ok: true, action, message: "没有新的可导入厂商", settings: maskedSettings(), elapsedMs: Date.now() - startedAt });
									return;
								}
								const current = settings.get("extraProviders") ?? [];
								const byId = new Map(current.map((provider) => [provider.id, provider]));
								for (const entry of chosen) {
									byId.set(entry.id, {
										id: entry.id,
										name: entry.name,
										baseUrl: entry.baseUrl,
										apiKey: entry.apiKey,
										models: entry.models,
										enabled: true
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
							case "write-opencode": {
								const all = settings.all();
								if (resolvedApiKey.length === 0) { json(res, 400, { ok: false, action, error: "缺少 FreeLLMAPI 统一 API key：请确认 FreeLLMAPI 配置已读取或填写 API key" }); return; }
								const visible = currentCatalog().filter((entry) => entry.kind !== "group" && !(all.hiddenModelIds ?? []).includes(entry.wire));
								const models = visible.map((entry) => ({ id: entry.wire, name: entry.displayName, contextWindow: entry.contextWindow }));
								const requestedDefault = typeof body.defaultModel === "string" && body.defaultModel.trim().length > 0 ? body.defaultModel.trim() : "";
								const defaultModel = requestedDefault || (models[0]?.id ?? "auto");
								const result = await writeOpencodeConfig({ baseUrl: v1Url(baseUrl()), apiKey: resolvedApiKey, models, defaultModel });
								json(res, 200, { ok: true, action, message: `已写入 OpenCode 配置（默认模型 freellmapi/${defaultModel}）`, ...result, elapsedMs: Date.now() - startedAt });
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
									json(res, 400, { ok: false, action, error: "FreeLLMAPI 提供器未开启，请先到设置里打开开关。" });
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
										if (chunk.type === "text-delta" && typeof chunk.delta === "string") reply += chunk.delta;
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
								const opened = openExternal(target);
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

	ctx.logger?.info?.(`${PLUGIN_NAME}: 已挂载 FreeLLMAPI 模型提供器`);
}

export { PROVIDER_UNAVAILABLE, summarizeError };
