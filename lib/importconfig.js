/**
 * Bulk configuration import.
 *
 * One paste, many providers. The input can be anything a person actually has:
 * FreeLLMAPI's JSON export, a `.env` file, a CSV from a spreadsheet, a chat
 * transcript, or free text. Parsing happens in three passes, strongest first:
 *
 *  1. **Structured** — a JSON document in any of the shapes these tools use
 *     (`[{platform,label,key}]`, `[{vendor,apiKey,baseUrl}]`, `{deepseek: "sk-…"}`,
 *     FreeLLMAPI's `{keys: [...]}` export, a provider list from a gateway).
 *  2. **Line-oriented** — `NAME=value`, `NAME: value`, CSV rows, or prose lines
 *     that carry a key.
 *  3. **Model-assisted** — only when the first two find nothing usable: the
 *     caller passes in an answerer, and the model extracts `{vendor, key, baseUrl}`.
 *
 * Nothing here talks to the network or to a model by itself; the caller decides
 * whether the third pass may run.
 *
 * @module dsh-connect-freellmapi/importconfig
 */

import { canonicalId, vendorOf, VENDORS } from "./vendors.js";
import { providerIdFromName } from "./extra.js";

/** Key shapes that identify a vendor from the secret alone. */
const KEY_SHAPES = [
	{ vendor: "openrouter", test: (key) => /^sk-or-v1-[A-Za-z0-9]{32,}$/.test(key) },
	{ vendor: "groq", test: (key) => /^gsk_[A-Za-z0-9]{20,}$/.test(key) },
	{ vendor: "google", test: (key) => /^AIza[0-9A-Za-z_-]{30,}$/.test(key) },
	{ vendor: "xai", test: (key) => /^xai-[A-Za-z0-9]{20,}$/.test(key) },
	{ vendor: "nvidia", test: (key) => /^nvapi-[A-Za-z0-9_-]{20,}$/.test(key) },
	{ vendor: "perplexity", test: (key) => /^pplx-[A-Za-z0-9]{20,}$/.test(key) },
	{ vendor: "cerebras", test: (key) => /^csk-[A-Za-z0-9]{20,}$/.test(key) },
	{ vendor: "fireworks", test: (key) => /^fw_[A-Za-z0-9]{20,}$/.test(key) },
	{ vendor: "deepseek", test: (key) => /^sk-[a-f0-9]{32}$/.test(key) }
];

/** Non-ASCII spellings that name a vendor directly. */
const VENDOR_WORDS = [
	["深度求索", "deepseek"], ["智谱", "zhipu"], ["硅基流动", "siliconflow"],
	["月之暗面", "moonshot"], ["百炼", "dashscope"], ["通义", "dashscope"],
	["阿里云", "dashscope"], ["火山", "volcengine"], ["方舟", "volcengine"],
	["豆包", "volcengine"], ["谷歌", "google"], ["千问", "dashscope"],
	["魔搭", "modelscope"], ["混元", "hunyuan"], ["星火", "spark"], ["千帆", "qianfan"]
];

/** Vendor guess from the shape of a key. */
export function vendorFromKey(key) {
	if (typeof key !== "string" || key.length < 12) return "";
	for (const shape of KEY_SHAPES) if (shape.test(key)) return shape.vendor;
	return "";
}

/** Vendor guess from a variable name or a label. */
export function vendorFromText(text) {
	const raw = String(text ?? "");
	const lower = raw.toLowerCase();
	const upper = raw.toUpperCase();
	// An exact `<VENDOR>_API_KEY` wins.
	for (const vendor of VENDORS) {
		for (const name of vendor.env ?? []) {
			if (upper === name || upper === name.replace(/_API_KEY$/, "")) return vendor.id;
		}
	}
	const candidates = [];
	for (const vendor of VENDORS) {
		candidates.push([vendor.id, vendor.id]);
		for (const alias of vendor.aliases ?? []) candidates.push([alias, vendor.id]);
	}
	for (const [word, id] of VENDOR_WORDS) candidates.push([word.toLowerCase(), id]);
	candidates.sort((a, b) => b[0].length - a[0].length);
	for (const [needle, id] of candidates) {
		const min = /^[\x20-\x7e]+$/.test(needle) ? 3 : 2;
		if (needle.length < min) continue;
		if (lower.includes(needle)) return id;
	}
	return "";
}

/** Whether a string looks like a credential rather than prose. */
export function looksLikeKey(value) {
	if (typeof value !== "string") return false;
	const trimmed = value.trim();
	if (trimmed.length < 16 || trimmed.length > 512) return false;
	if (/\s/.test(trimmed)) return false;
	if (/^https?:\/\//i.test(trimmed)) return false;
	if (/^[A-Za-z ]+$/.test(trimmed)) return false;
	return /^[A-Za-z0-9._\-:/+=]+$/.test(trimmed);
}

/** Strip JSONC comments and trailing commas. */
function parseLoose(text) {
	try { return JSON.parse(text); } catch { /* continue */ }
	let out = "";
	let inString = false;
	let escaped = false;
	for (let i = 0; i < text.length; i += 1) {
		const ch = text[i];
		const next = text[i + 1];
		if (inString) {
			out += ch;
			if (escaped) escaped = false;
			else if (ch === "\\") escaped = true;
			else if (ch === '"') inString = false;
			continue;
		}
		if (ch === '"') { inString = true; out += ch; continue; }
		if (ch === "/" && next === "/") { while (i < text.length && text[i] !== "\n") i += 1; continue; }
		if (ch === "/" && next === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i += 1; i += 1; continue; }
		out += ch;
	}
	let cleaned = "";
	inString = false;
	escaped = false;
	for (let i = 0; i < out.length; i += 1) {
		const ch = out[i];
		if (inString) {
			cleaned += ch;
			if (escaped) escaped = false;
			else if (ch === "\\") escaped = true;
			else if (ch === '"') inString = false;
			continue;
		}
		if (ch === '"') { inString = true; cleaned += ch; continue; }
		if (ch === ",") {
			let j = i + 1;
			while (j < out.length && /\s/.test(out[j])) j += 1;
			if (out[j] === "}" || out[j] === "]") continue;
		}
		cleaned += ch;
	}
	try { return JSON.parse(cleaned); } catch { return undefined; }
}

/** Pick the first string value among several possible field names. */
function pickString(object, names) {
	for (const name of names) {
		const value = object?.[name];
		if (typeof value === "string" && value.trim().length > 0) return value.trim();
	}
	return "";
}

/** Turn one raw object into a normalised entry, or undefined. */
function entryFromObject(object, hint = "") {
	if (object === null || typeof object !== "object" || Array.isArray(object)) return undefined;
	// The credential can be nested (`{type:'api', key:'…'}`) or flat.
	const nested = ["credentials", "auth", "options", "config"].map((name) => object[name]).find((v) => v !== null && typeof v === "object");
	const sources = nested === undefined ? [object] : [object, nested];
	let apiKey = "";
	for (const source of sources) {
		apiKey = pickString(source, ["apiKey", "api_key", "key", "token", "access_token", "secret", "password"]);
		if (apiKey.length > 0) break;
	}
	if (apiKey.length === 0) {
		// A one-key object such as `{ deepseek: "sk-…" }`.
		const entries = Object.entries(object).filter(([, value]) => typeof value === "string" && looksLikeKey(value));
		if (entries.length === 1) {
			const [name, value] = entries[0];
			const vendor = vendorFromText(name) || vendorFromKey(value);
			if (vendor.length > 0) return finishEntry(vendor, value, "", hint || name);
		}
		return undefined;
	}
	const baseUrl = pickString(object, ["baseUrl", "base_url", "baseURL", "endpoint", "url", "apiBase", "api_base"]);
	const nameHint = pickString(object, ["platform", "vendor", "provider", "id", "name", "label", "title", "service"]) || hint;
	const vendor = vendorFromText(nameHint) || vendorFromText(baseUrl) || vendorFromKey(apiKey);
	return finishEntry(vendor || nameHint, apiKey, baseUrl, nameHint);
}

/** Assemble a normalised entry. */
function finishEntry(vendorId, apiKey, baseUrl, label) {
	const canonical = canonicalId(vendorId);
	const known = vendorOf(canonical);
	const id = providerIdFromName(known?.id ?? canonical ?? label, "provider");
	return {
		vendor: id,
		name: known?.name ?? (label.length > 0 ? label : id),
		baseUrl: baseUrl.length > 0 ? baseUrl : (known?.baseUrl ?? ""),
		apiKey,
		models: []
	};
}

/** Walk any JSON value collecting credential-bearing objects. */
function collectFromJson(node, out, hint = "", depth = 0) {
	if (depth > 8 || node === null) return;
	if (Array.isArray(node)) {
		for (const item of node) collectFromJson(item, out, hint, depth + 1);
		return;
	}
	if (typeof node !== "object") return;
	const direct = entryFromObject(node, hint);
	if (direct !== undefined) {
		out.push(direct);
		return;
	}
	for (const [key, value] of Object.entries(node)) {
		if (typeof value === "string" && looksLikeKey(value)) {
			const vendor = vendorFromText(key) || vendorFromKey(value);
			if (vendor.length > 0) out.push(finishEntry(vendor, value, "", key));
			continue;
		}
		if (value !== null && typeof value === "object") collectFromJson(value, out, hint || key, depth + 1);
	}
}

/** Parse CSV-ish rows into records. */
function parseCsv(text) {
	const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
	if (lines.length < 2) return [];
	const split = (line) => line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
	const header = split(lines[0]).map((cell) => cell.toLowerCase());
	const indexOf = (...names) => header.findIndex((cell) => names.includes(cell));
	const keyAt = indexOf("key", "apikey", "api_key", "token");
	if (keyAt < 0) return [];
	const vendorAt = indexOf("platform", "vendor", "provider", "service", "name");
	const baseAt = indexOf("baseurl", "base_url", "endpoint", "url");
	const out = [];
	for (const line of lines.slice(1)) {
		const cells = split(line);
		const apiKey = cells[keyAt] ?? "";
		if (!looksLikeKey(apiKey)) continue;
		const label = vendorAt >= 0 ? (cells[vendorAt] ?? "") : "";
		const baseUrl = baseAt >= 0 ? (cells[baseAt] ?? "") : "";
		const vendor = vendorFromText(label) || vendorFromText(baseUrl) || vendorFromKey(apiKey);
		if (vendor.length === 0) continue;
		out.push(finishEntry(vendor, apiKey, baseUrl, label));
	}
	return out;
}

/** Parse line-oriented text (ENV, `name: key`, prose). */
function parseLines(text) {
	const out = [];
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (line.length === 0 || line.startsWith("#") || line.startsWith("//")) continue;
		const envMatch = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]\s*['"]?([^'"\s]+)['"]?$/);
		let apiKey = "";
		let label = "";
		if (envMatch !== null) {
			label = envMatch[1];
			if (looksLikeKey(envMatch[2])) apiKey = envMatch[2];
		}
		if (apiKey.length === 0) {
			// Any key-looking token on the line; the rest of the line names the vendor.
			const match = line.match(/[A-Za-z0-9][A-Za-z0-9._\-]{15,}/);
			if (match !== null && looksLikeKey(match[0])) {
				apiKey = match[0];
				label = line.replace(match[0], " ");
			}
		}
		if (apiKey.length === 0) continue;
		const vendor = vendorFromText(label) || vendorFromText(line) || vendorFromKey(apiKey);
		if (vendor.length === 0) continue;
		out.push(finishEntry(vendor, apiKey, "", label.trim()));
	}
	return out;
}

/** Deduplicate by key, keeping the entry that carries a base URL. */
function dedupe(entries) {
	const byKey = new Map();
	for (const entry of entries) {
		if (!looksLikeKey(entry.apiKey)) continue;
		const existing = byKey.get(entry.apiKey);
		if (existing === undefined) { byKey.set(entry.apiKey, entry); continue; }
		if (existing.baseUrl.length === 0 && entry.baseUrl.length > 0) byKey.set(entry.apiKey, entry);
	}
	return [...byKey.values()];
}

/**
 * Parse a pasted blob into provider entries.
 *
 * @param {string} text
 * @returns {{entries: Array<object>, method: "json"|"csv"|"lines"|"none", counts: {json: number, csv: number, lines: number}}}
 */
export function parseImport(text) {
	const source = typeof text === "string" ? text : "";
	if (source.trim().length === 0) return { entries: [], method: "none", counts: { json: 0, csv: 0, lines: 0 } };

	// 1) structured
	let jsonEntries = [];
	const parsed = parseLoose(source.trim());
	if (parsed !== undefined) {
		const out = [];
		collectFromJson(parsed, out);
		jsonEntries = dedupe(out);
	}
	if (jsonEntries.length > 0) {
		return { entries: jsonEntries, method: "json", counts: { json: jsonEntries.length, csv: 0, lines: 0 } };
	}

	// 2) CSV then lines
	const csvEntries = dedupe(parseCsv(source));
	const lineEntries = dedupe(parseLines(source));
	if (csvEntries.length > 0) {
		return { entries: csvEntries, method: "csv", counts: { json: 0, csv: csvEntries.length, lines: lineEntries.length } };
	}
	if (lineEntries.length > 0) {
		return { entries: lineEntries, method: "lines", counts: { json: 0, csv: 0, lines: lineEntries.length } };
	}
	return { entries: [], method: "none", counts: { json: 0, csv: 0, lines: 0 } };
}

/** The prompt used when the deterministic passes find nothing. */
export function buildImportPrompt() {
	const vendorLines = VENDORS
		.filter((vendor) => vendor.baseUrl.startsWith("http") && vendor.local !== true)
		.map((vendor) => `- ${vendor.id}: ${vendor.name} — ${vendor.baseUrl}`)
		.join("\n");
	return [
		"你是一个配置解析器。用户会粘贴一段包含多个模型厂商 API key 的混乱文本（可能是 ENV、JSON、CSV、FreeLLMAPI 导出、聊天记录或列表）。",
		"请识别其中的厂商和对应的 API key，只输出一个 JSON 数组，不要输出解释或 Markdown。",
		'每一项：{"vendor":"厂商id","name":"显示名","baseUrl":"OpenAI 兼容的 baseUrl","apiKey":"密钥原文"}',
		"厂商 id 尽量用下面列表里的；不在列表里就保留用户原文的厂商名，并尽量推断其 OpenAI 兼容 baseUrl。",
		"同一厂商有多个 key 就输出多条。无法确定 baseUrl 的条目不要输出。",
		"已知厂商：",
		vendorLines
	].join("\n");
}

/** Merge model-extracted entries into a parse result. */
export function mergeModelEntries(entries, answer) {
	let text = typeof answer === "string" ? answer.trim() : "";
	const fence = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
	if (fence !== null) text = fence[1].trim();
	const start = text.indexOf("[");
	const end = text.lastIndexOf("]");
	if (start >= 0 && end > start) text = text.slice(start, end + 1);
	let parsed;
	try { parsed = JSON.parse(text); } catch { return entries; }
	if (!Array.isArray(parsed)) return entries;
	const extra = [];
	for (const item of parsed) {
		if (item === null || typeof item !== "object") continue;
		const apiKey = pickString(item, ["apiKey", "api_key", "key", "token"]);
		if (!looksLikeKey(apiKey)) continue;
		const baseUrl = pickString(item, ["baseUrl", "base_url", "endpoint", "url"]);
		const label = pickString(item, ["vendor", "provider", "name", "id"]);
		const vendor = vendorFromText(label) || vendorFromText(baseUrl) || vendorFromKey(apiKey);
		if (vendor.length === 0 && baseUrl.length === 0) continue;
		extra.push(finishEntry(vendor || label, apiKey, baseUrl, label));
	}
	return dedupe([...entries, ...extra]);
}
