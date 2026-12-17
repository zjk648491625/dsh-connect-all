/**
 * FreeLLMAPI adapter: reads its SQLite configuration (read-only) and talks to
 * its OpenAI-compatible `/v1` surface.
 *
 * FreeLLMAPI keeps the unified API key in `settings` (`unified_api_key`), its
 * provider keys in `api_keys` (platform, status, enabled — the key material is
 * encrypted, so we never read it), and its model catalogue in `models`. Reading
 * those lets the settings page show providers and models even while the server
 * is stopped, and lets the connector pick up the unified key without asking the
 * user to copy it.
 *
 * @module dsh-connect-all/freellmapi
 */

import { existsSync } from "node:fs";
import { freellmapiDbCandidates } from "./paths.js";
import { RUNNING_VERSION } from "./util/pkg.js";

const DEFAULT_TIMEOUT_MS = 8_000;

/** 本插件作为独立客户端时的身份；不要伪装成其他官方客户端。 */
export const CLIENT_USER_AGENT = `dsh-connect-all/${RUNNING_VERSION}`;

/** Resolve the SQLite database path (first existing candidate). */
export function resolveDbPath(values = {}) {
	const candidates = freellmapiDbCandidates({ dbPath: values.dbPath, freellmapiHome: values.freellmapiHome });
	for (const candidate of candidates) {
		if (existsSync(candidate)) return candidate;
	}
	return "";
}

/** The candidate paths, for the status page to show where we looked. */
export function dbCandidates(values = {}) {
	return freellmapiDbCandidates({ dbPath: values.dbPath, freellmapiHome: values.freellmapiHome });
}

/** Normalize a base URL to `<origin>/v1` (accepts a bare origin or a `/v1` URL). */
export function v1Url(baseUrl) {
	let url = typeof baseUrl === "string" ? baseUrl.trim() : "";
	if (url.length === 0) url = "http://127.0.0.1:3001";
	url = url.replace(/\/+$/, "");
	if (!/\/v1$/.test(url)) url = `${url}/v1`;
	return url;
}

/**
 * Read FreeLLMAPI's configuration from its SQLite DB. Never writes, never
 * decrypts provider keys.
 *
 * @returns {Promise<{found: boolean, path: string, unifiedApiKey?: string, providers: Array<object>, models: Array<object>, groups: Array<object>, error?: string}>}
 */
export async function readDbConfig(values = {}) {
	const path = resolveDbPath(values);
	const empty = { found: false, path: path || "", providers: [], models: [], groups: [] };
	if (path.length === 0) return { ...empty, searched: dbCandidates(values) };

	let DatabaseSync;
	try {
		({ DatabaseSync } = await import("node:sqlite"));
	} catch (error) {
		return { ...empty, found: false, error: `当前 Node 不支持 node:sqlite：${error instanceof Error ? error.message : String(error)}` };
	}

	let db;
	try {
		db = new DatabaseSync(path, { readOnly: true });
	} catch (error) {
		return { ...empty, path, error: `无法打开 FreeLLMAPI 数据库：${error instanceof Error ? error.message : String(error)}` };
	}

	try {
		const result = { found: true, path, providers: [], models: [], groups: [] };

		// settings: unified API key + FreeLLMAPI's own custom model groups.
		try {
			const rows = db.prepare("SELECT key, value FROM settings WHERE key IN ('unified_api_key','custom_model_groups')").all();
			for (const row of rows) {
				if (row.key === "unified_api_key" && typeof row.value === "string" && row.value.length > 0) {
					result.unifiedApiKey = row.value;
				}
				if (row.key === "custom_model_groups") {
					try {
						const parsed = JSON.parse(row.value);
						const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.groups) ? parsed.groups : [];
						result.groups = list
							.filter((g) => g && typeof g === "object" && typeof g.name === "string")
							.map((g) => ({
								name: g.name,
								description: typeof g.description === "string" ? g.description : "",
								models: Array.isArray(g.models) ? g.models : [],
								strategy: typeof g.strategy === "string" ? g.strategy : "random",
								enabled: g.enabled !== false,
								source: "freellmapi"
							}));
					} catch { /* malformed setting: ignore */ }
				}
			}
		} catch { /* older schema without settings table */ }

		// providers: aggregate provider keys per platform.
		try {
			const rows = db.prepare(`
				SELECT platform, status, enabled, COUNT(*) AS n
				FROM api_keys GROUP BY platform, status, enabled
			`).all();
			const byPlatform = new Map();
			for (const row of rows) {
				const platform = String(row.platform ?? "");
				if (platform.length === 0) continue;
				const entry = byPlatform.get(platform) ?? { platform, keys: 0, enabledKeys: 0, statuses: {} };
				const n = Number(row.n ?? 0);
				entry.keys += n;
				if (Number(row.enabled) === 1) entry.enabledKeys += n;
				const status = String(row.status ?? "unknown");
				entry.statuses[status] = (entry.statuses[status] ?? 0) + n;
				byPlatform.set(platform, entry);
			}
			result.providers = [...byPlatform.values()].sort((a, b) => a.platform.localeCompare(b.platform));
		} catch { /* no api_keys table yet */ }

		// models: per-platform counts and rows for the fallback catalogue.
		try {
			const counts = db.prepare(`
				SELECT platform, COUNT(*) AS total, COALESCE(SUM(enabled), 0) AS enabled
				FROM models GROUP BY platform
			`).all();
			const byPlatform = new Map(result.providers.map((p) => [p.platform, p]));
			for (const row of counts) {
				const platform = String(row.platform ?? "");
				const existing = byPlatform.get(platform) ?? { platform, keys: 0, enabledKeys: 0, statuses: {} };
				existing.models = Number(row.total ?? 0);
				existing.enabledModels = Number(row.enabled ?? 0);
				byPlatform.set(platform, existing);
			}
			result.providers = [...byPlatform.values()].sort((a, b) => a.platform.localeCompare(b.platform));

			const rows = db.prepare("SELECT platform, model_id, display_name, context_window, enabled FROM models WHERE enabled = 1").all();
			result.models = rows.map((row) => ({
				id: `${row.platform}:${row.model_id}`,
				qualifiedId: `${row.platform}:${row.model_id}`,
				modelId: String(row.model_id),
				platform: String(row.platform),
				name: typeof row.display_name === "string" && row.display_name.length > 0 ? row.display_name : String(row.model_id),
				contextWindow: Number(row.context_window) > 0 ? Number(row.context_window) : undefined,
				kind: "model",
				ownedBy: String(row.platform)
			}));
		} catch { /* no models table yet */ }

		return result;
	} finally {
		try { db.close(); } catch { /* ignore */ }
	}
}

/** Low-level JSON fetch with a timeout. */
async function fetchJson(url, { apiKey, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = {}) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
	const onAbort = () => controller.abort(signal?.reason);
	signal?.addEventListener?.("abort", onAbort, { once: true });
	try {
		const headers = { accept: "application/json", "user-agent": CLIENT_USER_AGENT };
		if (typeof apiKey === "string" && apiKey.length > 0) headers.authorization = `Bearer ${apiKey}`;
		const response = await fetch(url, { headers, signal: controller.signal });
		const text = await response.text();
		let body;
		try { body = JSON.parse(text); } catch { body = undefined; }
		return { ok: response.ok, status: response.status, body, text };
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener?.("abort", onAbort);
	}
}

/** Classify an id from FreeLLMAPI's `/v1/models`. */
function kindOf(id) {
	if (id === "auto") return "auto";
	if (id === "fusion") return "fusion";
	if (id.startsWith("auto:")) return "chain";
	return "model";
}

/**
 * Fetch the model catalogue from a running FreeLLMAPI server.
 * @returns {Promise<{ok: boolean, status?: number, models: Array<object>, error?: string}>}
 */
export async function fetchModels({ baseUrl, apiKey, signal, timeoutMs } = {}) {
	try {
		const result = await fetchJson(`${v1Url(baseUrl)}/models`, { apiKey, signal, timeoutMs });
		if (!result.ok) {
			return { ok: false, status: result.status, models: [], error: `HTTP ${result.status}: ${summarizeError(result.body, result.text)}` };
		}
		const data = Array.isArray(result.body?.data) ? result.body.data : [];
		const models = [];
		const seen = new Set();
		for (const row of data) {
			const id = typeof row?.id === "string" ? row.id.trim() : "";
			if (id.length === 0 || seen.has(id)) continue;
			seen.add(id);
			models.push({
				id,
				name: typeof row.name === "string" && row.name.length > 0 ? row.name : id,
				ownedBy: typeof row.owned_by === "string" ? row.owned_by : "",
				contextWindow: Number(row.context_window ?? row.context_length) > 0
					? Number(row.context_window ?? row.context_length) : undefined,
				available: row.available !== false,
				kind: kindOf(id)
			});
		}
		return { ok: true, status: result.status, models };
	} catch (error) {
		return { ok: false, models: [], error: error instanceof Error ? error.message : String(error) };
	}
}

/** Pull a short human-readable error message out of a FreeLLMAPI error body. */
export function summarizeError(body, text) {
	if (body && typeof body === "object") {
		const message = body.error?.message ?? body.error ?? body.message;
		if (typeof message === "string" && message.length > 0) return message.slice(0, 300);
	}
	if (typeof text === "string" && text.length > 0) return text.replace(/\s+/g, " ").trim().slice(0, 300);
	return "unknown error";
}

/**
 * Create the OpenAI-compatible request against FreeLLMAPI.
 * @returns {Promise<Response>}
 */
export async function createChatCompletion({ baseUrl, apiKey, body, signal, headers: extraHeaders } = {}) {
	const headers = { "content-type": "application/json", accept: body?.stream ? "text/event-stream" : "application/json", "user-agent": CLIENT_USER_AGENT, ...extraHeaders };
	if (typeof apiKey === "string" && apiKey.length > 0) headers.authorization = `Bearer ${apiKey}`;
	return fetch(`${v1Url(baseUrl)}/chat/completions`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
		signal
	});
}

/** Read a chat completion as plain JSON (non-streaming). */
export async function completeOnce({ baseUrl, apiKey, body, signal } = {}) {
	const response = await createChatCompletion({ baseUrl, apiKey, body: { ...body, stream: false }, signal });
	const text = await response.text();
	let parsed;
	try { parsed = JSON.parse(text); } catch { parsed = undefined; }
	if (!response.ok) {
		throw new Error(`FreeLLMAPI HTTP ${response.status}: ${summarizeError(parsed, text)}`);
	}
	if (!parsed || typeof parsed !== "object") throw new Error("FreeLLMAPI 返回了无法解析的响应");
	return parsed;
}

/** Extract the assistant text from a non-streaming completion payload. */
export function completionText(payload) {
	const message = payload?.choices?.[0]?.message;
	if (!message) return "";
	if (typeof message.content === "string") return message.content;
	if (Array.isArray(message.content)) {
		return message.content.map((part) => (typeof part === "string" ? part : typeof part?.text === "string" ? part.text : "")).join("");
	}
	return "";
}
