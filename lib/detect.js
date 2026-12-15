/**
 * One-click provider detection.
 *
 * The point is that the user should not have to hand-type a pile of base URLs
 * and keys. This module looks at what is already on the machine and reports
 * which OpenAI-compatible vendors can be adopted right now:
 *
 *  1. environment variables (`DEEPSEEK_API_KEY`, `GROQ_API_KEY`, …);
 *  2. credential stores of local clients — OpenCode is just one of them, not a
 *     special case: its `auth.json` contributes provider entries like any other
 *     source;
 *  3. OpenAI-compatible services already running on this machine (Ollama, LM Studio),
 *     which need no key at all;
 *  4. providers this plugin already saved (shown so the list is complete).
 *
 * Detection only reads local files and probes two loopback ports; it never calls
 * a vendor API, so it stays fast and quiet. Model lists are fetched after import.
 *
 * @module dsh-connect-freellmapi/detect
 */

import { readFile } from "node:fs/promises";

import { KNOWN_VENDORS, maskKey, providerIdFromName } from "./extra.js";
import { parseJsonc } from "./opencode.js";
import { opencodeAuthPath } from "./paths.js";

/**
 * Environment variables per vendor, most canonical first. A vendor is reported
 * once even when several of its variables are set.
 */
export const VENDOR_ENV = {
	deepseek: ["DEEPSEEK_API_KEY"],
	openai: ["OPENAI_API_KEY"],
	openrouter: ["OPENROUTER_API_KEY"],
	groq: ["GROQ_API_KEY"],
	google: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY"],
	siliconflow: ["SILICONFLOW_API_KEY"],
	zhipu: ["ZHIPU_API_KEY", "GLM_API_KEY", "BIGMODEL_API_KEY"],
	moonshot: ["MOONSHOT_API_KEY", "KIMI_API_KEY"],
	dashscope: ["DASHSCOPE_API_KEY", "QWEN_API_KEY", "ALIYUN_API_KEY"],
	volcengine: ["ARK_API_KEY", "VOLCENGINE_API_KEY", "DOUBAO_API_KEY"],
	minimax: ["MINIMAX_API_KEY"],
	xai: ["XAI_API_KEY"],
	mistral: ["MISTRAL_API_KEY"],
	together: ["TOGETHER_API_KEY"],
	fireworks: ["FIREWORKS_API_KEY"],
	nvidia: ["NVIDIA_API_KEY", "NIM_API_KEY"],
	perplexity: ["PERPLEXITY_API_KEY"],
	cerebras: ["CEREBRAS_API_KEY"],
	deepinfra: ["DEEPINFRA_API_KEY"],
	novita: ["NOVITA_API_KEY"],
	sambanova: ["SAMBANOVA_API_KEY"]
};

/** Loopback OpenAI-compatible services that need no credential. */
export const LOCAL_SERVICES = [
	{ id: "ollama", baseUrl: "http://127.0.0.1:11434/v1" },
	{ id: "lmstudio", baseUrl: "http://127.0.0.1:1234/v1" }
];

/** Resolve a vendor id to its display name and base URL (following aliases). */
function vendorInfo(vendor) {
	const entry = KNOWN_VENDORS[vendor];
	if (entry === undefined) return undefined;
	const canonical = entry.aliasOf ?? vendor;
	const target = KNOWN_VENDORS[canonical] ?? entry;
	return { id: canonical, name: target.name ?? canonical, baseUrl: target.baseUrl ?? "" };
}

/** Collect a detection result, keeping the first (highest-priority) source. */
function collector() {
	const found = new Map();
	return {
		add({ vendor, apiKey, source, sourceLabel, baseUrl, models }) {
			const info = vendorInfo(vendor);
			if (info === undefined || info.baseUrl.length === 0) return;
			const id = providerIdFromName(info.id);
			if (found.has(id)) return;
			found.set(id, {
				id,
				name: info.name,
				baseUrl: baseUrl ?? info.baseUrl,
				apiKey: typeof apiKey === "string" ? apiKey : "",
				models: Array.isArray(models) ? models : [],
				source,
				sourceLabel
			});
		},
		/** Add an entry under an explicit id, keeping an existing one. */
		put(id, entry) {
			if (found.has(id)) return;
			found.set(id, entry);
		},
		has: (vendor) => found.has(providerIdFromName(vendor)),
		values: () => [...found.values()]
	};
}

/** Read every credential entry in a client's `auth.json` (key material included). */
async function readClientAuth(path) {
	let text;
	try {
		text = await readFile(path, "utf8");
	} catch {
		return { path, found: false, entries: [] };
	}
	const parsed = parseJsonc(text);
	if (!parsed || typeof parsed !== "object") return { path, found: false, entries: [] };
	const entries = [];
	for (const [id, value] of Object.entries(parsed)) {
		if (!value || typeof value !== "object") continue;
		const key = typeof value.key === "string" ? value.key : "";
		const access = typeof value.access === "string" ? value.access : "";
		entries.push({ id, type: typeof value.type === "string" ? value.type : "unknown", key, access });
	}
	return { path, found: true, entries };
}

/** Probe one loopback service; true when it answers an OpenAI-shaped /models. */
async function probeLocal(baseUrl, timeoutMs) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetch(`${baseUrl}/models`, { signal: controller.signal });
		if (!response.ok) return undefined;
		const body = await response.json().catch(() => undefined);
		const data = Array.isArray(body?.data) ? body.data : [];
		const models = data
			.map((row) => (typeof row?.id === "string" ? row.id : ""))
			.filter((id) => id.length > 0)
			.slice(0, 200);
		return { models };
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Detect every provider this machine can already supply.
 *
 * @param {object} [options]
 * @param {Array<object>} [options.saved] providers already stored in the plugin
 * @param {number} [options.timeoutMs] per-service probe timeout
 * @param {Array<{id: string, baseUrl: string}>} [options.localServices] loopback
 *   services to probe (overridable so tests can point at an ephemeral port)
 * @returns {Promise<{entries: Array<object>, sources: Array<object>}>}
 */
export async function detectProviders({ saved = [], timeoutMs = 1_200, localServices = LOCAL_SERVICES } = {}) {
	const found = collector();

	// 1) Environment variables.
	const envHits = [];
	for (const [vendor, names] of Object.entries(VENDOR_ENV)) {
		for (const name of names) {
			const value = process.env[name];
			if (typeof value !== "string") continue;
			const trimmed = value.trim();
			if (trimmed.length < 8) continue;
			found.add({ vendor, apiKey: trimmed, source: "env", sourceLabel: `环境变量 ${name}` });
			envHits.push({ vendor, name });
			break;
		}
	}

	// 2) Local clients' credential stores. OpenCode is one source among these —
	//    it is not treated as a feature of its own.
	const authPath = opencodeAuthPath();
	const opencode = await readClientAuth(authPath);
	let opencodeCount = 0;
	for (const entry of opencode.entries) {
		// Only API-key entries map onto an OpenAI-compatible vendor; OAuth sessions
		// (github-copilot, …) are not ours to reuse.
		if (entry.type !== "api" || entry.key.length < 8) continue;
		if (KNOWN_VENDORS[entry.id] === undefined) continue;
		if (found.has(entry.id)) continue;
		found.add({ vendor: entry.id, apiKey: entry.key, source: "opencode", sourceLabel: "OpenCode 凭据" });
		opencodeCount += 1;
	}

	// 3) Services already running on this machine (no key needed).
	const localResults = await Promise.all(localServices.map(async (service) => {
		const result = await probeLocal(service.baseUrl, timeoutMs);
		return { service, result };
	}));
	let localCount = 0;
	for (const { service, result } of localResults) {
		if (result === undefined) continue;
		found.add({
			vendor: service.id, apiKey: "", source: "local",
			sourceLabel: "本机服务", baseUrl: service.baseUrl, models: result.models
		});
		localCount += 1;
	}

	// 4) Providers this plugin already saved.
	let savedCount = 0;
	for (const provider of saved) {
		const id = providerIdFromName(provider?.id ?? "");
		if (id.length === 0 || found.has(id)) continue;
		found.put(id, {
			id,
			name: provider.name ?? id,
			baseUrl: provider.baseUrl ?? "",
			apiKey: typeof provider.apiKey === "string" ? provider.apiKey : "",
			models: Array.isArray(provider.models) ? provider.models : [],
			source: "saved",
			sourceLabel: "已导入",
			alreadySaved: true
		});
		savedCount += 1;
	}

	const entries = found.values();
	return {
		entries,
		sources: [
			{ id: "env", label: "环境变量", count: envHits.length },
			{ id: "opencode", label: "OpenCode 凭据", count: opencodeCount, path: authPath, found: opencode.found },
			{ id: "local", label: "本机服务", count: localCount },
			{ id: "saved", label: "已导入", count: savedCount }
		]
	};
}

/** Masked view of a detection entry (what the browser is allowed to see). */
export function maskDetected(entry) {
	return {
		id: entry.id,
		name: entry.name,
		baseUrl: entry.baseUrl,
		models: entry.models,
		source: entry.source,
		sourceLabel: entry.sourceLabel,
		hasKey: typeof entry.apiKey === "string" && entry.apiKey.length > 0,
		keyHint: typeof entry.apiKey === "string" && entry.apiKey.length > 0 ? maskKey(entry.apiKey) : "",
		alreadySaved: entry.alreadySaved === true
	};
}
