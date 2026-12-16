/**
 * LobsterAI daily check-in.
 *
 * Reads the signed-in account from the LobsterAI desktop client's SQLite key/
 * value table (read-only), refreshes an expired access token through the same
 * endpoint the first-party client uses, and then claims the daily check-in:
 *
 *   GET  /api/client-activities/slot
 *   GET  /api/client-activities/{code}/context?configRevision=...
 *   POST /api/client-activities/{code}/actions/check_in
 *
 * The refreshed token is cached under this plugin's state directory (never
 * written back into the client's database). `fetch` and the clock are
 * injectable so the module can be unit-tested without a network.
 *
 * @module dsh-connect-all/checkin/lobsterai
 */

import { randomUUID } from "node:crypto";
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/** Official LobsterAI server (overridable through the same env var the client plugin uses). */
export const LOBSTER_SERVER_BASE_URL = "https://lobsterai-server.youdao.com";
/** Client version advertised when the local loopback state cannot be read. */
export const LOBSTER_FALLBACK_CLIENT_VERSION = "2026.10.30";
/** Capability flags the server expects from a first-party client. */
export const LOBSTER_CLIENT_CAPABILITIES = "virtual-models-v1,kimi-k3-agentic-v1,thinking-level-control-v1";
/** Placement the desktop client uses when asking for the activity slot. */
export const LOBSTER_CHECKIN_PLACEMENT = "desktop_sidebar";
/** Activity code used when the slot cannot name one. */
export const LOBSTER_FALLBACK_ACTIVITY = "daily-check-in-evergreen-prod-20260814";
/** Refresh failures that mean the account has to sign in again. */
export const LOBSTER_TERMINAL_REFRESH_CODES = new Set([40100, 40101, 41602]);
/** Refresh an access token this long before it actually expires. */
export const LOBSTER_REFRESH_WINDOW_MS = 60_000;

const TIMEOUT_MS = 20_000;
const CACHE_FILE = "lobsterai-token.json";
const KV_KEYS = ["auth_tokens", "auth_user", "installation_uuid", "keyfrom.attribution.v1"];

/** Raised when LobsterAI's sign-in is missing, expired or rejected. */
export class LobsterAuthError extends Error {
	constructor(message) {
		super(message);
		this.name = "LobsterAuthError";
	}
}

export function defaultLobsterBaseUrl(env = process.env) {
	const configured = env.LOBSTERAI_SERVER_BASE_URL;
	return typeof configured === "string" && configured.trim().length > 0
		? configured.trim()
		: LOBSTER_SERVER_BASE_URL;
}

const normalizeBaseUrl = (value) => String(value).replace(/\/+$/, "");

/** Decode a JWT payload without verifying it — only the expiry claims are needed. */
export function decodeToken(token) {
	if (typeof token !== "string") return undefined;
	const parts = token.split(".");
	if (parts.length < 2) return undefined;
	try {
		const parsed = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
		return typeof parsed === "object" && parsed !== null ? parsed : undefined;
	} catch {
		return undefined;
	}
}

/** Absolute token expiry in milliseconds since the epoch, or undefined. */
export function tokenExpiry(token) {
	const claims = decodeToken(token);
	return claims && typeof claims.exp === "number" ? claims.exp * 1000 : undefined;
}

/** The body the refresh endpoint expects. */
export function buildRefreshBody(input) {
	return {
		refreshToken: input.refreshToken,
		firstKeyfrom: input.firstKeyfrom,
		latestKeyfrom: input.latestKeyfrom,
		uuid: input.uuid,
		userId: input.userId,
		version: input.version
	};
}

/** The client version reported by the local LobsterAI installation, if readable. */
export async function readClientVersion(loopbackPath) {
	if (typeof loopbackPath !== "string" || loopbackPath.length === 0) return LOBSTER_FALLBACK_CLIENT_VERSION;
	try {
		const parsed = JSON.parse(await readFile(loopbackPath, "utf8"));
		if (typeof parsed?.appVersion === "string" && parsed.appVersion.length > 0) return parsed.appVersion;
	} catch {
		// The loopback state only exists while the client has run at least once.
	}
	return LOBSTER_FALLBACK_CLIENT_VERSION;
}

function parseStored(value) {
	if (typeof value !== "string") return value;
	try {
		return JSON.parse(value);
	} catch {
		return value;
	}
}

/** Read keys out of the client's `kv` table (read-only). */
export async function readLobsterState({ dbPath, keys = KV_KEYS } = {}) {
	if (typeof dbPath !== "string" || dbPath.length === 0) throw new Error("缺少 LobsterAI 数据库路径");
	try {
		await access(dbPath);
	} catch {
		throw new Error("未找到 LobsterAI 客户端数据，请先安装并登录 LobsterAI");
	}
	let DatabaseSync;
	try {
		({ DatabaseSync } = await import("node:sqlite"));
	} catch {
		throw new Error("当前 Node 运行时不支持 node:sqlite，无法读取 LobsterAI 登录态");
	}
	let db;
	try {
		db = new DatabaseSync(dbPath, { readOnly: true });
	} catch (error) {
		throw new Error(`无法打开 LobsterAI 数据库：${error instanceof Error ? error.message : String(error)}`);
	}
	try {
		const statement = db.prepare("SELECT key, value FROM kv WHERE key = ?");
		const result = {};
		for (const key of keys) {
			const row = statement.get(key);
			if (row === undefined) continue;
			result[key] = parseStored(row.value);
		}
		return result;
	} finally {
		try {
			db.close();
		} catch {
			// A close failure must not hide the real error.
		}
	}
}

/** Read the signed-in LobsterAI account from the client database. */
export async function readLobsterAccount({ dbPath, loopbackPath } = {}) {
	const state = await readLobsterState({ dbPath });
	const tokens = state.auth_tokens ?? {};
	const user = state.auth_user ?? {};
	const keyfrom = state["keyfrom.attribution.v1"] ?? {};
	const accessToken = typeof tokens.accessToken === "string" && tokens.accessToken.length > 0 ? tokens.accessToken : undefined;
	const refreshToken = typeof tokens.refreshToken === "string" && tokens.refreshToken.length > 0 ? tokens.refreshToken : undefined;
	if (!accessToken && !refreshToken) {
		throw new Error("LobsterAI 客户端未登录，请先在 LobsterAI 中登录");
	}
	return {
		accessToken,
		refreshToken,
		userId: typeof user.id === "number" ? user.id : undefined,
		nickname: typeof user.nickname === "string" && user.nickname.length > 0 ? user.nickname : undefined,
		uuid: typeof state.installation_uuid === "string" ? state.installation_uuid : undefined,
		firstKeyfrom: typeof keyfrom.firstKeyfrom === "string" ? keyfrom.firstKeyfrom : "official",
		latestKeyfrom: typeof keyfrom.latestKeyfrom === "string" ? keyfrom.latestKeyfrom : "official",
		clientVersion: await readClientVersion(loopbackPath)
	};
}

async function readTokenCache(stateHome) {
	if (typeof stateHome !== "string" || stateHome.length === 0) return undefined;
	try {
		const parsed = JSON.parse(await readFile(join(stateHome, CACHE_FILE), "utf8"));
		return parsed && typeof parsed === "object" ? parsed : undefined;
	} catch {
		return undefined;
	}
}

async function writeTokenCache(stateHome, data) {
	if (typeof stateHome !== "string" || stateHome.length === 0) return;
	const file = join(stateHome, CACHE_FILE);
	const temporary = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
	try {
		await mkdir(dirname(file), { recursive: true });
		await writeFile(temporary, `${JSON.stringify(data, undefined, "\t")}\n`, "utf8");
		await rename(temporary, file);
	} catch {
		// A read-only home must not break check-in; the next run simply refreshes again.
		await rm(temporary, { force: true }).catch(() => {});
	}
}

/** Exchange the refresh token for a fresh access token. */
export async function refreshAccessToken(input) {
	const fetchImpl = input.fetch ?? globalThis.fetch;
	const baseUrl = normalizeBaseUrl(input.baseUrl ?? defaultLobsterBaseUrl());
	let response;
	try {
		response = await fetchImpl(`${baseUrl}/api/auth/refresh`, {
			method: "POST",
			headers: { "content-type": "application/json", accept: "application/json" },
			body: JSON.stringify(buildRefreshBody(input)),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		throw new Error(`连不上 LobsterAI（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	let text;
	try {
		text = await response.text();
	} catch (error) {
		throw new Error(`连不上 LobsterAI（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	if (!response.ok) {
		if (response.status === 401 || response.status === 403) {
			throw new LobsterAuthError(`LobsterAI 登录已失效（HTTP ${response.status}），请在 LobsterAI 客户端重新登录`);
		}
		throw new Error(`刷新 LobsterAI 登录态失败：HTTP ${response.status}`);
	}
	let payload;
	try {
		payload = text.length > 0 ? JSON.parse(text) : {};
	} catch {
		throw new Error("刷新 LobsterAI 登录态失败：服务端返回了无法解析的内容");
	}
	const code = typeof payload?.code === "number" ? payload.code : 0;
	if (code !== 0) {
		if (LOBSTER_TERMINAL_REFRESH_CODES.has(code)) {
			throw new LobsterAuthError(`LobsterAI 登录态已失效（错误码 ${code}），请在 LobsterAI 客户端重新登录`);
		}
		throw new Error(`刷新 LobsterAI 登录态失败（错误码 ${code}）`);
	}
	const data = payload?.data ?? {};
	if (typeof data.accessToken !== "string" || data.accessToken.length === 0) {
		throw new Error("刷新 LobsterAI 登录态失败：服务端未返回新的访问令牌");
	}
	return {
		accessToken: data.accessToken,
		refreshToken: typeof data.refreshToken === "string" ? data.refreshToken : undefined
	};
}

/** Resolve a usable access token, refreshing (and caching) only when needed. */
async function resolveAccessToken(account, options) {
	const now = options.now ?? Date.now();
	const fetchImpl = options.fetch ?? globalThis.fetch;
	const stateHome = options.stateHome;
	const baseUrl = normalizeBaseUrl(options.baseUrl ?? defaultLobsterBaseUrl(options.env));
	const clientVersion = options.clientVersion ?? account.clientVersion ?? LOBSTER_FALLBACK_CLIENT_VERSION;
	let accessToken = account.accessToken;
	let expiresAt = tokenExpiry(accessToken);
	let refreshToken = account.refreshToken;

	// A cached token written from the same refresh token is newer than the database copy.
	const cached = await readTokenCache(stateHome);
	if (cached && typeof cached.accessToken === "string" && cached.accessToken.length > 0) {
		const sameSource = typeof account.refreshToken !== "string" || cached.sourceRefreshToken === account.refreshToken;
		const cachedExpiresAt = typeof cached.expiresAt === "number" ? cached.expiresAt : tokenExpiry(cached.accessToken);
		const stillFresh = cachedExpiresAt === undefined || cachedExpiresAt - now > LOBSTER_REFRESH_WINDOW_MS;
		if (sameSource && stillFresh) {
			accessToken = cached.accessToken;
			expiresAt = cachedExpiresAt;
			if (typeof cached.refreshToken === "string" && cached.refreshToken.length > 0) refreshToken = cached.refreshToken;
		}
	}

	const fresh = typeof accessToken === "string" && accessToken.length > 0
		&& (expiresAt === undefined || expiresAt - now > LOBSTER_REFRESH_WINDOW_MS);
	if (fresh) return accessToken;
	if (typeof refreshToken !== "string" || refreshToken.length === 0) {
		throw new LobsterAuthError("LobsterAI 登录已过期，请在 LobsterAI 客户端重新登录");
	}
	const refreshed = await refreshAccessToken({
		refreshToken,
		firstKeyfrom: account.firstKeyfrom ?? "official",
		latestKeyfrom: account.latestKeyfrom ?? "official",
		uuid: account.uuid,
		userId: account.userId,
		version: clientVersion,
		baseUrl,
		fetch: fetchImpl
	});
	await writeTokenCache(stateHome, {
		accessToken: refreshed.accessToken,
		...(refreshed.refreshToken ? { refreshToken: refreshed.refreshToken } : {}),
		expiresAt: tokenExpiry(refreshed.accessToken),
		sourceRefreshToken: refreshToken,
		savedAt: now
	});
	return refreshed.accessToken;
}

/** Headers every LobsterAI server request carries. */
export function lobsterHeaders(accessToken, clientVersion) {
	const headers = {
		accept: "application/json",
		"content-type": "application/json",
		"X-LobsterAI-Client-Capabilities": LOBSTER_CLIENT_CAPABILITIES,
		"X-LobsterAI-Client-Version": clientVersion
	};
	if (accessToken) headers.authorization = `Bearer ${accessToken}`;
	return headers;
}

async function serverRequest(path, options) {
	const query = new URLSearchParams();
	for (const [key, value] of Object.entries(options.query ?? {})) {
		if (value !== undefined) query.set(key, value);
	}
	const url = `${options.baseUrl}${path}${query.size > 0 ? `?${query.toString()}` : ""}`;
	let response;
	try {
		response = await options.fetch(url, {
			method: options.method ?? "GET",
			headers: lobsterHeaders(options.accessToken, options.clientVersion),
			body: options.body === undefined ? undefined : JSON.stringify(options.body),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		throw new Error(`连不上 LobsterAI（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	let text;
	try {
		text = await response.text();
	} catch (error) {
		throw new Error(`连不上 LobsterAI（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	if (response.status === 401 || response.status === 403) {
		throw new LobsterAuthError(`LobsterAI 登录已失效（HTTP ${response.status}），请在 LobsterAI 客户端重新登录`);
	}
	let payload;
	try {
		payload = text.length > 0 ? JSON.parse(text) : {};
	} catch {
		throw new Error(`LobsterAI 服务返回了无法解析的内容（HTTP ${response.status}）`);
	}
	if (!response.ok) {
		const message = typeof payload?.message === "string" && payload.message.length > 0 ? `：${payload.message}` : "";
		throw new Error(`LobsterAI 服务请求失败（HTTP ${response.status}）${message}`);
	}
	const code = typeof payload?.code === "number" ? payload.code : 0;
	if (code !== 0) {
		if (LOBSTER_TERMINAL_REFRESH_CODES.has(code) || code === 401 || code === 403) {
			throw new LobsterAuthError(`LobsterAI 登录已失效（错误码 ${code}），请在 LobsterAI 客户端重新登录`);
		}
		const message = typeof payload?.message === "string" && payload.message.length > 0 ? `：${payload.message}` : "";
		throw new Error(`LobsterAI 服务返回错误（${code}）${message}`);
	}
	return payload?.data ?? payload;
}

/**
 * Daily check-in for one LobsterAI account.
 *
 * @param {{ accessToken?: string, refreshToken?: string, userId?: number, nickname?: string, uuid?: string, firstKeyfrom?: string, latestKeyfrom?: string, clientVersion?: string }} account
 * @param {{ fetch?: typeof fetch, stateHome?: string, now?: number, baseUrl?: string, clientVersion?: string, env?: object }} [options]
 * @returns {Promise<{ state: "signed" | "already", credit?: number }>}
 */
export async function lobsterCheckin(account, options = {}) {
	const fetchImpl = options.fetch ?? globalThis.fetch;
	const now = options.now ?? Date.now();
	const baseUrl = normalizeBaseUrl(options.baseUrl ?? defaultLobsterBaseUrl(options.env));
	const clientVersion = options.clientVersion ?? account.clientVersion ?? LOBSTER_FALLBACK_CLIENT_VERSION;
	const accessToken = await resolveAccessToken(account, { ...options, now, fetch: fetchImpl, baseUrl, clientVersion });
	const ctx = { accessToken, clientVersion, baseUrl, fetch: fetchImpl };

	const slot = await serverRequest("/api/client-activities/slot", {
		...ctx,
		query: {
			placement: LOBSTER_CHECKIN_PLACEMENT,
			clientVersion,
			containerApiVersion: "2",
			platform: "win32"
		}
	});
	const activity = slot && typeof slot === "object" && slot.activity ? slot.activity : (slot ?? {});
	const activityCode = typeof activity.activityCode === "string" && activity.activityCode.length > 0
		? activity.activityCode
		: LOBSTER_FALLBACK_ACTIVITY;
	const configRevision = activity.configRevision;
	if (configRevision === undefined || configRevision === null || configRevision === "") {
		throw new Error("LobsterAI 签到活动缺少版本号（configRevision）");
	}
	const contextPath = `/api/client-activities/${encodeURIComponent(activityCode)}/context`;
	const contextQuery = { configRevision: String(configRevision) };
	const context = await serverRequest(contextPath, { ...ctx, query: contextQuery });
	const before = context?.state ?? {};
	if (before.claimedToday === true) return { state: "already" };

	const claim = await serverRequest(`/api/client-activities/${encodeURIComponent(activityCode)}/actions/check_in`, {
		...ctx,
		method: "POST",
		body: {
			configRevision,
			idempotencyKey: `daily-check-in-${randomUUID()}`,
			payload: {}
		}
	});
	const claimState = claim?.state && typeof claim.state === "object" ? claim.state : (claim ?? {});
	if (claimState.alreadyClaimed === true || claimState.already === true) return { state: "already" };

	let afterState = {};
	try {
		const after = await serverRequest(contextPath, { ...ctx, query: contextQuery });
		afterState = after?.state ?? {};
	} catch {
		// The claim already succeeded; a failed re-read only means no fresh total.
	}
	if (afterState.claimedToday === false) {
		throw new Error("LobsterAI 签到未生效（今日仍未签到），稍后会再试");
	}
	const reward = typeof afterState.rewardCredits === "number" && afterState.rewardCredits > 0
		? afterState.rewardCredits
		: (typeof claimState.rewardCredits === "number" && claimState.rewardCredits > 0 ? claimState.rewardCredits : undefined);
	return { state: "signed", ...(reward !== undefined ? { credit: reward } : {}) };
}
