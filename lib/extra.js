/**
 * Extra (non-FreeLLMAPI) providers + the AI / rule-based configuration import.
 *
 * A provider here is one OpenAI-compatible endpoint plus its credential. The
 * vendor registry supplies the base URL and display name, so the common case is
 * "paste a key" rather than "fill in five fields".
 *
 * @module dsh-connect-all/extra
 */

import { CLIENT_USER_AGENT, summarizeError, v1Url } from "./freellmapi.js";
import { canonicalId, vendorOf, VENDORS } from "./vendors.js";

/** Normalize a provider id (lowercase, url-safe). */
export function providerIdFromName(name, fallback = "provider") {
	const id = String(name ?? "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
	return id.length > 0 ? id.slice(0, 40) : fallback;
}

/** Validate/normalize one extra provider entry. */
export function normalizeExtraProvider(input, index = 0) {
	if (input === null || typeof input !== "object") return null;
	const rawId = typeof input.id === "string" && input.id.trim().length > 0
		? input.id.trim()
		: (typeof input.vendor === "string" && input.vendor.trim().length > 0 ? input.vendor.trim() : `provider-${index + 1}`);
	const id = providerIdFromName(canonicalId(rawId), `provider-${index + 1}`);
	const vendor = vendorOf(id);
	const baseUrl = typeof input.baseUrl === "string" && input.baseUrl.trim().length > 0
		? input.baseUrl.trim().replace(/\/+$/, "")
		: (vendor?.baseUrl ?? "");
	if (baseUrl.length === 0) return null;
	let models = [];
	if (Array.isArray(input.models)) {
		models = [...new Set(input.models.filter((m) => typeof m === "string" && m.trim().length > 0).map((m) => m.trim()))];
	} else if (typeof input.models === "string") {
		models = [...new Set(input.models.split(/[,\s]+/).map((m) => m.trim()).filter(Boolean))];
	}
	return {
		id,
		name: typeof input.name === "string" && input.name.trim().length > 0 ? input.name.trim() : (vendor?.name ?? id),
		baseUrl,
		apiKey: typeof input.apiKey === "string" ? input.apiKey.trim() : "",
		models: models.slice(0, 200),
		enabled: input.enabled !== false
	};
}

/** Normalize the whole list (dropping invalid entries, de-duplicating ids). */
export function normalizeExtraProviders(list) {
	if (!Array.isArray(list)) return [];
	const seen = new Set();
	const out = [];
	list.forEach((item, index) => {
		const provider = normalizeExtraProvider(item, index);
		if (provider === null || seen.has(provider.id)) return;
		seen.add(provider.id);
		out.push(provider);
	});
	return out;
}

/** Mask a key for display: keep the first 4 and last 4 characters. */
export function maskKey(key) {
	if (typeof key !== "string" || key.length === 0) return "";
	if (key.length <= 10) return `${key.slice(0, 2)}…`;
	return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

/** Fetch a provider's `/models` list (with context windows). Returns [] on failure. */
export async function fetchProviderModels(provider, { timeoutMs = 6_000 } = {}) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const headers = { accept: "application/json", "user-agent": CLIENT_USER_AGENT };
		if (provider.apiKey) headers.authorization = `Bearer ${provider.apiKey}`;
		const response = await fetch(`${v1Url(provider.baseUrl)}/models`, { headers, signal: controller.signal });
		if (!response.ok) return [];
		const body = await response.json().catch(() => undefined);
		const data = Array.isArray(body?.data) ? body.data : [];
		return data.map((row) => ({
			id: typeof row?.id === "string" ? row.id : "",
			name: typeof row?.name === "string" && row.name.length > 0 ? row.name : (typeof row?.id === "string" ? row.id : ""),
			contextWindow: Number(row?.context_window ?? row?.context_length) > 0 ? Number(row?.context_window ?? row.context_length) : undefined
		})).filter((row) => row.id.length > 0);
	} catch {
		return [];
	} finally {
		clearTimeout(timer);
	}
}

/** Extra Chinese/English spellings that do not appear as an id or alias. */
const VENDOR_WORDS = [
	["深度求索", "deepseek"],
	["智谱", "zhipu"],
	["硅基流动", "siliconflow"],
	["月之暗面", "moonshot"],
	["百炼", "dashscope"],
	["通义", "dashscope"],
	["阿里云", "dashscope"],
	["火山", "volcengine"],
	["方舟", "volcengine"],
	["豆包", "volcengine"],
	["谷歌", "google"],
	["千问", "dashscope"]
];

/** Guess a vendor id from a line of text (names, aliases, localised names). */
function vendorFromLine(line) {
	const lower = String(line ?? "").toLowerCase();
	// Longest id/alias first so "openrouter" beats "open".
	const candidates = [];
	for (const vendor of VENDORS) {
		candidates.push([vendor.id, vendor.id]);
		for (const alias of vendor.aliases ?? []) candidates.push([alias, vendor.id]);
	}
	for (const [word, id] of VENDOR_WORDS) candidates.push([word.toLowerCase(), id]);
	candidates.sort((a, b) => b[0].length - a[0].length);
	for (const [needle, id] of candidates) {
		// Two-character CJK names ("智谱") are meaningful; two-letter ASCII ones are not.
		const minLength = /^[\x20-\x7e]+$/.test(needle) ? 3 : 2;
		if (needle.length < minLength) continue;
		if (lower.includes(needle)) return id;
	}
	return "";
}

/** Guess a vendor from a key's prefix. */
function vendorFromKey(key) {
	if (/^sk-or-/i.test(key)) return "openrouter";
	if (/^gsk_/i.test(key)) return "groq";
	if (/^AIza/i.test(key)) return "google";
	if (/^xai-/i.test(key)) return "xai";
	if (/^nvapi-/i.test(key)) return "nvidia";
	if (/^pplx-/i.test(key)) return "perplexity";
	if (/^csk-/i.test(key)) return "cerebras";
	if (/^fw_/i.test(key)) return "fireworks";
	return "";
}

/** Extract candidate API keys from arbitrary text. */
function extractKeys(text) {
	const keys = [];
	const patterns = [
		/\b(sk-or-v1-[A-Za-z0-9_-]{16,})\b/g,
		/\b(sk-[A-Za-z0-9_-]{20,})\b/g,
		/\b(gsk_[A-Za-z0-9_-]{16,})\b/g,
		/\b(AIza[0-9A-Za-z_-]{20,})\b/g,
		/\b(xai-[A-Za-z0-9_-]{16,})\b/g,
		/\b(nvapi-[A-Za-z0-9_-]{16,})\b/g,
		/\b(pplx-[A-Za-z0-9_-]{16,})\b/g,
		/\b(csk-[A-Za-z0-9_-]{16,})\b/g,
		/\b(fw_[A-Za-z0-9_-]{16,})\b/g,
		/\b([a-f0-9]{40,})\b/g
	];
	for (const pattern of patterns) {
		let match;
		while ((match = pattern.exec(text)) !== null) {
			if (!keys.includes(match[1])) keys.push(match[1]);
		}
	}
	return keys;
}

/**
 * Rule-based parse of a pasted configuration blob (ENV lines, JSON, CSV, plain
 * "vendor: key" lines). Never calls the network.
 * @returns {Array<{vendor: string, name: string, baseUrl: string, apiKey: string, models: string[]}>}
 */
export function parseConfigText(text) {
	if (typeof text !== "string" || text.trim().length === 0) return [];
	const out = [];
	const seenKeys = new Set();

	// 1) JSON forms: [{vendor|id, apiKey|key, baseUrl}], or { provider: key } map.
	const trimmed = text.trim();
	if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
		try {
			const parsed = JSON.parse(trimmed);
			const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.providers) ? parsed.providers : (Array.isArray(parsed?.keys) ? parsed.keys : null));
			if (list !== null) {
				for (const item of list) {
					const vendor = canonicalId(String(item?.vendor ?? item?.id ?? item?.provider ?? ""));
					const apiKey = String(item?.apiKey ?? item?.key ?? item?.api_key ?? "");
					if (apiKey.length < 8) continue;
					if (seenKeys.has(apiKey)) continue;
					seenKeys.add(apiKey);
					const known = vendorOf(vendor);
					out.push({
						vendor,
						name: String(item?.name ?? known?.name ?? vendor),
						baseUrl: String(item?.baseUrl ?? item?.base_url ?? known?.baseUrl ?? ""),
						apiKey,
						models: Array.isArray(item?.models) ? item.models.filter((m) => typeof m === "string") : []
					});
				}
				if (out.length > 0) return out;
			} else if (parsed && typeof parsed === "object") {
				for (const [vendor, value] of Object.entries(parsed)) {
					if (typeof value !== "string" || value.length < 8) continue;
					const known = vendorOf(vendor);
					if (known === undefined) continue;
					out.push({ vendor: known.id, name: known.name, baseUrl: known.baseUrl, apiKey: value, models: [] });
				}
				if (out.length > 0) return out;
			}
		} catch { /* not strict JSON; fall through */ }
	}

	// 2) Line-based parse: each line that carries a key gets its vendor from the
	//    line itself (ENV var name, label) or from the key's prefix.
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (line.length === 0 || line.startsWith("#") || line.startsWith("//")) continue;
		let varName = "";
		let value = "";
		const envMatch = line.match(/^(?:export\s+)?([A-Za-z][A-Za-z0-9_]*)\s*[=:]\s*['"]?([^\s'"]+)['"]?/);
		if (envMatch) { varName = envMatch[1]; value = envMatch[2]; }
		const keysInLine = extractKeys(line);
		const apiKey = keysInLine.length > 0 ? keysInLine[0] : (value.length >= 20 ? value : "");
		if (apiKey.length < 8) continue;
		if (seenKeys.has(apiKey)) continue;
		const vendor = vendorFromLine(`${varName} ${line}`) || vendorFromKey(apiKey);
		if (vendor.length === 0) continue;
		seenKeys.add(apiKey);
		const known = vendorOf(vendor);
		out.push({
			vendor: known?.id ?? vendor,
			name: known?.name ?? vendor,
			baseUrl: known?.baseUrl ?? "",
			apiKey,
			models: []
		});
	}

	// 3) Keys with no recognizable vendor: fall back to whatever the text names.
	if (out.length === 0) {
		for (const apiKey of extractKeys(text)) {
			if (seenKeys.has(apiKey)) continue;
			const vendor = vendorFromKey(apiKey) || vendorFromLine(text);
			if (vendor.length === 0) continue;
			const known = vendorOf(vendor);
			seenKeys.add(apiKey);
			out.push({ vendor: known?.id ?? vendor, name: known?.name ?? vendor, baseUrl: known?.baseUrl ?? "", apiKey, models: [] });
		}
	}
	return out;
}

/** Pull the first JSON array out of an LLM answer (fenced or bare). */
export function parseAiEntries(answer) {
	if (typeof answer !== "string") return [];
	let text = answer.trim();
	const fence = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
	if (fence) text = fence[1].trim();
	const start = text.indexOf("[");
	const end = text.lastIndexOf("]");
	if (start >= 0 && end > start) text = text.slice(start, end + 1);
	let parsed;
	try { parsed = JSON.parse(text); } catch { return []; }
	if (!Array.isArray(parsed)) return [];
	return parsed
		.filter((item) => item && typeof item === "object")
		.map((item) => {
			const vendor = canonicalId(String(item.vendor ?? item.id ?? item.provider ?? ""));
			const known = vendorOf(vendor);
			return {
				vendor: known?.id ?? vendor,
				name: String(item.name ?? known?.name ?? vendor),
				baseUrl: String(item.baseUrl ?? item.base_url ?? known?.baseUrl ?? ""),
				apiKey: String(item.apiKey ?? item.key ?? item.api_key ?? ""),
				models: Array.isArray(item.models) ? item.models.filter((m) => typeof m === "string") : []
			};
		})
		.filter((item) => item.apiKey.length >= 8 && item.baseUrl.length > 0);
}

/** Build the AI prompt for extracting providers from a messy blob. */
export function buildAiImportPrompt() {
	const vendorLines = VENDORS
		.filter((vendor) => vendor.baseUrl.startsWith("http") && vendor.local !== true)
		.map((vendor) => `- ${vendor.id}: ${vendor.name} — ${vendor.baseUrl}`)
		.join("\n");
	return [
		"你是一个配置解析器。用户会粘贴一段包含多个模型厂商 API key 的混乱文本（可能是 ENV、JSON、CSV、聊天记录或列表）。",
		"请识别其中的厂商和对应的 API key，只输出一个 JSON 数组，不要输出任何解释或 Markdown。",
		'数组每一项的格式：{"vendor":"厂商id","name":"显示名","baseUrl":"OpenAI 兼容的 baseUrl","apiKey":"密钥原文","models":[]}',
		"厂商 id 尽量使用下面列表中的 id；如果不在列表里，保留用户原文里的厂商名并尽量推断其 OpenAI 兼容 baseUrl；无法确定 baseUrl 的条目不要输出。",
		"如果同一厂商有多个 key，请输出多条。models 留空数组即可。",
		"已知厂商：",
		vendorLines
	].join("\n");
}

/** Mask an entry's key for preview responses. */
export function maskedEntry(entry) {
	return { ...entry, apiKey: maskKey(entry.apiKey), keyHint: maskKey(entry.apiKey) };
}

/** Convert parsed entries to extra-provider records. */
export function entriesToProviders(entries) {
	const out = [];
	entries.forEach((entry, index) => {
		const vendor = providerIdFromName(entry.vendor || entry.name || `provider-${index + 1}`, `provider-${index + 1}`);
		const provider = normalizeExtraProvider({
			id: vendor,
			name: entry.name || vendorOf(vendor)?.name || vendor,
			baseUrl: entry.baseUrl,
			apiKey: entry.apiKey,
			models: entry.models ?? [],
			enabled: true
		}, index);
		if (provider !== null) out.push(provider);
	});
	return normalizeExtraProviders(out);
}

export { summarizeError };
