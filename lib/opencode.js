/**
 * OpenCode integration.
 *
 * Reads OpenCode's credential store (`auth.json`) so the settings page can show
 * which providers are already signed in on this machine, and writes the
 * FreeLLMAPI endpoint into OpenCode's config (`opencode.json`) + credential
 * store the same way FreeLLMAPI's own `setup-opencode` generator does.
 *
 * @module dsh-connect-freellmapi/opencode
 */

import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { opencodeAuthPath, opencodeConfigDir, opencodeConfigPath } from "./paths.js";

/** Strip // and /* *\/ comments and trailing commas (JSONC) without a parser dependency. */
export function parseJsonc(text) {
	if (typeof text !== "string") return undefined;
	try { return JSON.parse(text); } catch { /* fall through to the lenient path */ }
	let out = "";
	let inString = false;
	let escaped = false;
	let i = 0;
	while (i < text.length) {
		const ch = text[i];
		const next = text[i + 1];
		if (inString) {
			out += ch;
			if (escaped) escaped = false;
			else if (ch === "\\") escaped = true;
			else if (ch === '"') inString = false;
			i += 1;
			continue;
		}
		if (ch === '"') { inString = true; out += ch; i += 1; continue; }
		if (ch === "/" && next === "/") {
			while (i < text.length && text[i] !== "\n") i += 1;
			continue;
		}
		if (ch === "/" && next === "*") {
			i += 2;
			while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i += 1;
			i += 2;
			continue;
		}
		out += ch;
		i += 1;
	}
	// Remove trailing commas before } or ] outside strings.
	let cleaned = "";
	inString = false;
	escaped = false;
	for (let k = 0; k < out.length; k += 1) {
		const ch = out[k];
		if (inString) {
			cleaned += ch;
			if (escaped) escaped = false;
			else if (ch === "\\") escaped = true;
			else if (ch === '"') inString = false;
			continue;
		}
		if (ch === '"') { inString = true; cleaned += ch; continue; }
		if (ch === ",") {
			let m = k + 1;
			while (m < out.length && /\s/.test(out[m])) m += 1;
			if (out[m] === "}" || out[m] === "]") continue;
		}
		cleaned += ch;
	}
	try { return JSON.parse(cleaned); } catch { return undefined; }
}

/** Read OpenCode's auth.json (never returns the secret values). */
export async function readOpencodeAuth() {
	const path = opencodeAuthPath();
	let text;
	try {
		text = await readFile(path, "utf8");
	} catch {
		return { path, found: false, providers: [] };
	}
	const parsed = parseJsonc(text);
	if (!parsed || typeof parsed !== "object") return { path, found: false, providers: [] };
	const providers = [];
	for (const [id, value] of Object.entries(parsed)) {
		if (!value || typeof value !== "object") continue;
		providers.push({
			id,
			type: typeof value.type === "string" ? value.type : "unknown",
			hasKey: typeof value.key === "string" && value.key.length > 0,
			hasOAuth: typeof value.access === "string" && value.access.length > 0,
			expires: Number(value.expires) > 0 ? Number(value.expires) : undefined
		});
	}
	return { path, found: true, providers };
}

/** Read the current OpenCode config for display (model + provider ids only). */
export async function readOpencodeConfig() {
	const path = opencodeConfigPath();
	let text;
	try {
		text = await readFile(path, "utf8");
	} catch {
		return { path, found: false, model: "", providers: [] };
	}
	const parsed = parseJsonc(text);
	if (!parsed || typeof parsed !== "object") return { path, found: false, model: "", providers: [] };
	return {
		path,
		found: true,
		model: typeof parsed.model === "string" ? parsed.model : "",
		providers: parsed.provider && typeof parsed.provider === "object" ? Object.keys(parsed.provider) : []
	};
}

/**
 * Write the FreeLLMAPI endpoint into OpenCode's config + auth.json, mirroring
 * FreeLLMAPI's `setup-opencode` generator (including the literal apiKey inside
 * provider.freellmapi.options, which OpenCode 2.4+ reads).
 */
export async function writeOpencodeConfig({ baseUrl, apiKey, models = [], defaultModel } = {}) {
	if (typeof apiKey !== "string" || apiKey.length === 0) {
		throw new Error("缺少 FreeLLMAPI 统一 API key，无法写入 OpenCode 配置");
	}
	const configPath = opencodeConfigPath();
	const authPath = opencodeAuthPath();
	const limitOutput = 8192;
	const modelEntries = {};
	const ordered = [...models];
	if (defaultModel && !ordered.includes(defaultModel)) ordered.unshift(defaultModel);
	else if (defaultModel) {
		const index = ordered.indexOf(defaultModel);
		if (index > 0) { ordered.splice(index, 1); ordered.unshift(defaultModel); }
	}
	for (const entry of ordered) {
		const id = typeof entry === "string" ? entry : entry.id;
		if (typeof id !== "string" || id.length === 0) continue;
		modelEntries[id] = {
			name: typeof entry === "object" && entry.name ? entry.name : id,
			limit: { context: (typeof entry === "object" && Number(entry.contextWindow)) > 0 ? Number(entry.contextWindow) : 128_000, output: limitOutput }
		};
	}
	if (Object.keys(modelEntries).length === 0) modelEntries.auto = { name: "Auto", limit: { context: 128_000, output: limitOutput } };

	let existing = {};
	try { existing = parseJsonc(await readFile(configPath, "utf8")) ?? {}; } catch { existing = {}; }
	const next = {
		...existing,
		$schema: existing.$schema ?? "https://opencode.ai/config.json",
		model: `freellmapi/${defaultModel ?? "auto"}`,
		provider: {
			...(existing.provider ?? {}),
			freellmapi: {
				npm: "@ai-sdk/openai-compatible",
				name: "FreeLLMAPI",
				options: { baseURL: baseUrl, apiKey },
				models: modelEntries
			}
		}
	};
	await mkdir(dirname(configPath), { recursive: true });
	await writeFile(configPath, `${JSON.stringify(next, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
	try { await chmod(configPath, 0o600); } catch { /* best effort on Windows */ }

	let auth = {};
	try { auth = parseJsonc(await readFile(authPath, "utf8")) ?? {}; } catch { auth = {}; }
	auth.freellmapi = { type: "api", key: apiKey };
	await mkdir(dirname(authPath), { recursive: true });
	await writeFile(authPath, `${JSON.stringify(auth, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
	try { await chmod(authPath, 0o600); } catch { /* best effort on Windows */ }

	return { ok: true, files: [configPath, authPath], model: next.model };
}

/** Config dir for diagnostics. */
export function opencodePaths() {
	return { configDir: opencodeConfigDir(), configPath: opencodeConfigPath(), authPath: opencodeAuthPath() };
}
