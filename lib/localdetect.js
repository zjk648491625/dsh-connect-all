/**
 * Local sign-in detection.
 *
 * The hub can already adopt vendor API keys from env vars and loose credential
 * files. But a large share of "I am logged in" on a Windows desktop lives in
 * the client apps and CLIs people actually use: WorkBuddy's desktop sign-in,
 * Trae's app storage, Qoder's saved PAT, Doubao Work's cookie jar, LobsterAI's
 * SQLite session, the GitHub CLI, Codex/Claude CLIs, the built-in engine's OAuth
 * credential files...
 *
 * This module answers one question for each source: which channels are signed
 * in on this machine right now (`client`, `cli`, `engine`, `web`, `env`,
 * `terminal`)? It never returns secret material — only states, counts, account
 * labels and expiry times. Everything is read-only.
 *
 * Each probe takes an explicit `{ home, env, platform, now }` context so tests
 * can build a fake machine without touching the real profile.
 *
 * @module dsh-connect-freellmapi/localdetect
 */

import { access, readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { CN_VARIANT, AI_VARIANT } from "./bridge/workbuddy/variants.js";
import { VENDORS } from "./vendors.js";
import { findTraeCredentials, tokenDaysLeft } from "./checkin/trae.js";
import { findDoubaoLogins } from "./checkin/browser-cookies.js";
import { run, which } from "./util/exec.js";

/** Human labels for the login channels. */
export const CHANNELS = {
	engine: { zh: "内置引擎（订阅 OAuth）", en: "Built-in engine (subscription OAuth)" },
	client: { zh: "桌面客户端", en: "Desktop client" },
	cli: { zh: "CLI / 终端登录", en: "CLI / terminal sign-in" },
	terminal: { zh: "终端工具", en: "Terminal tool" },
	web: { zh: "网页登录", en: "Web sign-in" },
	env: { zh: "环境变量", en: "Environment variable" },
	key: { zh: "API key", en: "API key" },
	unknown: { zh: "未知", en: "Unknown" }
};

/** Probe order / display order for the known local tools. */
export const LOCAL_SOURCE_IDS = [
	"workbuddy", "workbuddy-ai", "codex", "claude", "kimi", "xai", "meta",
	"antigravity", "devin", "opencode", "trae", "qoder", "doubao",
	"minimaxcode", "lobsterai", "chatglm", "quwork", "github", "gemini",
	"qwen", "cursor"
];

const ENGINE_PREFIXES = {
	codex: "codex-", kimi: "kimi-", xai: "xai-", meta: "meta-",
	claude: "claude-", antigravity: "antigravity-", devin: "devin-"
};

async function exists(path) {
	try { await access(path); return true; } catch { return false; }
}

async function readJson(path) {
	try { return JSON.parse(await readFile(path, "utf8")); } catch { return undefined; }
}

async function sizeOf(path) {
	try { return (await stat(path)).size; } catch { return -1; }
}

function isExpired(ms, now) {
	return typeof ms === "number" && Number.isFinite(ms) && ms > 0 && ms <= now;
}

/** Normalise an expiry that may be in seconds or milliseconds. */
function toMs(value) {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
	return value > 1e12 ? value : value * 1000;
}

function makeContext(options = {}) {
	const isolated = options.home !== undefined || process.env.DSH_CONNECT_LOCAL_HOME !== undefined;
	const home = options.home ?? process.env.DSH_CONNECT_LOCAL_HOME ?? homedir();
	const env = options.env ?? process.env;
	const platform = options.platform ?? process.platform;
	const now = options.now ?? Date.now();
	const dsh = env.DSH_HOME ?? join(home, ".dsh");
	// An isolated home must not fall through to this machine's real browser
	// profiles through the environment.
	const local = isolated ? join(home, "AppData", "Local") : (env.LOCALAPPDATA || join(home, "AppData", "Local"));
	const roaming = isolated ? join(home, "AppData", "Roaming") : (env.APPDATA || join(home, "AppData", "Roaming"));
	// Browser cookie databases and CLIs on the real machine are only probed for
	// the real profile: an isolated home must not pull in this machine's data.
	const browsers = options.browsers ?? (isolated
		? false
		: process.env.DSH_CONNECT_LOCAL_NO_BROWSERS !== "1");
	const commands = options.commands ?? (process.env.DSH_CONNECT_LOCAL_NO_COMMANDS !== "1");
	return { home, env, platform, now, dsh, local, roaming, browsers, commands };
}

/** A channel record. State: logged-in | available | signed-out | absent. */
function channel(id, label, state, detail, extra = {}) {
	return { channel: id, label, state, detail, ...extra };
}

const loggedIn = (extra) => ["logged-in", extra];

/** Build the final entry for one source id from collected channels. */
function finish(id, name, channels, extra = {}) {
	const active = channels.filter((c) => c.state === "logged-in");
	const details = active.map((c) => c.detail).filter(Boolean);
	return {
		id,
		name,
		preset: extra.preset === true,
		loggedIn: active.length > 0,
		channels,
		detail: active.length > 0 ? details.join("；") : (extra.signedOutDetail ?? "本机未检测到登录"),
		...(extra.note ? { note: extra.note } : {})
	};
}

// --------------------------------------------------------------- probes

/** Environment variables that are already set (any vendor). */
function probeEnv(ctx) {
	const out = [];
	for (const vendor of VENDORS) {
		for (const name of vendor.env ?? []) {
			const value = ctx.env[name];
			if (typeof value === "string" && value.trim().length >= 12) {
				out.push({
					id: vendor.id, name: vendor.name,
					channel: channel("env", "环境变量", "logged-in", name, { variable: name })
				});
				break;
			}
		}
	}
	// CLI-specific env vars that have no vendor entry.
	if (typeof ctx.env.GH_TOKEN === "string" && ctx.env.GH_TOKEN.trim().length >= 10) {
		out.push({ id: "github", name: "GitHub CLI", channel: channel("env", "环境变量", "logged-in", "GH_TOKEN") });
	}
	if (typeof ctx.env.GITHUB_TOKEN === "string" && ctx.env.GITHUB_TOKEN.trim().length >= 10) {
		out.push({ id: "github", name: "GitHub CLI", channel: channel("env", "环境变量", "logged-in", "GITHUB_TOKEN") });
	}
	if (typeof ctx.env.ANTHROPIC_API_KEY === "string" && ctx.env.ANTHROPIC_API_KEY.trim().length >= 12) {
		out.push({ id: "claude", name: "Claude", channel: channel("env", "环境变量", "logged-in", "ANTHROPIC_API_KEY") });
	}
	if (typeof ctx.env.OPENAI_API_KEY === "string" && ctx.env.OPENAI_API_KEY.trim().length >= 12) {
		out.push({ id: "codex", name: "Codex (ChatGPT)", channel: channel("env", "环境变量", "logged-in", "OPENAI_API_KEY") });
	}
	return out;
}

/** OAuth credential files the bundled CLIProxyAPI engine writes. */
async function probeEngine(ctx) {
	const dir = join(ctx.dsh, "state", "dsh-connect-freellmapi", "engine", "auth");
	let names = [];
	try {
		names = (await readdir(dir)).filter((name) => name.endsWith(".json"));
	} catch {
		return [];
	}
	const out = [];
	for (const [id, prefix] of Object.entries(ENGINE_PREFIXES)) {
		const mine = names.filter((name) => name.startsWith(prefix));
		if (mine.length === 0) continue;
		const source = (VENDORS.find((vendor) => vendor.id === id)?.name) ?? id;
		out.push({
			id, name: source,
			channel: channel("engine", "内置引擎（订阅 OAuth）", "logged-in",
				mine.length === 1 ? mine[0].replace(prefix, "").replace(/\.json$/, "") : `${mine.length} 个账号`)
		});
	}
	return out;
}

/** WorkBuddy desktop sign-in, from the dsh-connect-workbuddy vault or own files. */
async function probeWorkbuddy(ctx) {
	const out = [];
	const variants = [
		{ id: "workbuddy", variant: CN_VARIANT, name: "WorkBuddy" },
		{ id: "workbuddy-ai", variant: AI_VARIANT, name: "WorkBuddy AI" }
	];
	for (const { id, variant, name } of variants) {
		const channels = [];
		// 1. dsh-connect-workbuddy vault (plaintext tokens, keyed by account id).
		const region = variant.region === "cn" ? "cn" : "global";
		const vaultDir = join(ctx.dsh, "workbuddy-vault", region);
		let vaultFiles = [];
		try { vaultFiles = (await readdir(vaultDir)).filter((n) => n.endsWith(".json")); } catch { /* absent */ }
		let vaultLive = 0;
		let vaultLabel = "";
		for (const file of vaultFiles) {
			const doc = await readJson(join(vaultDir, file));
			const auth = doc?.auth ?? {};
			const token = typeof auth.accessToken === "string" ? auth.accessToken : "";
			if (token.length < 20) continue;
			const exp = toMs(auth.expiresAt);
			if (isExpired(exp, ctx.now)) continue;
			vaultLive += 1;
			if (!vaultLabel && typeof doc?.account?.nickname === "string" && doc.account.nickname) vaultLabel = doc.account.nickname;
		}
		if (vaultLive > 0) {
			channels.push(channel("client", "桌面客户端", "logged-in",
				`${vaultLabel || "WorkBuddy 账号"}${vaultLive > 1 ? ` 等 ${vaultLive} 个账号` : ""}`));
		}
		// 2. Plugin-owned bridge copy in the dsh-model data dir.
		const ownFile = join(ctx.dsh, "dsh-model", "workbuddy", variant.ownFilename);
		const own = await readJson(ownFile);
		const ownToken = typeof own?.auth?.accessToken === "string" ? own.auth.accessToken : "";
		if (ownToken.length >= 20 && !isExpired(toMs(own?.auth?.expiresAt), ctx.now)) {
			channels.push(channel("client", "桌面客户端", "logged-in", "插件自有登录副本"));
		}
		// 3. Desktop app auth file present (may be encrypted; presence = installed).
		const candidates = ctx.platform === "win32"
			? [
				join(ctx.local, "CodeBuddyExtension", "Data", "Public", "auth", variant.desktopFilename),
				join(ctx.roaming, "CodeBuddyExtension", "Data", "Public", "auth", variant.desktopFilename)
			]
			: [join(ctx.home, ".workbuddy", "auth", variant.desktopFilename)];
		let desktopPresent = false;
		for (const file of candidates) {
			if ((await sizeOf(file)) > 0) { desktopPresent = true; break; }
		}
		if (channels.length === 0) {
			channels.push(channel("client", "桌面客户端", desktopPresent ? "available" : "absent",
				desktopPresent ? "检测到客户端登录文件（加密）" : "未发现客户端登录"));
		}
		out.push({ id, name, channels });
	}
	return out;
}

/** Trae: dsh-connect-trae own files, desktop app storage, CLI tokens. */
async function probeTrae(ctx) {
	const channels = [];
	let names = [];
	try { names = (await readdir(ctx.dsh)).filter((n) => /^\.trae-auth\.[a-z]+\.json$/.test(n)); } catch { /* absent */ }
	let live = 0;
	let labels = [];
	for (const file of names) {
		const doc = await readJson(join(ctx.dsh, file));
		const list = Array.isArray(doc?.credentials) ? doc.credentials : (doc?.credential ? [doc.credential] : []);
		for (const cred of list) {
			const token = typeof cred?.accessToken === "string" ? cred.accessToken : "";
			if (token.length < 20) continue;
			const exp = toMs(cred?.expiresAtMs);
			if (isExpired(exp, ctx.now)) continue;
			live += 1;
			const label = typeof cred?.accountName === "string" && cred.accountName ? cred.accountName : file.replace(/^\.trae-auth\./, "").replace(/\.json$/, "");
			if (!labels.includes(label)) labels.push(label);
		}
	}
	if (live > 0) {
		channels.push(channel("client", "桌面客户端", "logged-in", `Trae 连接器登录${labels.length ? `（${labels.join("、")}）` : ""}`));
	}
	// Desktop app storage and CLI (read-only; the check-in module knows how).
	// These helpers read the real machine's AppData, so only run them for the
	// real profile (a test with an isolated home must not pick up a real login).
	const realProfile = ctx.home === homedir() && ctx.env === process.env;
	if (realProfile) {
		try {
			const found = await findTraeCredentials(ctx.home);
			for (const cred of found) {
				const desktop = !String(cred.source ?? "").includes("CLI") && !String(cred.source ?? "").startsWith("~");
				const expired = (tokenDaysLeft(cred.token, ctx.now) ?? 0) < 0;
				if (expired) continue;
				if (desktop) {
					channels.push(channel("client", "桌面客户端", "logged-in", `Trae 桌面端（${cred.source}）`));
				} else {
					channels.push(channel("cli", "CLI / 终端登录", "logged-in", `Trae ${cred.source ?? "CLI"}`));
				}
			}
		} catch { /* detection must never throw */ }
	}
	if (channels.length === 0) {
		const app = join(ctx.roaming, "Trae CN");
		channels.push(channel("client", "桌面客户端", (await exists(app)) ? "available" : "absent",
			(await exists(app)) ? "Trae 客户端已安装" : "未检测到 Trae 登录"));
	}
	return [{ id: "trae", name: "Trae", channels }];
}

/** Qoder: saved personal access tokens written by the (old) Qoder connector. */
async function probeQoder(ctx) {
	const channels = [];
	let files = [];
	try { files = (await readdir(ctx.dsh)).filter((n) => /^\.qoder-accounts\.\w+\.json$/.test(n)); } catch { /* absent */ }
	let accounts = 0;
	let names = [];
	for (const file of files) {
		const doc = await readJson(join(ctx.dsh, file));
		for (const acct of Array.isArray(doc?.accounts) ? doc.accounts : []) {
			if (typeof acct?.pat === "string" && acct.pat.trim().length >= 20) {
				accounts += 1;
				if (typeof acct.accountName === "string" && acct.accountName) names.push(acct.accountName);
			}
		}
	}
	if (accounts > 0) {
		channels.push(channel("client", "桌面客户端", "logged-in",
			`Qoder 登录已保存${names.length ? `（${names.join("、")}）` : ""}，共 ${accounts} 个账号`));
	}
	const app = join(ctx.roaming, "com.qodercn.app.stable");
	const installed = await exists(app);
	channels.push(channel("client", "桌面客户端", installed ? "available" : "absent",
		installed ? "Qoder 客户端已安装" : "未检测到 Qoder 登录"));
	return [{ id: "qoder", name: "Qoder", channels, note: "Qoder 用于每日积分签到，不接入对话模型" }];
}

/** Doubao / Doubao Work (DoubaoWork) cookie sessions. */
async function probeDoubao(ctx) {
	const channels = [];
	const sealed = join(ctx.dsh, "doubao-credentials-browser.dpapi");
	const sealedSize = await sizeOf(sealed);
	if (sealedSize > 0) {
		const size = sealedSize >= 1024 ? `${Math.round(sealedSize / 1024)} KB` : `${sealedSize} 字节`;
		channels.push(channel("client", "桌面客户端", "logged-in",
			`豆包浏览器会话已保存（${size}，dsh-connect-doubao）`));
	}
	try {
		if (ctx.browsers) {
			const logins = await findDoubaoLogins(ctx.home, ctx.platform, ctx.now);
			if (logins.length > 0) {
				const unique = [...new Set(logins.map((l) => l.label))];
				channels.push(channel("web", "网页登录", "logged-in", `浏览器 / 豆包工作已登录：${unique.join("、")}`));
			}
		}
	} catch { /* reading cookie DBs is best effort */ }
	// App installed?
	let appPresent = false;
	if (ctx.platform === "win32") {
		for (const candidate of [join(ctx.local, "DoubaoWork"), join(ctx.roaming, "DoubaoWork"), join(ctx.local, "Doubao")]) {
			if (await exists(candidate)) { appPresent = true; break; }
		}
	} else if (ctx.platform === "darwin") {
		for (const candidate of [join(ctx.home, "Library", "Application Support", "DoubaoWork"), join(ctx.home, "Library", "Application Support", "Doubao")]) {
			if (await exists(candidate)) { appPresent = true; break; }
		}
	}
	channels.push(channel("client", "桌面客户端", appPresent ? "available" : "absent",
		appPresent ? "豆包电脑版 / 豆包工作已安装" : "未发现豆包电脑版"));
	if (channels.length === 0 || channels.every((c) => c.state !== "logged-in")) {
		return [{ id: "doubao", name: "豆包 / 豆包工作（DoubaoWork）", channels, note: "豆包用于签到与积分；不接入对话模型" }];
	}
	return [{ id: "doubao", name: "豆包 / 豆包工作（DoubaoWork）", channels, note: "豆包用于签到与积分；不接入对话模型" }];
}

/** MiniMax Code: own auth file plus desktop OAuth (no decryption needed). */
async function probeMinimaxCode(ctx) {
	const channels = [];
	const own = await readJson(join(ctx.dsh, ".minimaxcode-auth.json"));
	const exp = toMs(own?.expiresAtMs);
	if (typeof own?.accessToken === "string" && own.accessToken.length >= 20 && !isExpired(exp, ctx.now)) {
		channels.push(channel("client", "桌面客户端", "logged-in", "MiniMax Code 登录已保存"));
	}
	const legacy = await readJson(join(ctx.home, ".minimax", "local-runtime.auth.json"));
	if (typeof legacy?.auth?.accessToken === "string" && legacy.auth.accessToken.length >= 20) {
		channels.push(channel("client", "桌面客户端", "logged-in", "MiniMax 桌面客户端已登录"));
	}
	if (channels.length === 0) {
		channels.push(channel("client", "桌面客户端", "absent", "未检测到 MiniMax Code 登录"));
	}
	return [{ id: "minimaxcode", name: "MiniMax Code", channels }];
}

/** Read one row out of an SQLite DB (read-only, node:sqlite). */
async function sqliteGet(file, sql, args = []) {
	if (!(await exists(file))) return undefined;
	try {
		const { DatabaseSync } = await import("node:sqlite");
		const db = new DatabaseSync(file, { readOnly: true });
		try {
			return db.prepare(sql).get(...args);
		} finally {
			try { db.close(); } catch { /* ignore */ }
		}
	} catch {
		return undefined;
	}
}

/** LobsterAI: the signed-in account lives in the client's SQLite kv table. */
async function probeLobsterAi(ctx) {
	const channels = [];
	const dbFile = join(ctx.roaming, "LobsterAI", "lobsterai.sqlite");
	const row = await sqliteGet(dbFile, "SELECT value FROM kv WHERE key = 'auth_tokens'");
	let parsed;
	try { parsed = typeof row?.value === "string" ? JSON.parse(row.value) : undefined; } catch { parsed = undefined; }
	const token = typeof parsed?.accessToken === "string" ? parsed.accessToken : "";
	if (token.length >= 20) {
		channels.push(channel("client", "桌面客户端", "logged-in", "LobsterAI 客户端已登录"));
	} else {
		const installed = await exists(dbFile);
		channels.push(channel("client", "桌面客户端", installed ? "available" : "absent",
			installed ? "LobsterAI 客户端已安装，未检测到登录" : "未检测到 LobsterAI 登录"));
	}
	return [{ id: "lobsterai", name: "LobsterAI", channels }];
}

/** ChatGLM (智谱清言): token cache or Thunderbird-style cookie store in the client. */
async function probeChatglm(ctx) {
	const channels = [];
	const cache = await readJson(join(ctx.dsh, "state", "dsh-connect-chatglm", "token.json"));
	if (typeof cache?.access === "string" && cache.access.length >= 20) {
		channels.push(channel("client", "桌面客户端", "logged-in", "智谱清言登录已保存"));
	} else {
		const app = join(ctx.roaming, "chatglm");
		const cookie = join(app, "Network", "Cookies");
		if (await exists(cookie)) {
			channels.push(channel("client", "桌面客户端", "available", "智谱清言客户端已安装（读取 Cookie 库）"));
		} else if (await exists(app)) {
			channels.push(channel("client", "桌面客户端", "available", "智谱清言客户端已安装"));
		}
	}
	if (channels.length === 0) channels.push(channel("client", "桌面客户端", "absent", "未检测到智谱清言登录"));
	return [{ id: "chatglm", name: "智谱清言", channels }];
}

/** QuWork: the client's auth_session SQLite row holds the chat token. */
async function probeQuWork(ctx) {
	const channels = [];
	const dbFile = join(ctx.roaming, "qurwork-desktop", "qurwork-desktop.sqlite");
	const row = await sqliteGet(dbFile, "select session_json from auth_session order by id limit 1");
	let session;
	try { session = typeof row?.session_json === "string" ? JSON.parse(row.session_json) : undefined; } catch { session = undefined; }
	const token = typeof session?.llmToken === "string" ? session.llmToken : "";
	if (token.length >= 20) {
		const name = session?.user?.display_name ?? session?.user?.username;
		channels.push(channel("client", "桌面客户端", "logged-in", `QuWork 客户端已登录${name ? `（${name}）` : ""}`));
	} else {
		const installed = await exists(dbFile);
		channels.push(channel("client", "桌面客户端", installed ? "available" : "absent",
			installed ? "QuWork 客户端已安装，未检测到登录" : "未检测到 QuWork 登录"));
	}
	return [{ id: "quwork", name: "QuWork", channels }];
}

/** OpenCode CLI / VS Code extension auth store. */
async function probeOpencode(ctx) {
	const channels = [];
	const candidates = ctx.platform === "win32"
		? [join(ctx.local, "opencode", "auth.json"), join(ctx.home, ".local", "share", "opencode", "auth.json")]
		: [join(ctx.home, ".local", "share", "opencode", "auth.json")];
	let logins = [];
	for (const file of candidates) {
		const doc = await readJson(file);
		if (doc && typeof doc === "object") {
			logins = Object.keys(doc).filter((key) => {
				const entry = doc[key];
				return entry && (typeof entry.key === "string" || typeof entry.access === "string" || typeof entry.refresh === "string");
			});
			if (logins.length > 0) break;
		}
	}
	if (logins.length > 0) {
		channels.push(channel("cli", "CLI / 终端登录", "logged-in", `OpenCode 已登录：${logins.join("、")}`));
	}
	const bin = ctx.commands ? await which("opencode") : null;
	if (bin) channels.push(channel("cli", "CLI / 终端登录", logins.length > 0 ? "logged-in" : "available", "opencode 命令行已安装"));
	if (channels.length === 0) channels.push(channel("cli", "CLI / 终端登录", "absent", "未检测到 OpenCode 登录"));
	return [{ id: "opencode", name: "OpenCode", channels }];
}

/** GitHub CLI: the token lives in the OS credential store; ask gh. */
async function probeGithub(ctx) {
	const channels = [];
	const bin = ctx.commands ? await which("gh") : null;
	if (bin) {
		const token = await run(bin, ["auth", "token"], { timeoutMs: 8_000 });
		if (token.code === 0 && token.stdout.trim().length >= 10) {
			channels.push(channel("terminal", "终端工具", "logged-in", "gh 已登录"));
		}
		if (!channels.some((c) => c.state === "logged-in")) {
			const status = await run(bin, ["auth", "status"], { timeoutMs: 8_000 });
			channels.push(channel("terminal", "终端工具", status.code === 0 ? "logged-in" : "available",
				status.code === 0 ? "gh 已登录" : "gh 已安装，未登录"));
		}
	} else {
		const hosts = ctx.platform === "win32"
			? join(ctx.roaming, "GitHub CLI", "hosts.yml")
			: join(ctx.home, ".config", "gh", "hosts.yml");
		const text = await readFile(hosts, "utf8").catch(() => "");
		if (/oauth_token\s*:/.test(text)) {
			channels.push(channel("terminal", "终端工具", "logged-in", "GitHub CLI hosts.yml 已登录"));
		}
	}
	if (channels.length === 0) channels.push(channel("terminal", "终端工具", "absent", "未检测到 GitHub CLI 登录"));
	return [{ id: "github", name: "GitHub CLI / Copilot", channels }];
}

/** Terminal CLIs with well-known login files. */
async function probeCliTools(ctx) {
	const out = [];
	const tools = [
		{
			id: "codex", name: "Codex CLI",
			files: [join(ctx.home, ".codex", "auth.json")],
			looksLoggedIn: (doc) => !!doc && (typeof doc?.tokens?.access_token === "string" || typeof doc?.OPENAI_API_KEY === "string" || typeof doc?.api_key === "string"),
			bin: "codex"
		},
		{
			id: "claude", name: "Claude Code CLI",
			files: [join(ctx.home, ".claude", ".credentials.json"), join(ctx.home, ".claude.json")],
			looksLoggedIn: (doc) => !!doc && (
				typeof doc?.claudeAiOauth?.accessToken === "string" ||
				typeof doc?.primaryApiKey === "string" ||
				typeof doc?.oauthAccount?.accountUuid === "string"
			),
			bin: "claude"
		},
		{
			id: "gemini", name: "Gemini CLI",
			files: [join(ctx.home, ".gemini", "oauth_creds.json")],
			looksLoggedIn: (doc) => typeof doc?.access_token === "string" || typeof doc?.refresh_token === "string",
			bin: "gemini"
		},
		{
			id: "qwen", name: "Qwen Code CLI",
			files: [join(ctx.home, ".qwen", "oauth_creds.json")],
			looksLoggedIn: (doc) => typeof doc?.access_token === "string" || typeof doc?.refresh_token === "string",
			bin: "qwen"
		},
		{
			id: "kimi", name: "Kimi CLI",
			files: [join(ctx.home, ".kimi", "config.json"), join(ctx.home, ".kimi-code", "config.json")],
			looksLoggedIn: (doc) => !!doc && (typeof doc?.token === "string" || typeof doc?.access_token === "string" || typeof doc?.api_key === "string"),
			bin: "kimi"
		}
	];
	for (const tool of tools) {
		const channels = [];
		let found = false;
		for (const file of tool.files) {
			const doc = await readJson(file);
			if (tool.looksLoggedIn(doc)) {
				channels.push(channel("cli", "CLI / 终端登录", "logged-in", `${tool.name} 已登录`));
				found = true;
				break;
			}
		}
		const bin = ctx.commands ? await which(tool.bin) : null;
		if (bin && !found) {
			channels.push(channel("cli", "CLI / 终端登录", "available", `${tool.bin} 命令行已安装，未检测到登录`));
		}
		if (channels.length === 0) continue;
		out.push({ id: tool.id, name: tool.name, channels });
	}
	return out;
}

const PROBES = [
	probeEnv, probeEngine, probeWorkbuddy, probeTrae, probeQoder, probeDoubao,
	probeMinimaxCode, probeLobsterAi, probeChatglm, probeQuWork, probeOpencode,
	probeGithub, probeCliTools
];

/**
 * Detect which sources are signed in on this machine.
 *
 * @param {object} [options]
 * @param {string} [options.home] user home override
 * @param {object} [options.env] environment override
 * @param {string} [options.platform] `process.platform` override
 * @param {number} [options.now] timestamp override
 * @param {Array<string>} [options.ids] restrict to these source ids
 * @param {boolean} [options.noBrowsers] skip reading browser cookie databases
 * @returns {Promise<Array<object>>} one entry per source, in `LOCAL_SOURCE_IDS` order
 */
export async function detectLocal(options = {}) {
	const ctx = makeContext(options);
	const wanted = Array.isArray(options.ids) && options.ids.length > 0
		? new Set(options.ids.map((id) => String(id).toLowerCase()))
		: null;
	const byId = new Map();
	const names = new Map();
	const add = (item) => {
		const id = item.id;
		if (wanted !== null && !wanted.has(id)) return;
		if (!byId.has(id)) { byId.set(id, []); names.set(id, item.name); }
		if (item.channel) byId.get(id).push(item.channel);
		if (item.channels) for (const c of item.channels) byId.get(id).push(c);
		if (!names.get(id) && item.name) names.set(id, item.name);
	};
	for (const probe of PROBES) {
		let items = [];
		try { items = await probe(ctx); } catch { items = []; }
		for (const item of items) add(item);
	}
	const order = new Map(LOCAL_SOURCE_IDS.map((id, index) => [id, index]));
	const entries = [...byId.entries()].map(([id, channels]) => {
		// Deduplicate channels of identical (channel, state, detail).
		const seen = new Set();
		const unique = channels.filter((c) => {
			const key = `${c.channel}|${c.state}|${c.detail ?? ""}`;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});
		const preset = VENDORS.some((vendor) => vendor.id === id);
		return finish(id, names.get(id) ?? id, unique, { preset });
	}).sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
	return entries;
}

/** One-line summary for a detect result, for action messages. */
export function summarizeLocal(entries) {
	const signed = entries.filter((entry) => entry.loggedIn);
	return {
		count: entries.length,
		signedIn: signed.length,
		text: signed.length > 0
			? `${signed.length} 个接入方已登录：${signed.map((entry) => entry.name).join("、")}`
			: "没有检测到本机已登录的接入方"
	};
}
