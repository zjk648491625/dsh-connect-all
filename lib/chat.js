/**
 * A loopback OpenAI-compatible bridge in front of FreeLLMAPI + local providers.
 *
 * Upstream routes:
 *  - ordinary model ids go to the FreeLLMAPI gateway (`<baseUrl>/v1`);
 *  - `vendor/model` ids go to one of the plugin's own OpenAI-compatible
 *    providers (extra vendors added via AI import / local clients);
 *  - a local **model group** (addressed by its name as the model id) resolves
 *    to its member models:
 *      `random`     — shuffle the members and serve from the first one that
 *                     works; the rest are the failover order;
 *      `synthesize` — ask every member, then let a judge model merge the
 *                     answers into one final answer;
 *      `best_of`    — ask every member, then let a judge model pick the best.
 *
 * `synthesize` / `best_of` run several non-streaming calls and are answered as
 * an ordinary (buffered) chat completion or SSE stream; they do not forward
 * tool calls (members are asked to answer in plain text).
 *
 * @module dsh-connect-all/chat
 */

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

import { PROVIDER_ID, STREAM_IDLE_TIMEOUT_MS } from "./constants.js";
import { shouldFallBack } from "./combo.js";
import { completionText, createChatCompletion, summarizeError, v1Url } from "./freellmapi.js";
import { hasThinkingLevels, normalizeThinkingConfig, reasoningEffortFor, thinkingDefault } from "./thinking.js";

const BRIDGE_PREFIX = "/v1";

/** Default context window when an entry carries none. */
export const BRIDGE_MODEL = { contextWindow: 128_000, maxTokens: 8192 };

/** Fisher–Yates shuffle over a copy. */
function shuffle(list) {
	const out = [...list];
	for (let i = out.length - 1; i > 0; i -= 1) {
		const j = Math.floor(Math.random() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/** Abort signal that fires on timeout or when the parent aborts. */
function withTimeout(signal, timeoutMs) {
	const timeout = AbortSignal.timeout(timeoutMs);
	if (signal === undefined) return timeout;
	return AbortSignal.any([signal, timeout]);
}

/** Render one OpenAI chat message's content into plain text. */
function contentText(content) {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part) => (typeof part === "string" ? part : typeof part?.text === "string" ? part.text : ""))
		.filter(Boolean)
		.join("\n");
}

/** Strip tool-related fields from a request body (group members answer in plain text). */
function withoutTools(body) {
	const copy = { ...body };
	delete copy.tools;
	delete copy.tool_choice;
	delete copy.parallel_tool_calls;
	delete copy.functions;
	delete copy.function_call;
	return copy;
}

/**
 * Clamp reasoning_effort for one upstream member. A member with an explicit
 * thinking config only accepts its levels; one with an explicit empty config
 * gets the parameter removed. An unconfigured member keeps the request as-is
 * (the upstream decides whether the level is acceptable).
 */
function withMemberThinking(body, entry) {
	const requested = body?.reasoning_effort;
	if (typeof requested !== "string" || requested.length === 0) return body;
	const config = normalizeThinkingConfig(entry?.thinking);
	if (config === null) return body;
	if (!hasThinkingLevels(config)) {
		const copy = { ...body };
		delete copy.reasoning_effort;
		return copy;
	}
	const level = reasoningEffortFor(config, requested);
	if (level === undefined) {
		const copy = { ...body };
		delete copy.reasoning_effort;
		return copy;
	}
	return level === requested ? body : { ...body, reasoning_effort: level };
}

const DEFAULT_SYNTH_PROMPT =
	"你是一个严谨的答案整合器。下面给出了同一个问题由多个模型分别给出的回答。" +
	"请把它们合并成一个准确、完整、结构清晰的最终回答：保留各自正确且有价值的信息，" +
	"删去重复与错误之处；若彼此矛盾，选择证据更充分的一方并简要说明分歧。" +
	"直接输出最终回答，不要提及「模型 A/B」或整合过程。";

const DEFAULT_JUDGE_PROMPT =
	"你是一个严谨的评审。下面给出了同一个问题由多个模型分别给出的回答。" +
	"请选出质量最高的一份（准确性、完整性、清晰度优先）。" +
	"只输出一个整数，表示最佳回答的编号（1 到 N 之间），不要输出其他任何内容。";

/**
 * Start the loopback bridge.
 *
 * @param {object} options
 * @param {() => Array<object>} options.catalog  bridge entries {wire, displayName, contextWindow, kind}
 * @param {() => Array<object>} options.groups   local group definitions
 * @param {() => Array<object>} [options.extraProviders]  OpenAI-compatible providers {id, name, baseUrl, apiKey, enabled}
 * @param {() => string} [options.judgeModel]
 * @param {() => string} [options.synthPrompt]
 * @param {object} [options.logger]
 * @returns {Promise<{baseUrl: string, close: () => Promise<void>}>}
 */
export async function startChatBridge({
	catalog,
	groups,
	extraProviders = () => [],
	/** Models per provider id, so a bare model id can find its provider. */
	extraModels = () => [],
	judgeModel = () => "",
	synthPrompt = () => "",
	/** The engine's base URL + key, when it is running. */
	engineHost = () => ({ baseUrl: "", apiKey: "" }),
	/** Resolve a ree/<tier> request to a concrete source/model alias. */
	resolveFreeMember = async () => undefined,
	/** Configured combos: [{ id, name, models: [...] }]. */
	comboList = () => [],
	/** Called after each upstream attempt for the activity/reliability metrics. */
	onUsage = () => {},
	logger
}) {
	const entries = () => {
		try {
			const next = catalog();
			return Array.isArray(next) ? next : [];
		} catch {
			return [];
		}
	};
	/** Engine-served models, so they route to the engine instead of FreeLLMAPI. */
	const engineList = () => entries().filter((entry) => entry.kind === "engine");
	const groupList = () => {
		try {
			const next = groups();
			return Array.isArray(next) ? next.filter((g) => g && g.enabled !== false) : [];
		} catch {
			return [];
		}
	};
	const extraList = () => {
		try {
			const next = extraProviders();
			return Array.isArray(next) ? next.filter((p) => p && p.enabled !== false && typeof p.id === "string") : [];
		} catch {
			return [];
		}
	};
	const groupOf = (name) => groupList().find((g) => g.name === name);
	/** Upstream (non-group) ids win over a local group name — same precedence as FreeLLMAPI. */
	const isUpstreamModel = (name) => entries().some((entry) => entry.wire === name && entry.kind !== "group");
	const upstreamModelIds = () => new Set(entries().filter((entry) => entry.kind !== "group").map((entry) => entry.wire));

	/**
	 * Decide where one model id is served:
	 *  1. an engine model (subscription / OAuth sources) → the engine;
	 *  2. an extra provider (`vendor/model`) → that provider.
	 *
	 * There is no implicit fallback gateway: every model id is either engine-owned
	 * or belongs to a provider the user connected. FreeLLMAPI, when used at all, is
	 * just one of those providers.
	 */
	const upstreamFor = (modelId) => {
		const engineModel = engineList().find((entry) => entry.wire === modelId);
		if (engineModel !== undefined) {
			const host = engineHost();
			return { baseUrl: host.baseUrl, apiKey: host.apiKey, model: modelId };
		}
		const slash = typeof modelId === "string" ? modelId.indexOf("/") : -1;
		if (slash > 0) {
			const providerId = modelId.slice(0, slash);
			const provider = extraList().find((p) => p.id === providerId);
			if (provider !== undefined) {
				return { baseUrl: provider.baseUrl, apiKey: typeof provider.apiKey === "string" ? provider.apiKey : "", model: modelId.slice(slash + 1), providerId: provider.id };
			}
		}
		// A bare id that is not engine-owned: try a provider that serves that model
		// directly, otherwise report it instead of silently proxying elsewhere.
		for (const provider of extraList()) {
			const models = extraModels(provider.id) ?? [];
			if (models.some((model) => model.id === modelId)) {
				return { baseUrl: provider.baseUrl, apiKey: typeof provider.apiKey === "string" ? provider.apiKey : "", model: modelId, providerId: provider.id };
			}
		}
		return undefined;
	};
	const sendUpstream = async (modelId, body, signal, requested) => {
		const up = upstreamFor(modelId);
		if (up === undefined) {
			try { onUsage({ wire: modelId, requested: requested ?? modelId, ok: false, ms: 0 }); } catch { /* metrics are best effort */ }
			throw new Error(`没有可用的上游提供该模型：${modelId}（请先在「厂商」里接入它）`);
		}
		const started = Date.now();
		let ok = false;
		try {
			const entry = entries().find((item) => item?.wire === modelId);
			const forwarded = withMemberThinking(body, entry);
			// OpenRouter 官方建议带上应用归属头；普通 API key 厂商只带真实 UA，不伪装官方客户端。
			const headers = up.providerId === "openrouter"
				? { "HTTP-Referer": "https://github.com/zjk648491625/dsh-connect-all", "X-Title": "DSH Connect All" }
				: undefined;
			const response = await createChatCompletion({ baseUrl: up.baseUrl, apiKey: up.apiKey, body: { ...forwarded, model: up.model }, signal, headers });
			ok = response.ok;
			return response;
		} finally {
			try { onUsage({ wire: modelId, requested: requested ?? modelId, ok, ms: Date.now() - started }); } catch { /* metrics are best effort */ }
		}
	};
	const completeUpstream = async (modelId, body, signal, requested) => {
		const response = await sendUpstream(modelId, { ...body, stream: false }, signal, requested);
		const text = await response.text();
		let parsed;
		try { parsed = JSON.parse(text); } catch { parsed = undefined; }
		if (!response.ok) throw new Error(`上游 HTTP ${response.status}: ${summarizeError(parsed, text)}`);
		if (!parsed || typeof parsed !== "object") throw new Error("上游返回了无法解析的响应");
		return completionText(parsed);
	};

	const writeChunk = (res, payload) => { res.write(`data: ${JSON.stringify(payload)}\n\n`); };

	/** Send a fully buffered answer as OpenAI SSE chunks. */
	const sendBufferedStream = (res, { id, created, model, text }) => {
		res.statusCode = 200;
		res.setHeader("content-type", "text/event-stream; charset=utf-8");
		res.setHeader("cache-control", "no-cache");
		res.write(`data: ${JSON.stringify({
			id, object: "chat.completion.chunk", created, model,
			choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: null }]
		})}\n\n`);
		res.write(`data: ${JSON.stringify({
			id, object: "chat.completion.chunk", created, model,
			choices: [{ index: 0, delta: {}, finish_reason: "stop" }]
		})}\n\n`);
		res.write("data: [DONE]\n\n");
		res.end();
	};

	/** Build a plain chat completion response object. */
	const completionPayload = ({ id, created, model, text }) => ({
		id, object: "chat.completion", created, model,
		choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }]
	});

	/** Ask the judge model; returns its text or throws. */
	const askJudge = (judge, messages, signal, requested) => {
		const entry = entries().find((item) => item?.wire === judge);
		const effort = thinkingDefault(normalizeThinkingConfig(entry?.thinking));
		return completeUpstream(judge, {
			messages, temperature: 0,
			...(effort === undefined ? {} : { reasoning_effort: effort })
		}, signal, requested);
	};

	/** Run one member (non-stream) and return its text. */
	const askMember = async (model, body, signal, requested) => {
		const text = await completeUpstream(model, withoutTools(body), signal, requested);
		if (text.trim().length === 0) throw new Error("空回答");
		return text;
	};

	/** random: shuffle, then first successful member (streaming passthrough). */
	const handleRandom = async (req, res, group, body) => {
		const members = group.models.filter((m) => m !== group.name && !groupOf(m));
		if (members.length === 0) throw new Error(`模型组「${group.name}」没有可用成员`);
		const order = shuffle(members);
		const wantStream = body.stream === true;
		let lastError;
		for (const member of order) {
			try {
				const response = await sendUpstream(member, body, req.dshAbort, group.name);
				if (!response.ok) {
					const text = await response.text();
					let parsed;
					try { parsed = JSON.parse(text); } catch { parsed = undefined; }
					lastError = new Error(`上游 HTTP ${response.status}: ${summarizeError(parsed, text)}`);
					continue;
				}
				if (!wantStream) {
					const text = await response.text();
					res.statusCode = 200;
					res.setHeader("content-type", "application/json; charset=utf-8");
					res.end(text);
					return;
				}
				res.statusCode = 200;
				res.setHeader("content-type", "text/event-stream; charset=utf-8");
				res.setHeader("cache-control", "no-cache");
				if (response.body) {
					for await (const chunk of response.body) res.write(Buffer.from(chunk));
				}
				res.end();
				return;
			} catch (error) {
				if (req.dshAbort?.aborted) throw error;
				lastError = error instanceof Error ? error : new Error(String(error));
			}
		}
		throw lastError ?? new Error("模型组内所有成员都失败了");
	};

	/** Run every member in parallel and collect answers. */
	const collectAnswers = async (group, body, signal) => {
		const members = group.models.filter((m) => m !== group.name && !groupOf(m));
		const available = upstreamModelIds();
		const usable = available.size > 0 ? members.filter((m) => available.has(m)) : members;
		const pool = usable.length > 0 ? usable : members;
		if (pool.length === 0) throw new Error(`模型组「${group.name}」没有可用成员`);
		const settled = await Promise.allSettled(pool.map((member) => askMember(member, body, signal, group.name)));
		const answers = [];
		const errors = [];
		settled.forEach((result, index) => {
			if (result.status === "fulfilled") answers.push({ model: pool[index], text: result.value });
			else errors.push(`${pool[index]}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
		});
		return { answers, errors };
	};

	/**
	 * Try a combo's models in order; return the first response that is not a
	 * rate-limit / quota / overload failure. This is the same failover contract
	 * FreeLLMAPI and dsh-model use, applied per member.
	 */
	const handleCombo = async (req, res, combo, body) => {
		const members = (combo.models ?? []).filter((m) => typeof m === "string" && m.length > 0);
		if (members.length === 0) throw new Error(`组合「${combo.name ?? combo.id}」没有成员`);
		const tried = [];
		let last = { status: 0, text: "" };
		for (const member of members) {
			if (req.dshAbort?.aborted) return;
			try {
				const response = await sendUpstream(member, body, req.dshAbort, body.model);
				if (response.ok) {
					if (body.stream === true) {
						res.statusCode = 200;
						res.setHeader("content-type", "text/event-stream; charset=utf-8");
						res.setHeader("cache-control", "no-cache");
						if (response.body) {
							for await (const chunk of response.body) res.write(Buffer.from(chunk));
						}
						res.end();
						return;
					}
					const text = await response.text();
					res.statusCode = 200;
					res.setHeader("content-type", "application/json; charset=utf-8");
					res.end(text);
					return;
				}
				const text = await response.text();
				last = { status: response.status, text };
				tried.push(`${member}: ${response.status}`);
				// A hard client error that is not a capacity problem is final.
				if (!shouldFallBack(response.status, text)) break;
			} catch (error) {
				if (req.dshAbort?.aborted) throw error;
				last = { status: 502, text: JSON.stringify({ error: { message: error instanceof Error ? error.message : String(error) } }) };
				tried.push(`${member}: error`);
			}
		}
		logger?.warn?.(`dsh-connect-all: 组合 ${combo.id} 全部失败（${tried.join("，")}）`);
		res.statusCode = last.status >= 400 ? last.status : 502;
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.end(last.text.length > 0 ? last.text : JSON.stringify({ error: { message: "组合内所有模型都失败了" } }));
	};

	/** synthesize / best_of: ask members, then judge (or first answer as fallback). */	const handleJudge = async (req, res, group, body) => {
		const created = Math.floor(Date.now() / 1000);
		const judge = (typeof judgeModel() === "string" && judgeModel().trim().length > 0) ? judgeModel().trim() : "auto";
		const { answers, errors } = await collectAnswers(group, body, req.dshAbort);
		if (answers.length === 0) {
			throw new Error(`模型组「${group.name}」所有成员都失败了：${errors.join("；").slice(0, 300)}`);
		}
		const baseMessages = Array.isArray(body.messages) ? body.messages : [];
		let finalText;
		if (group.strategy === "best_of") {
			if (answers.length === 1) {
				finalText = answers[0].text;
			} else {
				const listing = answers.map((a, i) => `【回答 ${i + 1}（来自 ${a.model}）】\n${a.text}`).join("\n\n");
				const custom = typeof synthPrompt() === "string" ? synthPrompt().trim() : "";
				const judgeMessages = [
					...baseMessages,
					{ role: "user", content: `${custom.length > 0 ? custom : DEFAULT_JUDGE_PROMPT}\n\n${listing}` }
				];
				let chosen = 0;
				try {
					const verdict = await askJudge(judge, judgeMessages, withTimeout(req.dshAbort, STREAM_IDLE_TIMEOUT_MS), group.name);
					const match = verdict.match(/\d+/);
					if (match) {
						const index = Number(match[0]) - 1;
						if (Number.isInteger(index) && index >= 0 && index < answers.length) chosen = index;
					}
				} catch (error) {
					logger?.warn?.(`dsh-connect-all: 评审模型失败，取第一个成功回答：${error instanceof Error ? error.message : String(error)}`);
				}
				finalText = answers[chosen].text;
			}
		} else {
			// synthesize
			const listing = answers.map((a, i) => `【回答 ${i + 1}（来自 ${a.model}）】\n${a.text}`).join("\n\n");
			const synth = typeof synthPrompt() === "string" && synthPrompt().trim().length > 0 ? synthPrompt().trim() : DEFAULT_SYNTH_PROMPT;
			const synthMessages = [
				{ role: "system", content: synth },
				...baseMessages,
				{ role: "user", content: `以下是多个模型对上面问题的回答，请整合成最终回答：\n\n${listing}` }
			];
			try {
				finalText = await askJudge(judge, synthMessages, withTimeout(req.dshAbort, STREAM_IDLE_TIMEOUT_MS), group.name);
				if (finalText.trim().length === 0) throw new Error("评审模型返回空回答");
			} catch (error) {
				logger?.warn?.(`dsh-connect-all: 整合模型失败，退化为第一个成功回答：${error instanceof Error ? error.message : String(error)}`);
				finalText = answers[0].text;
			}
		}

		const id = `chatcmpl-${randomUUID().replace(/-/g, "")}`;
		if (body.stream === true) {
			sendBufferedStream(res, { id, created, model: group.name, text: finalText });
			return;
		}
		res.statusCode = 200;
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.end(JSON.stringify(completionPayload({ id, created, model: group.name, text: finalText })));
	};

	/** Proxy an ordinary model to its upstream (streaming or buffered). */
	const handlePassthrough = async (req, res, body, requested = body.model) => {
		const response = await sendUpstream(body.model, body, req.dshAbort, requested);
		if (body.stream === true && response.ok) {
			res.statusCode = response.status;
			res.setHeader("content-type", "text/event-stream; charset=utf-8");
			res.setHeader("cache-control", "no-cache");
			if (response.body) {
				for await (const chunk of response.body) res.write(Buffer.from(chunk));
			}
			res.end();
			return;
		}
		const text = await response.text();
		res.statusCode = response.status;
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.end(text);
	};

	const server = createServer(async (req, res) => {
		const controller = new AbortController();
		req.dshAbort = controller.signal;
		// Abort only when the response is closed before it finished (client went
		// away); the request's own 'close' fires as soon as its body is consumed.
		res.on("close", () => { if (!res.writableEnded) controller.abort(new Error("client closed")); });
		try {
			const url = req.url ?? "/";
			if (req.method === "GET" && url.startsWith(`${BRIDGE_PREFIX}/models`)) {
				res.statusCode = 200;
				res.setHeader("content-type", "application/json; charset=utf-8");
				res.end(JSON.stringify({
					object: "list",
					data: entries().map((entry) => ({
						id: entry.wire,
						object: "model",
						owned_by: entry.kind === "group" ? "local-group" : PROVIDER_ID,
						name: entry.displayName,
						context_window: entry.contextWindow
					}))
				}));
				return;
			}
			if (req.method !== "POST" || !url.startsWith(`${BRIDGE_PREFIX}/chat/completions`)) {
				res.statusCode = 404;
				res.setHeader("content-type", "application/json; charset=utf-8");
				res.end(JSON.stringify({ error: { message: "not found" } }));
				return;
			}

			const chunks = [];
			for await (const chunk of req) chunks.push(chunk);
			let body;
			try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
			catch {
				res.statusCode = 400;
				res.setHeader("content-type", "application/json; charset=utf-8");
				res.end(JSON.stringify({ error: { message: "invalid json" } }));
				return;
			}

			const model = typeof body.model === "string" ? body.model.trim() : "";
			// A `combo/<id>` request tries the combo's models in order and returns the
			// first response that is not a rate-limit/quota/overload failure.
			const comboMatch = /^combo\/(.+)$/.exec(model);
			if (comboMatch !== null) {
				const combo = comboList().find((entry) => entry.id === comboMatch[1] || entry.name === comboMatch[1]);
				if (combo === undefined) {
					res.statusCode = 404;
					res.setHeader("content-type", "application/json; charset=utf-8");
					res.end(JSON.stringify({ error: { message: `未知组合：${comboMatch[1]}` } }));
					return;
				}
				await handleCombo(req, res, combo, body);
				return;
			}
			// A `free/<tier>` request resolves to the best available member of that
			// tier right now, then is forwarded like an ordinary model.
			const poolMatch = /^free\/(auto|smart|fast)$/.exec(model);
			if (poolMatch !== null) {
				const member = await resolveFreeMember(poolMatch[1]);
				if (member === undefined) {
					res.statusCode = 503;
					res.setHeader("content-type", "application/json; charset=utf-8");
					res.end(JSON.stringify({ error: { message: "免费池当前没有可用成员（都限流或未接入免费额度）" } }));
					return;
				}
				await handlePassthrough(req, res, { ...body, model: member }, model);
				return;
			}
			const group = groupOf(model);
			if (group !== undefined && !isUpstreamModel(model)) {
				if (group.strategy === "synthesize" || group.strategy === "best_of") await handleJudge(req, res, group, body);
				else await handleRandom(req, res, group, body);
				return;
			}
			await handlePassthrough(req, res, body);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			logger?.warn?.(`dsh-connect-all: bridge failed: ${message}`);
			if (!res.headersSent) {
				res.statusCode = 502;
				res.setHeader("content-type", "application/json; charset=utf-8");
				res.end(JSON.stringify({ error: { message } }));
				return;
			}
			try { writeChunk(res, { error: { message } }); } catch { /* ignore */ }
			res.end();
		}
	});

	await new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const address = server.address();
	const listenPort = typeof address === "object" && address !== null ? address.port : 0;
	return {
		baseUrl: `http://127.0.0.1:${listenPort}${BRIDGE_PREFIX}`,
		async close() {
			await new Promise((resolve) => server.close(() => resolve()));
		}
	};
}

export { v1Url };
