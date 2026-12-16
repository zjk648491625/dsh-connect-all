/**
 * WorkBuddy (腾讯 WorkBuddy / CodeBuddy IDE) daily check-in.
 *
 * Mirrors the official client's billing API:
 *   POST https://copilot.tencent.com/v2/billing/meter/checkin-activity-status
 *   POST https://copilot.tencent.com/v2/billing/meter/daily-checkin
 *
 * Only the CN product (copilot.tencent.com, productCode `codebuddy`) has a
 * daily check-in; the international WorkBuddy (www.workbuddy.ai, productCode
 * `workbuddy`) is model-only. Accounts come from two places:
 *   - the local desktop sign-in copied by dsh-connect-workbuddy
 *     (`~/.dsh/workbuddy-vault/cn/<account>.json`), read-only;
 *   - manually added tokens in `secrets.json` → `checkin.manual.buddy.accounts`
 *     (`{ region, access_token, user_id?, enterprise_id?, name? }`).
 *
 * @module dsh-connect-all/checkin/buddy
 */

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { getManual } from "./ext/checkin-secrets.js";

export const BUDDY_PRODUCTS = {
	cn: {
		id: "codebuddy",
		label: "WorkBuddy（国内版）",
		endpoint: "https://copilot.tencent.com",
		apiDomain: "copilot.tencent.com",
		productCode: "codebuddy",
		userAgent: "CodeBuddyIDE/1.106.1",
		checkin: true
	},
	intl: {
		id: "workbuddy",
		label: "WorkBuddy（国际版）",
		endpoint: "https://www.workbuddy.ai",
		apiDomain: "www.workbuddy.ai",
		productCode: "workbuddy",
		userAgent: "WorkBuddy/5.5.2 WorkBuddy AI/5.5.2 CLI/5.5.2",
		checkin: false
	}
};

const TIMEOUT_MS = 30_000;
const STATUS_PATH = "/v2/billing/meter/checkin-activity-status";
const CHECKIN_PATH = "/v2/billing/meter/daily-checkin";
const CODE_ALREADY = new Set([10001, 1001]);
const CODE_NO_QUALIFICATION = 1002;
const CODE_ACTIVITY_ENDED = 1003;

export class BuddyError extends Error {
	constructor(code, message) {
		super(message);
		this.code = code;
	}
}

/** Auth headers — one missing header and the server answers 401 HTML. */
export function buddyHeaders(credential, product = BUDDY_PRODUCTS.cn) {
	const headers = {
		Authorization: `Bearer ${credential.access_token}`,
		Accept: "application/json",
		"Content-Type": "application/json",
		"X-Domain": product.apiDomain,
		"X-Product": "SaaS",
		"X-Product-Code": product.productCode,
		"User-Agent": product.userAgent
	};
	if (credential.user_id) headers["X-User-Id"] = String(credential.user_id);
	if (credential.enterprise_id) {
		headers["X-Enterprise-Id"] = String(credential.enterprise_id);
		headers["X-Tenant-Id"] = String(credential.enterprise_id);
	}
	return headers;
}

async function postJson(product, credential, path, body = {}) {
	let response;
	try {
		response = await fetch(`${product.endpoint}${path}`, {
			method: "POST",
			headers: buddyHeaders(credential, product),
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		throw new BuddyError("BUDDY_NETWORK", `连不上 ${product.apiDomain}：${error.message}`);
	}
	const text = await response.text();
	if (!response.ok) {
		if (response.status === 401 || response.status === 403) {
			throw new BuddyError("BUDDY_AUTH", `WorkBuddy 登录已失效（HTTP ${response.status}），请重新登录 WorkBuddy`);
		}
		throw new BuddyError("BUDDY_HTTP", `WorkBuddy HTTP ${response.status}：${text.replace(/\s+/g, " ").slice(0, 120)}`);
	}
	let json = null;
	try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
	if (!json || typeof json !== "object") {
		throw new BuddyError("BUDDY_BAD_RESPONSE", "WorkBuddy 返回无法解析（多半是认证头不对，服务端回了 HTML）");
	}
	return json;
}

const num = (src, key) => (src && typeof src[key] === "number" ? src[key] : 0);

/** Today's check-in activity state. */
export async function fetchBuddyStatus(product, credential) {
	const json = await postJson(product, credential, STATUS_PATH);
	if (Number(json.code) !== 0) return null;
	const data = json.data && typeof json.data === "object" ? json.data : {};
	return {
		active: data.active === true,
		todayCheckedIn: data.today_checked_in === true,
		streakDays: num(data, "streak_days"),
		dailyCredit: num(data, "daily_credit"),
		todayCredit: num(data, "today_credit"),
		totalCredits: num(data, "total_credits")
	};
}

/** Claim today's credits. Returns `{ state: signed | already | none, credit?, message? }`. */
export async function buddyClaim(product, credential) {
	const json = await postJson(product, credential, CHECKIN_PATH);
	const code = Number(json.code);
	if (CODE_ALREADY.has(code)) return { state: "already", message: json.msg || json.message || "今天已签到" };
	if (code === CODE_NO_QUALIFICATION || code === CODE_ACTIVITY_ENDED) {
		return { state: "none", message: json.msg || json.message || "当前无领取资格" };
	}
	if (code !== 0) throw new BuddyError("BUDDY_API", json.msg || json.message || `领取失败（code ${code}）`);
	const data = json.data && typeof json.data === "object" ? json.data : {};
	return { state: "signed", ...(num(data, "credit") > 0 ? { credit: num(data, "credit") } : {}) };
}

/**
 * One-shot check-in for a credential: skip the claim call when the activity
 * already reports today as checked in.
 */
export async function buddyCheckin(product, credential) {
	const status = await fetchBuddyStatus(product, credential).catch(() => null);
	if (status && status.todayCheckedIn) return { state: "already" };
	return buddyClaim(product, credential);
}

/** Accounts the local desktop sign-in left in the dsh-connect-workbuddy vault (read-only). */
async function vaultAccounts(dshHome) {
	const dir = join(dshHome, "workbuddy-vault", "cn");
	let files = [];
	try { files = (await readdir(dir)).filter((name) => name.endsWith(".json")); } catch { return []; }
	const out = [];
	for (const file of files) {
		let doc;
		try { doc = JSON.parse(await readFile(join(dir, file), "utf8")); } catch { continue; }
		const token = doc?.auth?.accessToken;
		if (typeof token !== "string" || token.length < 20) continue;
		const uid = doc?.account?.uid;
		const nickname = typeof doc?.account?.nickname === "string" && doc.account.nickname ? doc.account.nickname : "";
		out.push({
			region: "cn",
			access_token: token,
			...(uid !== undefined && uid !== null && String(uid).length > 0 ? { user_id: String(uid) } : {}),
			...(nickname ? { name: nickname } : {}),
			source: "local"
		});
	}
	return out;
}

/** Manually added WorkBuddy tokens from `secrets.json → checkin.manual.buddy.accounts`. */
async function manualAccounts() {
	const manual = await getManual("buddy").catch(() => undefined);
	const list = Array.isArray(manual?.accounts) ? manual.accounts : [];
	return list
		.filter((entry) => entry && typeof entry.access_token === "string" && entry.access_token.length >= 20)
		.map((entry) => ({
			region: entry.region === "intl" ? "intl" : "cn",
			access_token: String(entry.access_token),
			...(entry.user_id ? { user_id: String(entry.user_id) } : {}),
			...(entry.enterprise_id ? { enterprise_id: String(entry.enterprise_id) } : {}),
			name: typeof entry.name === "string" ? entry.name : ""
		}));
}

/**
 * Check-in checkers for WorkBuddy: one per CN account, from both the local
 * vault and manually added tokens (deduplicated by token).
 */
export async function buddyCheckers({ dshHome, manual = true } = {}) {
	const seen = new Set();
	const accounts = [];
	for (const account of [...(manual ? await manualAccounts() : []), ...(dshHome ? await vaultAccounts(dshHome) : [])]) {
		if (seen.has(account.access_token)) continue;
		seen.add(account.access_token);
		if (BUDDY_PRODUCTS[account.region].checkin === false) continue;
		accounts.push(account);
	}
	return accounts.map((account, index) => {
		const product = BUDDY_PRODUCTS[account.region] ?? BUDDY_PRODUCTS.cn;
		return {
			id: index === 0 ? "workbuddy" : `workbuddy:${index + 1}`,
			label: account.name ? `WorkBuddy（${account.name}）` : product.label,
			ignoreKey: "workbuddy",
			run: async () => {
				const result = await buddyCheckin(product, account);
				return { state: result.state, ...(result.credit !== undefined ? { credit: result.credit } : {}), ...(result.message ? { message: result.message } : {}) };
			}
		};
	});
}
