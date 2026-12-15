/**
 * Universal credential discovery.
 *
 * The plugin is a provider hub, not a wrapper for any one client. So discovery
 * does not look for "product X's auth file": it walks the conventional
 * credential roots, opens any JSON/JSONC/ENV-ish file whose name suggests
 * credentials, and asks the *content* whether it holds a vendor key. A sign-in
 * made by a CLI, a desktop app or a browser helper is found the same way,
 * because the shape of the secret is what identifies it — not the folder it
 * happened to land in.
 *
 * The only product-specific knowledge lives in `KEY_PATTERNS` / `ENV_PATTERNS`,
 * and both are about the *vendor*, never about the client that stored it.
 *
 * @module dsh-connect-freellmapi/discover
 */

import { readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import { credentialRoots } from "./paths.js";
import { canonicalId, vendorOf, VENDORS } from "./vendors.js";

/** Files whose name suggests a credential store, anywhere under a root. */
const CREDENTIAL_FILE = /(auth|credential|credentials|secret|token|keys?|config|settings|session|login|account)/i;

/** Extensions worth parsing. */
const PARSEABLE = new Set([".json", ".jsonc", ".env", ".txt", ".yaml", ".yml", ""]);

/** How deep below each root to look. */
const MAX_DEPTH = 3;

/** Never descend into these (large, irrelevant, or secret-material-dense). */
const SKIP_DIRS = new Set([
	"node_modules", ".git", "cache", "caches", "logs", "log", "tmp", "temp",
	"crashpad", "gpucache", "code cache", "blob_storage", "partitions",
	"extensions", "service worker", "local storage", "session storage"
]);

/** Key shapes that identify a vendor from the secret alone. */
const KEY_PATTERNS = [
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

/** Environment-style names that name a vendor directly. */
const ENV_PATTERNS = (() => {
	const list = [];
	for (const vendor of VENDORS) {
		for (const name of vendor.env ?? []) list.push({ vendor: vendor.id, name });
	}
	return list;
})();

/** Guess a vendor from the shape of a key, or "" when unrecognisable. */
export function vendorFromKey(key) {
	if (typeof key !== "string" || key.length < 12) return "";
	for (const pattern of KEY_PATTERNS) {
		if (pattern.test(key)) return pattern.vendor;
	}
	return "";
}

/** Guess a vendor from a variable/key name such as `DEEPSEEK_API_KEY`. */
export function vendorFromName(name) {
	if (typeof name !== "string") return "";
	const upper = name.toUpperCase();
	for (const pattern of ENV_PATTERNS) {
		if (upper === pattern.name || upper === pattern.name.replace(/_API_KEY$/, "")) return pattern.vendor;
	}
	// Looser: any known vendor id appearing in the name.
	const lower = name.toLowerCase();
	for (const vendor of VENDORS) {
		if (vendor.id.length < 4) continue;
		if (lower.includes(vendor.id)) return vendor.id;
		for (const alias of vendor.aliases ?? []) {
			if (alias.length >= 4 && lower.includes(alias)) return vendor.id;
		}
	}
	return "";
}

/** Whether a string looks like an API key worth reporting. */
function looksLikeKey(value) {
	if (typeof value !== "string") return false;
	const trimmed = value.trim();
	if (trimmed.length < 20 || trimmed.length > 512) return false;
	if (/\s/.test(trimmed)) return false;
	if (/^https?:\/\//i.test(trimmed)) return false;
	// Reject obvious non-secrets: paths, base64 images, plain words.
	if (/^[A-Za-z ]+$/.test(trimmed)) return false;
	return /^[A-Za-z0-9._\-:/+=]+$/.test(trimmed);
}

/** Strip JSONC comments and trailing commas so a config file can be read. */
function parseLoose(text) {
	try { return JSON.parse(text); } catch { /* fall through */ }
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
	// Trailing commas.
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

/** Walk an object and collect every plausible vendor key inside it. */
function harvestObject(node, path, out, depth = 0) {
	if (depth > 8 || node === null || typeof node !== "object") return;
	for (const [name, value] of Object.entries(node)) {
		const here = path.length === 0 ? name : `${path}.${name}`;
		if (typeof value === "string") {
			if (!looksLikeKey(value)) continue;
			const vendor = vendorFromName(name) || vendorFromName(here) || vendorFromKey(value);
			if (vendor.length === 0) continue;
			out.push({ vendor, key: value.trim(), where: here });
			continue;
		}
		if (typeof value === "object" && value !== null) harvestObject(value, here, out, depth + 1);
	}
}

/** Harvest `NAME=value` / `NAME: value` lines from a text file. */
function harvestLines(text, out) {
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (line.length === 0 || line.startsWith("#") || line.startsWith("//")) continue;
		const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]\s*['"]?([^'"\s]+)['"]?$/);
		if (match === null) continue;
		const [, name, value] = match;
		if (!looksLikeKey(value)) continue;
		const vendor = vendorFromName(name) || vendorFromKey(value);
		if (vendor.length === 0) continue;
		out.push({ vendor, key: value, where: name });
	}
}

/** Recursively collect candidate files under one root. */
async function collectFiles(root, found, depth = 0) {
	if (depth > MAX_DEPTH) return;
	let entries;
	try {
		entries = await readdir(root, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		const name = entry.name;
		const full = join(root, name);
		if (entry.isDirectory()) {
			if (SKIP_DIRS.has(name.toLowerCase())) continue;
			if (name.startsWith(".") && name !== ".config") {
				// Hidden dirs are usually caches; keep looking one level in only.
				if (depth >= 1) continue;
			}
			await collectFiles(full, found, depth + 1);
			continue;
		}
		if (!entry.isFile()) continue;
		if (!CREDENTIAL_FILE.test(name)) continue;
		if (!PARSEABLE.has(extname(name).toLowerCase())) continue;
		try {
			const info = await stat(full);
			if (info.size === 0 || info.size > 2_000_000) continue;
		} catch {
			continue;
		}
		found.push(full);
	}
}

/**
 * Discover vendor credentials already present on this machine.
 *
 * @param {object} [options]
 * @param {Array<string>} [options.roots] directories to scan
 * @param {Array<object>} [options.saved] providers already configured
 * @param {number} [options.maxFiles] cap on files opened
 * @returns {Promise<{entries: Array<object>, scanned: number, sources: Array<object>}>}
 */
export async function discoverCredentials({ roots, saved = [], maxFiles = 400 } = {}) {
	const searchRoots = Array.isArray(roots) && roots.length > 0 ? roots : credentialRoots();
	const files = [];
	for (const root of searchRoots) await collectFiles(root, files);

	// Environment variables first: cheapest and most explicit.
	const found = new Map();
	const put = (vendorId, key, source, detail) => {
		const canonical = canonicalId(vendorId);
		const vendor = vendorOf(canonical);
		if (vendor === undefined) return;
		if (found.has(canonical)) return;
		found.set(canonical, {
			id: canonical,
			name: vendor.name,
			baseUrl: vendor.baseUrl,
			apiKey: key,
			source,
			detail
		});
	};

	for (const vendor of VENDORS) {
		for (const name of vendor.env ?? []) {
			const value = process.env[name];
			if (!looksLikeKey(value)) continue;
			put(vendor.id, value.trim(), "env", name);
			break;
		}
	}

	// Then files. Only the first key per vendor is kept, so a stale copy in a
	// cache never overrides a live one.
	let scanned = 0;
	const perFile = [];
	for (const file of files.slice(0, maxFiles)) {
		scanned += 1;
		let text;
		try {
			text = await readFile(file, "utf8");
		} catch {
			continue;
		}
		const hits = [];
		const parsed = parseLoose(text);
		if (parsed !== undefined && typeof parsed === "object") harvestObject(parsed, "", hits);
		else harvestLines(text, hits);
		if (hits.length === 0) continue;
		perFile.push({ file, hits });
		for (const hit of hits) {
			put(hit.vendor, hit.key, "file", `${basename(file)} · ${hit.where}`);
		}
	}

	// Finally, what the user already configured here.
	for (const provider of saved) {
		const canonical = canonicalId(provider?.id ?? "");
		if (canonical.length === 0 || found.has(canonical)) continue;
		const vendor = vendorOf(canonical);
		found.set(canonical, {
			id: canonical,
			name: provider.name ?? vendor?.name ?? canonical,
			baseUrl: provider.baseUrl ?? vendor?.baseUrl ?? "",
			apiKey: typeof provider.apiKey === "string" ? provider.apiKey : "",
			source: "saved",
			detail: "已配置",
			alreadySaved: true
		});
	}

	return {
		entries: [...found.values()],
		scanned,
		sources: [
			{ id: "env", label: "环境变量" },
			{ id: "file", label: "本机凭据文件" },
			{ id: "saved", label: "已配置" }
		],
		files: perFile.map((entry) => entry.file)
	};
}
