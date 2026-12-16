/**
 * QuWork daily check-in.
 *
 * The QuWork desktop client keeps its session in `auth_session.session_json`.
 * The daily reward lives on the platform account API (default
 * `https://llm.rrzu.com`), authorised by the session's platform `accessToken`
 * — not the model-gateway `llmToken`:
 *
 *   GET  /api/user/daily-reward/status
 *   POST /api/user/daily-reward/claim
 *
 * The claim endpoint answers `success: false` when the day is already
 * collected; that is an ordinary `already` outcome, not a failure.
 *
 * @module dsh-connect-all/checkin/quwork
 */

import { access, readFile } from "node:fs/promises";

/** Default platform account API (the client may override it in its endpoint cache). */
export const QUWORK_ACCOUNT_BASE_URL = "https://llm.rrzu.com";
export const QUWORK_REWARD_STATUS_PATH = "/api/user/daily-reward/status";
export const QUWORK_REWARD_CLAIM_PATH = "/api/user/daily-reward/claim";

const TIMEOUT_MS = 20_000;

/** Raised when the QuWork session is missing, expired or rejected. */
export class QuWorkAuthError extends Error {
	constructor(message) {
		super(message);
		this.name = "QuWorkAuthError";
	}
}

const normalizeBaseUrl = (value) => String(value).replace(/\/+$/, "").replace(/\/v1$/, "");

/** The platform token and account identity out of one `session_json` object. */
export function parseQuworkSession(session) {
	if (!session || typeof session !== "object") return undefined;
	const user = session.user && typeof session.user === "object" ? session.user : {};
	const displayName = typeof user.display_name === "string" && user.display_name.length > 0
		? user.display_name
		: (typeof user.username === "string" && user.username.length > 0 ? user.username : undefined);
	return {
		accessToken: typeof session.accessToken === "string" && session.accessToken.length > 0 ? session.accessToken : undefined,
		llmToken: typeof session.llmToken === "string" && session.llmToken.length > 0 ? session.llmToken : undefined,
		displayName,
		username: typeof user.username === "string" && user.username.length > 0 ? user.username : undefined,
		expiresAt: typeof session.expiresAt === "number" ? session.expiresAt : undefined
	};
}

async function readJsonFile(file) {
	if (typeof file !== "string" || file.length === 0) return undefined;
	try {
		const parsed = JSON.parse(await readFile(file, "utf8"));
		return parsed && typeof parsed === "object" ? parsed : undefined;
	} catch {
		return undefined;
	}
}

/** The platform API origin named in the client's endpoint cache, or the default. */
export async function resolveQuworkAccountBaseUrl({ endpointConfigPath } = {}) {
	const cached = await readJsonFile(endpointConfigPath);
	const url = cached?.apiBaseUrl;
	if (typeof url === "string" && /^https?:\/\//i.test(url)) return normalizeBaseUrl(url);
	return QUWORK_ACCOUNT_BASE_URL;
}

/** Read and normalise the QuWork client session from `auth_session`. */
export async function readQuworkSession({ dbPath, endpointConfigPath } = {}) {
	if (typeof dbPath !== "string" || dbPath.length === 0) throw new Error("缺少 QuWork 数据库路径");
	try {
		await access(dbPath);
	} catch {
		throw new Error("未找到 QuWork 客户端数据库，请先安装并登录 QuWork");
	}
	let DatabaseSync;
	try {
		({ DatabaseSync } = await import("node:sqlite"));
	} catch {
		throw new Error("当前 Node 运行时不支持 node:sqlite，无法读取 QuWork 登录态");
	}
	let database;
	try {
		database = new DatabaseSync(dbPath, { readOnly: true });
	} catch (error) {
		throw new Error(`无法打开 QuWork 数据库：${error instanceof Error ? error.message : String(error)}`);
	}
	let row;
	try {
		// Only the needed column is selected: the row also carries timestamps
		// outside the safe integer range, which makes `select *` throw.
		row = database.prepare("SELECT session_json FROM auth_session ORDER BY id LIMIT 1").get();
	} catch (error) {
		throw new Error(`读取 QuWork 登录态失败：${error instanceof Error ? error.message : String(error)}`);
	} finally {
		try {
			database.close();
		} catch {
			// A close failure must not mask the real error.
		}
	}
	if (row === undefined || typeof row.session_json !== "string") {
		throw new Error("QuWork 客户端里没有登录会话，请先在 QuWork 里登录");
	}
	let raw;
	try {
		raw = JSON.parse(row.session_json);
	} catch {
		throw new Error("QuWork 登录会话无法解析，请在 QuWork 里重新登录");
	}
	const parsed = parseQuworkSession(raw);
	if (!parsed?.accessToken) {
		throw new Error("QuWork 会话里没有平台令牌，请在 QuWork 里重新登录");
	}
	return {
		...parsed,
		accountBaseUrl: await resolveQuworkAccountBaseUrl({ endpointConfigPath })
	};
}

function quworkHeaders(token) {
	return {
		accept: "application/json",
		"content-type": "application/json",
		authorization: `Bearer ${token}`
	};
}

async function request(url, { token, method = "GET", body, fetch: fetchImpl }) {
	let response;
	try {
		response = await fetchImpl(url, {
			method,
			headers: quworkHeaders(token),
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		throw new Error(`连不上 QuWork（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	let text;
	try {
		text = await response.text();
	} catch (error) {
		throw new Error(`连不上 QuWork（network）：${error instanceof Error ? error.message : String(error)}`);
	}
	if (response.status === 401 || response.status === 403) {
		throw new QuWorkAuthError(`QuWork 登录已失效（HTTP ${response.status}），请在 QuWork 客户端重新登录`);
	}
	let payload;
	try {
		payload = text.length === 0 ? undefined : JSON.parse(text);
	} catch {
		payload = text;
	}
	if (!response.ok) {
		const detail = typeof payload === "object" && payload !== null
			? (payload.error?.message ?? payload.message ?? JSON.stringify(payload))
			: String(payload ?? response.statusText);
		throw new Error(`QuWork 网关返回 ${response.status}：${detail}`);
	}
	return payload;
}

/**
 * Daily check-in for one QuWork account.
 *
 * @param {{ accessToken?: string, accountBaseUrl?: string } | string} credentials
 * @param {{ fetch?: typeof fetch, now?: number, accountBaseUrl?: string }} [options]
 * @returns {Promise<{ state: "signed" | "already", credit?: number }>}
 */
export async function quworkCheckin(credentials, options = {}) {
	const fetchImpl = options.fetch ?? globalThis.fetch;
	const object = typeof credentials === "object" && credentials !== null ? credentials : {};
	const token = typeof credentials === "string" ? credentials : object.accessToken;
	const baseUrl = normalizeBaseUrl(options.accountBaseUrl ?? object.accountBaseUrl ?? QUWORK_ACCOUNT_BASE_URL);
	if (typeof token !== "string" || token.length === 0) {
		throw new QuWorkAuthError("QuWork 登录已失效：缺少平台令牌，请在 QuWork 客户端重新登录");
	}

	const status = await request(`${baseUrl}${QUWORK_REWARD_STATUS_PATH}`, { token, fetch: fetchImpl });
	const statusData = status?.data && typeof status.data === "object" ? status.data : {};
	if (statusData.can_claim === false || statusData.claimed === true) {
		return { state: "already" };
	}

	const claim = await request(`${baseUrl}${QUWORK_REWARD_CLAIM_PATH}`, {
		token,
		method: "POST",
		body: {},
		fetch: fetchImpl
	});
	const claimData = claim?.data && typeof claim.data === "object" ? claim.data : {};
	if (claim?.success === false) return { state: "already" };
	if (claim?.success !== true) {
		const message = typeof claim?.message === "string" && claim.message.length > 0 ? `：${claim.message}` : "";
		throw new Error(`QuWork 签到返回异常${message}`);
	}
	const points = Number(claimData.points ?? statusData.points);
	return { state: "signed", ...(Number.isFinite(points) && points > 0 ? { credit: points } : {}) };
}
