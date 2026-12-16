/**
 * 智谱清言 (ChatGLM) daily check-in.
 *
 * The desktop client keeps its session in a Chromium cookie store; the
 * `chatglm_token` / `chatglm_refresh_token` cookies are plain text. A refreshed
 * access token is cached under this plugin's state directory — the client's
 * cookie database is never written to.
 *
 * Requests carry the same short-lived signature headers as the client:
 *   X-Timestamp = millisecond clock with its second-to-last digit replaced by
 *                 (digit sum - that digit) % 10
 *   X-Nonce     = random hex
 *   X-Sign      = md5(`${timestamp}-${nonce}-${secret}`)
 *
 * `POST /chatglm/member-api/member/daily_login_score` answers `status: 0`
 * when the reward was collected and `status: 10001` when it was already
 * collected today (a normal, idempotent outcome).
 *
 * @module dsh-connect-all/checkin/chatglm
 */

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** Account endpoints live on the main chatglm.cn host. */
export const CHATGLM_API_ORIGIN = "https://chatglm.cn";
export const CHATGLM_WEB_ORIGIN = "https://agentmore.chatglm.cn";
/** Signing secret shipped inside the 2.0.9 client bundle. */
export const CHATGLM_SIGN_SECRET = "8a1317a7468aa3ad86e997d08f3f31cb";
export const CHATGLM_APP_PLATFORM = "win";
export const CHATGLM_APP_VERSION = "2.0.9";
/** Refresh an access token this long before it actually expires. */
export const CHATGLM_REFRESH_WINDOW_MS = 10 * 60_000;

const ACCESS_COOKIE = "chatglm_token";
const REFRESH_COOKIE = "chatglm_refresh_token";
const TIMEOUT_MS = 20_000;
const CACHE_FILE = "chatglm-token.json";

/** Raised when the 智谱清言 sign-in is missing, expired or rejected. */
export class ChatglmAuthError extends Error {
	constructor(message) {
		super(message);
		this.name = "ChatglmAuthError";
	}
}

export function defaultChatglmApiOrigin(env = process.env) {
	const configured = env.CHATGLM_API_ORIGIN;
	return typeof configured === "string" && configured.trim().length > 0 ? configured.trim() : CHATGLM_API_ORIGIN;
}

const normalizeOrigin = (value) => String(value).replace(/\/+$/, "");

/**
 * The `X-Timestamp` value the server expects.
 *
 * @param {number} [now] epoch milliseconds, injectable for tests.
 */
export function signTimestamp(now = Date.now()) {
	const clock = String(now);
	const digits = clock.split("").map(Number);
	const moving = digits[digits.length - 2];
	const sum = digits.reduce((total, digit) => total + digit, 0) - moving;
	return clock.slice(0, -2) + String(sum % 10) + clock.slice(-1);
}

/** The full header set for one signed request. */
export function signedHeaders({ token, deviceId, appVersion, extra, now, nonce } = {}) {
	const timestamp = signTimestamp(now);
	const value = nonce ?? randomUUID().replace(/-/g, "");
	const sign = createHash("md5").update(`${timestamp}-${value}-${CHATGLM_SIGN_SECRET}`).digest("hex");
	const headers = {
		Accept: "application/json",
		"X-Timestamp": timestamp,
		"X-Nonce": value,
		"X-Sign": sign,
		"X-App-Platform": CHATGLM_APP_PLATFORM,
		"X-App-Version": appVersion ?? CHATGLM_APP_VERSION,
		Origin: CHATGLM_WEB_ORIGIN,
		Referer: `${CHATGLM_WEB_ORIGIN}/`
	};
	if (deviceId) headers["X-Device-Id"] = deviceId;
	if (token) headers.Authorization = `Bearer ${token}`;
	return { ...headers, ...extra };
}

/** Decode a JWT payload without verifying it. */
export function decodeJwt(token) {
	if (typeof token !== "string") return undefined;
	try {
		const body = token.split(".")[1];
		if (!body) return undefined;
		const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
		return typeof parsed === "object" && parsed !== null ? parsed : undefined;
	} catch {
		return undefined;
	}
}

/** Milliseconds at which a JWT stops being valid, or undefined. */
export function jwtExpiresAt(token) {
	const payload = decodeJwt(token);
	const seconds = payload?.exp;
	return typeof seconds === "number" ? seconds * 1000 : undefined;
}

/** Read `chatglm_token` and `chatglm_refresh_token` out of the client cookie store. */
export async function readChatglmCookies({ cookiesPath } = {}) {
	if (typeof cookiesPath !== "string" || cookiesPath.length === 0) throw new Error("缺少智谱清言 Cookies 路径");
	let DatabaseSync;
	try {
		({ DatabaseSync } = await import("node:sqlite"));
	} catch {
		throw new Error("当前 Node 运行时不支持 node:sqlite，无法读取智谱清言登录态");
	}
	const read = (file) => {
		const db = new DatabaseSync(file, { readOnly: true });
		try {
			return db.prepare("SELECT name, value FROM cookies WHERE name IN (?, ?)").all(ACCESS_COOKIE, REFRESH_COOKIE);
		} finally {
			try {
				db.close();
			} catch {
				// Ignore a close failure so the real error surfaces.
			}
		}
	};
	let rows;
	try {
		rows = read(cookiesPath);
	} catch (error) {
		// The desktop client holds the database open while it runs: read a copy.
		const copy = join(tmpdir(), `dsh-connect-all-chatglm-cookies-${process.pid}-${randomBytes(4).toString("hex")}.db`);
		try {
			await copyFile(cookiesPath, copy);
			rows = read(copy);
		} catch (copyError) {
			throw new Error(`读取智谱清言 Cookies 失败：${error instanceof Error ? error.message : String(error)}`);
		} finally {
			await unlink(copy).catch(() => {});
		}
	}
	const access = rows.find((row) => row.name === ACCESS_COOKIE)?.value;
	const refresh = rows.find((row) => row.name === REFRESH_COOKIE)?.value;
	const accessToken = typeof access === "string" && access.length > 0 ? access : undefined;
	const refreshToken = typeof refresh === "string" && refresh.length > 0 ? refresh : undefined;
	if (!accessToken && !refreshToken) {
		throw new Error(`未找到智谱清言登录 Cookie（${cookiesPath}），请先在智谱清言客户端登录`);
	}
	return { access: accessToken, refresh: refreshToken };
}

async function readTokenCache(stateHome) {
	if (typeof stateHome !== "string" || stateHome.length === 0) return undefined;
	try {
		const parsed = JSON.parse(await readFile(join(stateHome, CACHE_FILE), "utf8"));
		if (typeof parsed?.access === "string" && parsed.access.length > 0) return parsed;
	} catch {
		// No cache yet or a corrupt one: both mean "start from the cookie".
	}
	return undefined;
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
export async function refreshChatglmAccessToken({ refreshToken, deviceId, apiOrigin, fetch: fetchImpl = globalThis.fetch, now } = {}) {
	if (typeof refreshToken !== "string" || refreshToken.length === 0) {
		throw new ChatglmAuthError("智谱清言缺少续期令牌，登录已失效，请在智谱清言客户端重新登录");
	}
	const origin = normalizeOrigin(apiOrigin ?? defaultChatglmApiOrigin());
	let response;
	try {
		response = await fetchImpl(`${origin}/chatglm/user-api/user/refresh`, {
			method: "POST",
			headers: signedHeaders({ token: refreshToken, deviceId, extra: { "Content-Type": "application/json" }, now }),
			body: "{}",
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		throw new Error(`连不上智谱清言（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	let text;
	try {
		text = await response.text();
	} catch (error) {
		throw new Error(`连不上智谱清言（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	let payload;
	try {
		payload = text.length > 0 ? JSON.parse(text) : {};
	} catch {
		throw new ChatglmAuthError(`刷新智谱清言登录态失败（HTTP ${response.status}），登录可能已失效`);
	}
	const code = payload?.status;
	if (response.status === 401 || response.status === 403 || code === 401 || code === 403) {
		throw new ChatglmAuthError("智谱清言登录已失效，请在智谱清言客户端重新登录");
	}
	const access = payload?.result?.access_token;
	if (code !== 0 || typeof access !== "string" || access.length === 0) {
		const message = typeof payload?.message === "string" && payload.message.length > 0 ? payload.message : `HTTP ${response.status}`;
		throw new ChatglmAuthError(`刷新智谱清言登录态失败（登录可能已失效）：${message}`);
	}
	return {
		access,
		refresh: typeof payload.result.refresh_token === "string" && payload.result.refresh_token.length > 0
			? payload.result.refresh_token
			: refreshToken,
		expiresAt: jwtExpiresAt(access)
	};
}

/**
 * Daily check-in for one 智谱清言 account.
 *
 * @param {{ access?: string, refresh?: string, deviceId?: string }} account
 * @param {{ fetch?: typeof fetch, stateHome?: string, now?: number, apiOrigin?: string, env?: object }} [options]
 * @returns {Promise<{ state: "signed" | "already", credit?: number }>}
 */
export async function chatglmCheckin(account, options = {}) {
	const fetchImpl = options.fetch ?? globalThis.fetch;
	const now = options.now ?? Date.now();
	const stateHome = options.stateHome;
	const apiOrigin = normalizeOrigin(options.apiOrigin ?? defaultChatglmApiOrigin(options.env));

	const cached = await readTokenCache(stateHome);
	let token = account.access;
	let refreshToken = account.refresh ?? cached?.refresh;
	let expiresAt = jwtExpiresAt(token);
	const cacheIsCurrent = cached !== undefined && cached.sourceCookie === account.access;
	if (cacheIsCurrent) {
		if (typeof cached.access === "string" && cached.access.length > 0) token = cached.access;
		if (typeof cached.refresh === "string" && cached.refresh.length > 0) refreshToken = cached.refresh;
		expiresAt = typeof cached.expiresAt === "number" ? cached.expiresAt : jwtExpiresAt(token);
	}
	const decoded = decodeJwt(token);
	const deviceId = account.deviceId ?? decoded?.device_id;

	let refreshed = false;
	const needsRefresh = typeof expiresAt !== "number" || expiresAt - now < CHATGLM_REFRESH_WINDOW_MS;
	if (needsRefresh && typeof refreshToken === "string" && refreshToken.length > 0) {
		try {
			const next = await refreshChatglmAccessToken({ refreshToken, deviceId, apiOrigin, fetch: fetchImpl, now });
			token = next.access;
			refreshToken = next.refresh;
			expiresAt = next.expiresAt;
			refreshed = true;
		} catch (error) {
			// A token that is still valid is better than no token at all.
			if (typeof expiresAt !== "number" || expiresAt <= now) throw error;
		}
	}
	if (typeof token !== "string" || token.length === 0 || (typeof expiresAt === "number" && expiresAt <= now)) {
		throw new ChatglmAuthError("智谱清言登录已过期，请在智谱清言客户端重新登录");
	}
	if (stateHome !== undefined && (refreshed || cached === undefined || cacheIsCurrent === false)) {
		await writeTokenCache(stateHome, {
			access: token,
			refresh: refreshToken,
			expiresAt,
			sourceCookie: account.access,
			savedAt: now
		});
	}

	let response;
	try {
		response = await fetchImpl(`${apiOrigin}/chatglm/member-api/member/daily_login_score`, {
			method: "POST",
			headers: signedHeaders({ token, deviceId, extra: { "Content-Type": "application/json" }, now }),
			body: "{}",
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		throw new Error(`连不上智谱清言（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	let text;
	try {
		text = await response.text();
	} catch (error) {
		throw new Error(`连不上智谱清言（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	if (response.status === 401 || response.status === 403) {
		throw new ChatglmAuthError(`智谱清言登录已失效（HTTP ${response.status}），请在智谱清言客户端重新登录`);
	}
	let body;
	try {
		body = text.length > 0 ? JSON.parse(text) : {};
	} catch {
		throw new Error(`智谱清言返回了非 JSON 响应（HTTP ${response.status}）`);
	}
	if (!response.ok) {
		const message = typeof body?.message === "string" ? body.message.slice(0, 120) : "";
		throw new Error(`智谱清言签到失败（HTTP ${response.status}）${message ? `：${message}` : ""}`);
	}
	const code = body?.status;
	if (code === 0) {
		const reward = Number(body?.result?.score);
		return { state: "signed", ...(Number.isFinite(reward) && reward > 0 ? { credit: reward } : {}) };
	}
	if (code === 10001) return { state: "already" };
	if (code === 401 || code === 403 || /登录|login|token/i.test(String(body?.message ?? ""))) {
		throw new ChatglmAuthError(`智谱清言登录已失效：${body?.message ?? `状态 ${code}`}`);
	}
	throw new Error(`智谱清言签到失败：${body?.message ?? `状态 ${code}`}`);
}
