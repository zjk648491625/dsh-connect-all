/**
 * The DSH adapter for the FreeLLMAPI route.
 *
 * `chat.js` runs the loopback OpenAI-compatible bridge (passthrough + local
 * model groups); this module describes that route to pi-ai: an
 * `openai-completions` provider pointed at the bridge, with the model list
 * rebuilt per call so a catalogue change needs no restart.
 *
 * @module dsh-connect-all/adapter
 */

import { createProvider } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { LlmAdapter, resolveRetryPolicy } from "@deepseek-ai/dsh-llm";
import { PiAiAdapter } from "@deepseek-ai/dsh-llm-pi-ai";

import { BRIDGE_MODEL } from "./chat.js";
import { PACKAGE_NAME, PROVIDER_DISPLAY_NAME, PROVIDER_ID, STREAM_IDLE_TIMEOUT_MS } from "./constants.js";
import { hasThinkingLevels, normalizeThinkingConfig, thinkingDefault, thinkingLevelMap } from "./thinking.js";

/** The upstream gateway bills per provider, not per token here; do not price it. */
const NO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** The OpenAI SDK refuses a request without a credential; the bridge ignores it. */
const BRIDGE_API_KEY = "freellmapi-bridge";

/** The bridge reads FreeLLMAPI's unified key itself, so pi-ai must not invent credentials. */
const INERT_AUTH = {
	credentials: {
		async read() {},
		async list() { return []; },
		async modify() { throw new Error("dsh-connect-all: this route has no pi-ai credential lifecycle"); },
		async delete() {}
	},
	authContext: {
		async env() {},
		async fileExists() { return false; }
	}
};

/** Describe one bridge model to pi-ai. */
export function toPiModel(baseUrl, entry) {
	const thinking = normalizeThinkingConfig(entry.thinking);
	const reasoning = hasThinkingLevels(thinking);
	const levelMap = reasoning ? thinkingLevelMap(thinking) : undefined;
	return {
		id: entry.wire,
		name: entry.displayName,
		api: "openai-completions",
		provider: PROVIDER_ID,
		baseUrl,
		reasoning,
		...(levelMap === undefined ? {} : { thinkingLevelMap: levelMap }),
		input: ["text"],
		cost: { ...NO_COST },
		contextWindow: entry.contextWindow ?? BRIDGE_MODEL.contextWindow,
		maxTokens: entry.maxTokens ?? BRIDGE_MODEL.maxTokens,
		compat: {
			supportsReasoningEffort: reasoning,
			supportsUsageInStreaming: false
		}
	};
}

/** Give one resolved model the configured default effort, when it supports it. */
function applyDefaultEffort(info, effort) {
	if (effort === undefined || info?.reasoning === undefined) return info;
	const efforts = info.reasoning.efforts ?? [];
	if (!efforts.some((entry) => entry.id === effort)) return info;
	return { ...info, reasoning: { ...info.reasoning, defaultEffort: effort } };
}

class PassthroughAdapter extends LlmAdapter {
	#inner;
	#defaultEffort;
	constructor(inner, defaultEffort) { super(); this.#inner = inner; this.#defaultEffort = defaultEffort; }
	providerInfo(provider) { return this.#inner.providerInfo(provider); }
	providerRetryPolicy(provider) { return this.#inner.providerRetryPolicy(provider); }
	listModels(provider) { return this.#inner.listModels(provider); }
	async resolveModel(provider, model, signal) {
		const info = await this.#inner.resolveModel(provider, model, signal);
		return applyDefaultEffort(info, this.#defaultEffort(model));
	}
	async prepareCall(provider, model, signal) {
		const call = await this.#inner.prepareCall(provider, model, signal);
		const withDefault = (options) => this.#withDefault(options, model);
		return {
			model: applyDefaultEffort(call.model, this.#defaultEffort(model)),
			stream: (options) => call.stream(withDefault(options))
		};
	}
	stream(options) { return this.#inner.stream(this.#withDefault(options, options?.model)); }
	#withDefault(options, model) {
		if (options?.reasoningEffort !== undefined) return options;
		const effort = this.#defaultEffort(model);
		return effort === undefined ? options : { ...options, reasoningEffort: effort };
	}
}

/**
 * @param {object} options
 * @param {() => string | undefined} options.baseUrl
 * @param {() => boolean} options.enabled
 * @param {() => Array<object>} [options.catalog]
 * @param {() => Array<string>} [options.hidden]
 * @returns {{ adapter: LlmAdapter, piProvider: object, invalidate: () => void }}
 */
export function createFreellmapiAdapter({ baseUrl, enabled, catalog, hidden }) {
	const buildModels = () => {
		const current = baseUrl();
		if (current === undefined || !enabled()) return [];
		const entries = typeof catalog === "function" ? catalog() : [];
		const skip = new Set(typeof hidden === "function" ? (hidden() ?? []) : []);
		return entries
			.filter((entry) => entry && typeof entry.wire === "string" && entry.wire.length > 0 && !skip.has(entry.wire))
			.map((entry) => toPiModel(current, entry));
	};

	/** The configured default effort for one wire (undefined = provider default). */
	const defaultEffortFor = (wire) => {
		try {
			const entries = typeof catalog === "function" ? catalog() : [];
			const entry = Array.isArray(entries) ? entries.find((item) => item?.wire === wire) : undefined;
			return thinkingDefault(normalizeThinkingConfig(entry?.thinking));
		} catch {
			return undefined;
		}
	};

	const provider = {
		...createProvider({
			id: PROVIDER_ID,
			name: PROVIDER_DISPLAY_NAME,
			baseUrl: baseUrl() ?? "http://127.0.0.1/v1",
			auth: {
				apiKey: {
					name: "FreeLLMAPI bridge",
					resolve: async () => ({ auth: { apiKey: BRIDGE_API_KEY }, source: PACKAGE_NAME })
				}
			},
			models: buildModels(),
			api: openAICompletionsApi()
		}),
		getModels: () => buildModels()
	};

	const buildProfiles = () => {
		const configuredMaxTokens = new Map(
			buildModels().map((model) => [model.id, model.maxTokens ?? BRIDGE_MODEL.maxTokens])
		);
		const route = {
			provider: PROVIDER_ID,
			displayName: PROVIDER_DISPLAY_NAME,
			streamIdleTimeoutMs: STREAM_IDLE_TIMEOUT_MS,
			retryPolicy: resolveRetryPolicy(undefined, `${PACKAGE_NAME} retryPolicy`),
			configuredMaxTokens,
			modelErrors: new Map(),
			piProvider: provider
		};
		return new Map([[PROVIDER_ID, route]]);
	};

	let profiles = buildProfiles();
	const inner = new PiAiAdapter({
		profiles: () => profiles,
		resolveApiKey: async () => BRIDGE_API_KEY,
		auth: INERT_AUTH
	});

	return {
		adapter: new PassthroughAdapter(inner, defaultEffortFor),
		piProvider: provider,
		invalidate: () => { profiles = buildProfiles(); }
	};
}
