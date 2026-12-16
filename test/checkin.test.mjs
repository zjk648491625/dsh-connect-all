// Check-in history / streaks, the WorkBuddy billing protocol and the
// pre-rename state migration. Pure unit tests against a temp directory.
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runCheckin, loadCheckin, streakOf, totalCreditOf, checkinAdvice } from "../lib/checkin/index.js";
import { buddyCheckin, BUDDY_PRODUCTS } from "../lib/checkin/buddy.js";
import { CHECKIN_SERVICES, checkinServiceList } from "../lib/checkin/catalog.js";
import {
	decodeToken, tokenExpiry, buildRefreshBody, readLobsterAccount, lobsterCheckin, LobsterAuthError
} from "../lib/checkin/lobsterai.js";
import {
	readChatglmCookies, chatglmCheckin, signedHeaders, signTimestamp, ChatglmAuthError, CHATGLM_SIGN_SECRET
} from "../lib/checkin/chatglm.js";
import {
	parseQuworkSession, readQuworkSession, quworkCheckin, QuWorkAuthError
} from "../lib/checkin/quwork.js";
import { localCheckers } from "../lib/checkin/local.js";
import { LEGACY_PLUGIN_NAME, migrateLegacyState, stateDir } from "../lib/paths.js";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
	if (cond) { passed += 1; console.log("  PASS", name); }
	else { failed += 1; console.log("  FAIL", name, detail ?? ""); }
};

const root = await mkdtemp(join(tmpdir(), "flapi-checkin-"));
const home = join(root, "home");
await mkdir(home, { recursive: true });

let DatabaseSync;
try {
	({ DatabaseSync } = await import("node:sqlite"));
} catch {
	DatabaseSync = undefined;
}
const b64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const makeJwt = (claims) => `${b64url({ alg: "none", typ: "JWT" })}.${b64url(claims)}.sig`;
const jsonResponse = (value, status = 200) => new Response(JSON.stringify(value), { status });

// ------------------------------------------------------------------ history
{
	const day1 = new Date("2026-12-15T04:00:00Z"); // 12:00 Beijing
	const day2 = new Date("2026-12-16T04:00:00Z");
	const signed = [{ id: "qoder", label: "Qoder", run: async () => ({ state: "signed", credit: 100 }) }];
	await runCheckin(home, signed, { force: true, now: day1 });
	await runCheckin(home, [{ id: "qoder", label: "Qoder", run: async () => ({ state: "already" }) }], { force: true, now: day2 });
	const file = await loadCheckin(home);
	check("history records both days", file.history?.["2026-12-15"]?.qoder?.state === "signed" && file.history?.["2026-12-16"]?.qoder?.state === "already", JSON.stringify(file.history));
	check("streak counts consecutive days", streakOf(file, "qoder", day2) === 2, String(streakOf(file, "qoder", day2)));
	check("streak stops at a gap", streakOf(file, "qoder", new Date("2026-12-18T04:00:00Z")) === 0, String(streakOf(file, "qoder", new Date("2026-12-18T04:00:00Z"))));
	check("total credit accumulates signed days only", totalCreditOf(file, "qoder") === 100, String(totalCreditOf(file, "qoder")));

	// A failed item gets advice written for the page.
	const failed = await runCheckin(home, [{
		id: "trae", label: "Trae",
		run: async () => { throw new Error("Trae 登录无效或已过期（HTTP 401）"); }
	}], { force: true, now: day2 });
	const trae = failed.find((r) => r.id === "trae");
	check("failed check-in carries advice", trae?.state === "failed" && /Trae 登录过期/.test(String(trae?.advice)), JSON.stringify(trae));

	// Multi-account results merge per kind in the history.
	await runCheckin(home, [
		{ id: "qoder", label: "Qoder 主号", run: async () => ({ state: "already" }) },
		{ id: "qoder:2", label: "Qoder 小号", run: async () => ({ state: "signed", credit: 30 }) }
	], { force: true, now: new Date("2026-12-17T04:00:00Z") });
	const file2 = await loadCheckin(home);
	check("multi-account history merges per kind", file2.history["2026-12-17"].qoder.state === "signed" && file2.history["2026-12-17"].qoder.credit === 30, JSON.stringify(file2.history["2026-12-17"]));
	check("multi-account counts as one streak day", streakOf(file2, "qoder", new Date("2026-12-17T04:00:00Z")) === 3, String(streakOf(file2, "qoder", new Date("2026-12-17T04:00:00Z"))));
}

// ------------------------------------------------------------ WorkBuddy API
{
	const realFetch = globalThis.fetch;
	const calls = [];
	let response = null;
	globalThis.fetch = async (url, init) => {
		calls.push({ url: String(url), headers: init.headers, body: init.body });
		if (response !== null) return response();
		if (String(url).endsWith("checkin-activity-status")) {
			return new Response(JSON.stringify({ code: 0, data: { active: true, today_checked_in: false } }), { status: 200 });
		}
		if (String(url).endsWith("daily-checkin")) {
			return new Response(JSON.stringify({ code: 0, data: { credit: 50, streak_days: 3 } }), { status: 200 });
		}
		return new Response("{}", { status: 404 });
	};
	const cred = { access_token: "tok-" + "x".repeat(20), user_id: "u-1", enterprise_id: "e-1" };
	const result = await buddyCheckin(BUDDY_PRODUCTS.cn, cred);
	check("buddy check-in signs in and reports credit", result.state === "signed" && result.credit === 50, JSON.stringify(result));
	check("buddy sends the provider headers", calls[0]?.headers?.["X-Product-Code"] === "codebuddy" && calls[0]?.headers?.["X-Domain"] === "copilot.tencent.com" && calls[0]?.headers?.Authorization === `Bearer ${cred.access_token}`, JSON.stringify(calls[0]?.headers));
	check("buddy passes identity headers", calls[0]?.headers?.["X-User-Id"] === "u-1" && calls[0]?.headers?.["X-Enterprise-Id"] === "e-1" && calls[0]?.headers?.["X-Tenant-Id"] === "e-1", JSON.stringify(calls[0]?.headers));
	check("buddy hits both status and claim endpoints", calls.length === 2 && calls[0].url.includes("checkin-activity-status") && calls[1].url.includes("daily-checkin"), JSON.stringify(calls.map((c) => c.url)));

	calls.length = 0;
	response = () => new Response(JSON.stringify({ code: 0, data: { active: true, today_checked_in: true } }), { status: 200 });
	const already = await buddyCheckin(BUDDY_PRODUCTS.cn, cred);
	check("buddy skips the claim when already checked in", already.state === "already" && calls.length === 1, JSON.stringify({ already, calls: calls.length }));

	calls.length = 0;
	response = () => new Response(JSON.stringify({ code: 1002, msg: "无领取资格", data: null }), { status: 200 });
	const none = await buddyCheckin(BUDDY_PRODUCTS.cn, cred);
	check("buddy treats no-qualification as a benign no-task", none.state === "none" && /资格/.test(none.message ?? ""), JSON.stringify(none));

	response = () => new Response("", { status: 401 });
	let authError;
	try { await buddyCheckin(BUDDY_PRODUCTS.cn, cred); } catch (error) { authError = error; }
	check("buddy reports an auth failure clearly", authError !== undefined && /登录已失效/.test(String(authError.message)), String(authError));

	response = null;
	globalThis.fetch = realFetch;
}

// --------------------------------------------------------- state migration
{
	const fake = join(root, "migrate-home");
	await mkdir(join(fake, "state", LEGACY_PLUGIN_NAME), { recursive: true });
	await writeFile(join(fake, "state", LEGACY_PLUGIN_NAME, "settings.json"), JSON.stringify({ enabled: false, legacy: true }), "utf8");
	const previousHome = process.env.DSH_HOME;
	process.env.DSH_HOME = fake;
	const migrated = migrateLegacyState();
	const copied = JSON.parse(await readFile(join(stateDir(), "settings.json"), "utf8"));
	check("legacy state directory is migrated on first load", migrated === true && copied.legacy === true, `${migrated} / ${JSON.stringify(copied)}`);
	check("new state directory uses the new plugin name", stateDir().replace(/\\/g, "/").endsWith("/state/dsh-connect-all"), stateDir());
	check("migration is idempotent", migrateLegacyState() === false);
	if (previousHome === undefined) delete process.env.DSH_HOME;
	else process.env.DSH_HOME = previousHome;
}

// ------------------------------------------------------ check-in catalogue
{
	const ids = CHECKIN_SERVICES.map((s) => s.id);
	const expected = [
		"trae", "qoder", "doubao", "workbuddy", "officeace", "minimax", "lingxi", "dumate",
		"astudio", "codearts", "xiaohuanxiong", "teleagent", "lobsterai", "chatglm", "quwork"
	];
	check("catalog lists all 15 built-in services", CHECKIN_SERVICES.length === 15 && expected.every((id) => ids.includes(id)) && new Set(ids).size === 15, JSON.stringify(ids));
	check("catalog entries carry bilingual labels, hints and a valid how", CHECKIN_SERVICES.every((s) => s.labelZh && s.labelEn && s.hintZh && s.hintEn && ["local", "manual", "checkin-app"].includes(s.how)), JSON.stringify(CHECKIN_SERVICES.find((s) => !s.labelEn || !s.hintEn || !["local", "manual", "checkin-app"].includes(s.how)) ?? null));
	check("catalog marks the local auto check-ins", ["trae", "qoder", "doubao", "workbuddy", "officeace", "lobsterai", "chatglm", "quwork"].every((id) => CHECKIN_SERVICES.find((s) => s.id === id)?.how === "local"), JSON.stringify(CHECKIN_SERVICES.map((s) => [s.id, s.how])));
	check("catalog marks manual and check-in-app services", CHECKIN_SERVICES.find((s) => s.id === "minimax")?.how === "checkin-app" && ["lingxi", "dumate", "astudio", "codearts", "xiaohuanxiong", "teleagent"].every((id) => CHECKIN_SERVICES.find((s) => s.id === id)?.how === "manual"), JSON.stringify(CHECKIN_SERVICES.map((s) => [s.id, s.how])));

	const listed = await checkinServiceList();
	check("checkinServiceList returns an array with the built-ins", Array.isArray(listed) && listed.length >= 15 && listed.some((s) => s.id === "lobsterai"), JSON.stringify(listed.map((s) => s.id)));

	const catalogHome = join(root, "catalog-home");
	await mkdir(catalogHome, { recursive: true });
	await writeFile(join(catalogHome, "checkin-custom.json"), JSON.stringify({
		version: 1,
		services: [
			{ id: "my-sign", name: "我的签到", short: "我签" },
			{ id: "trae", name: "重复的内置服务" }
		]
	}), "utf8");
	const withCustom = await checkinServiceList({ DSH_CONNECT_ALL_HOME: catalogHome });
	const custom = withCustom.find((s) => s.id === "my-sign");
	check("checkinServiceList merges custom services without duplicating built-ins", custom?.how === "custom" && custom?.custom === true && custom?.labelZh === "我的签到" && withCustom.filter((s) => s.id === "trae").length === 1, JSON.stringify(custom));
}

// --------------------------------------------------------- LobsterAI check-in
{
	const dir = join(root, "lobster");
	await mkdir(dir, { recursive: true });
	const now = Date.now();
	const futureExp = Math.floor(now / 1000) + 30 * 86400;
	const token = makeJwt({ sub: "u-1", exp: futureExp });
	const dbPath = join(dir, "lobsterai.sqlite");
	if (DatabaseSync) {
		const db = new DatabaseSync(dbPath);
		db.exec("CREATE TABLE kv (key TEXT, value TEXT)");
		const put = db.prepare("INSERT INTO kv (key, value) VALUES (?, ?)");
		put.run("auth_tokens", JSON.stringify({ accessToken: token, refreshToken: "refresh-1" }));
		put.run("auth_user", JSON.stringify({ id: 42, nickname: "龙虾用户" }));
		put.run("installation_uuid", JSON.stringify("uuid-1"));
		put.run("keyfrom.attribution.v1", JSON.stringify({ firstKeyfrom: "official", latestKeyfrom: "official" }));
		db.close();
		const account = await readLobsterAccount({ dbPath });
		check("lobster reads the account from the client kv table", account.accessToken === token && account.refreshToken === "refresh-1" && account.userId === 42 && account.nickname === "龙虾用户" && account.uuid === "uuid-1" && account.firstKeyfrom === "official", JSON.stringify({ ...account, accessToken: "***", refreshToken: "***" }));
	}
	check("lobster decodes the JWT expiry", tokenExpiry(token) === futureExp * 1000 && decodeToken(token)?.sub === "u-1");
	check("lobster builds the refresh body", JSON.stringify(buildRefreshBody({ refreshToken: "r", firstKeyfrom: "f", latestKeyfrom: "l", uuid: "u", userId: 7, version: "1.2.3" })) === JSON.stringify({ refreshToken: "r", firstKeyfrom: "f", latestKeyfrom: "l", uuid: "u", userId: 7, version: "1.2.3" }));

	const account = { accessToken: token, refreshToken: "refresh-1", userId: 42, uuid: "uuid-1", firstKeyfrom: "official", latestKeyfrom: "official", clientVersion: "2026.10.30" };
	const stateHome = join(dir, "state");
	const calls = [];
	let claimed = false;
	const mock = async (url, init = {}) => {
		const u = new URL(String(url));
		calls.push({ url: String(url), path: u.pathname, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body });
		if (u.pathname === "/api/client-activities/slot") return jsonResponse({ code: 0, data: { activity: { activityCode: "act-1", configRevision: "rev-1" } } });
		if (u.pathname === "/api/client-activities/act-1/context") return jsonResponse({ code: 0, data: { state: { claimedToday: claimed, rewardCredits: 100 } } });
		if (u.pathname === "/api/client-activities/act-1/actions/check_in") {
			claimed = true;
			return jsonResponse({ code: 0, data: { state: { claimedToday: true, rewardCredits: 100 } } });
		}
		return jsonResponse({ code: 404, message: "not found" }, 404);
	};
	const signed = await lobsterCheckin(account, { fetch: mock, stateHome, baseUrl: "https://lobster.test", clientVersion: "2026.10.30", now });
	check("lobster signs in via slot → context → claim", signed.state === "signed" && signed.credit === 100 && calls.some((c) => c.path.endsWith("/actions/check_in") && c.method === "POST"), JSON.stringify(signed));
	check("lobster sends the bearer token and client headers", calls.length > 0 && calls.every((c) => c.headers.authorization === `Bearer ${token}`) && calls[0].headers["X-LobsterAI-Client-Version"] === "2026.10.30" && Boolean(calls[0].headers["X-LobsterAI-Client-Capabilities"]) && calls[0].url.includes("placement=desktop_sidebar"), JSON.stringify({ first: calls[0]?.url, headers: calls[0]?.headers ?? {} }));

	claimed = true;
	calls.length = 0;
	const already = await lobsterCheckin(account, { fetch: mock, stateHome, baseUrl: "https://lobster.test", clientVersion: "2026.10.30", now });
	check("lobster reports already when the context says claimed", already.state === "already" && !calls.some((c) => c.path.endsWith("/actions/check_in")), JSON.stringify({ already, calls: calls.map((c) => c.path) }));

	const authError = await lobsterCheckin(account, { fetch: async () => new Response("", { status: 401 }), stateHome, baseUrl: "https://lobster.test", now }).then(() => undefined, (error) => error);
	check("lobster reports an auth failure clearly", authError instanceof LobsterAuthError && /失效/.test(String(authError?.message)), String(authError));

	const freshExp = Math.floor(now / 1000) + 30 * 86400;
	const freshToken = makeJwt({ sub: "u-1", exp: freshExp });
	const expiredToken = makeJwt({ sub: "u-1", exp: Math.floor(now / 1000) - 3600 });
	const refreshCalls = [];
	const refreshMock = async (url, init = {}) => {
		const u = new URL(String(url));
		refreshCalls.push({ path: u.pathname, headers: init.headers ?? {}, body: init.body });
		if (u.pathname === "/api/auth/refresh") return jsonResponse({ code: 0, data: { accessToken: freshToken, refreshToken: "refresh-2" } });
		if (u.pathname === "/api/client-activities/slot") return jsonResponse({ code: 0, data: { activity: { activityCode: "act-1", configRevision: "rev-1" } } });
		if (u.pathname === "/api/client-activities/act-1/context") return jsonResponse({ code: 0, data: { state: { claimedToday: true, rewardCredits: 100 } } });
		return jsonResponse({ code: 404 }, 404);
	};
	const expiredAccount = { accessToken: expiredToken, refreshToken: "refresh-1", userId: 42, uuid: "uuid-1", firstKeyfrom: "official", latestKeyfrom: "official", clientVersion: "2026.10.30" };
	const refreshHome = join(dir, "refresh-state");
	const refreshed = await lobsterCheckin(expiredAccount, { fetch: refreshMock, stateHome: refreshHome, baseUrl: "https://lobster.test", now });
	const cache = JSON.parse(await readFile(join(refreshHome, "lobsterai-token.json"), "utf8"));
	const refreshBody = JSON.parse(refreshCalls[0]?.body ?? "{}");
	check("lobster refreshes an expired token before checking in", refreshed.state === "already" && refreshCalls.filter((c) => c.path === "/api/auth/refresh").length === 1 && refreshBody.refreshToken === "refresh-1" && refreshBody.version === "2026.10.30" && refreshBody.uuid === "uuid-1", JSON.stringify({ refreshed, paths: refreshCalls.map((c) => c.path) }));
	check("lobster caches the refreshed token under the plugin state dir", cache.accessToken === freshToken && cache.sourceRefreshToken === "refresh-1" && cache.refreshToken === "refresh-2", JSON.stringify({ ...cache, accessToken: "***" }));
	await lobsterCheckin(expiredAccount, { fetch: refreshMock, stateHome: refreshHome, baseUrl: "https://lobster.test", now });
	check("lobster reuses the cached token instead of refreshing again", refreshCalls.filter((c) => c.path === "/api/auth/refresh").length === 1, String(refreshCalls.filter((c) => c.path === "/api/auth/refresh").length));
	check("lobster sends the refreshed token after the cache hit", refreshCalls.at(-1)?.headers?.authorization === `Bearer ${freshToken}`, JSON.stringify(refreshCalls.at(-1)?.headers ?? {}));

	const deadError = await lobsterCheckin({ ...expiredAccount, refreshToken: "refresh-dead" }, { fetch: async () => jsonResponse({ code: 40101, message: "refresh token expired" }), stateHome: join(dir, "dead-state"), baseUrl: "https://lobster.test", now }).then(() => undefined, (error) => error);
	check("lobster surfaces a terminal refresh failure as an auth error", deadError instanceof LobsterAuthError && /失效/.test(String(deadError?.message)), String(deadError));
}

// ---------------------------------------------------------- ChatGLM check-in
{
	const dir = join(root, "chatglm");
	await mkdir(dir, { recursive: true });
	const now = Date.now();
	const token = makeJwt({ exp: Math.floor(now / 1000) + 3600, device_id: "dev-1" });
	const cookiesPath = join(dir, "Cookies");
	if (DatabaseSync) {
		const db = new DatabaseSync(cookiesPath);
		db.exec("CREATE TABLE cookies (name TEXT, value TEXT)");
		const put = db.prepare("INSERT INTO cookies (name, value) VALUES (?, ?)");
		put.run("chatglm_token", token);
		put.run("chatglm_refresh_token", "refresh-1");
		db.close();
		const tokens = await readChatglmCookies({ cookiesPath });
		check("chatglm reads the token cookies from the client cookie store", tokens.access === token && tokens.refresh === "refresh-1", JSON.stringify({ ...tokens, access: "***" }));
	}

	const ts = signTimestamp(1700000000000);
	const clock = "1700000000000";
	const digits = clock.split("").map(Number);
	const moving = digits[digits.length - 2];
	const expectedTs = clock.slice(0, -2) + String((digits.reduce((a, b) => a + b, 0) - moving) % 10) + clock.slice(-1);
	check("chatglm derives the signed timestamp", ts === expectedTs, `${ts} / ${expectedTs}`);
	const headers = signedHeaders({ token, deviceId: "dev-1", now: 1700000000000, nonce: "nonce-1" });
	const expectedSign = createHash("md5").update(`${ts}-nonce-1-${CHATGLM_SIGN_SECRET}`).digest("hex");
	check("chatglm signs requests with timestamp + nonce + secret", headers["X-Timestamp"] === ts && headers["X-Nonce"] === "nonce-1" && headers["X-Sign"] === expectedSign && headers.Authorization === `Bearer ${token}` && headers["X-Device-Id"] === "dev-1", JSON.stringify({ ...headers, Authorization: "***" }));

	const account = { access: token, refresh: "refresh-1" };
	const stateHome = join(dir, "state");
	const calls = [];
	const mock = async (url, init = {}) => {
		const u = new URL(String(url));
		calls.push({ path: u.pathname, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body });
		if (u.pathname === "/chatglm/member-api/member/daily_login_score") return jsonResponse({ status: 0, message: "签到成功", result: { score: 200 } });
		return jsonResponse({ status: 404 }, 404);
	};
	const signed = await chatglmCheckin(account, { fetch: mock, stateHome, now, apiOrigin: "https://chatglm.test" });
	check("chatglm signs in and reports the reward", signed.state === "signed" && signed.credit === 200 && calls.length === 1 && calls[0].method === "POST" && calls[0].path === "/chatglm/member-api/member/daily_login_score", JSON.stringify({ signed, calls: calls.map((c) => c.path) }));
	check("chatglm sends the access token and signature headers", calls[0]?.headers?.Authorization === `Bearer ${token}` && typeof calls[0]?.headers?.["X-Sign"] === "string" && calls[0]?.headers?.["X-App-Platform"] === "win" && calls[0]?.body === "{}", JSON.stringify({ headers: calls[0]?.headers ?? {}, body: calls[0]?.body }));

	const already = await chatglmCheckin(account, { fetch: async () => jsonResponse({ status: 10001, message: "今日已领取" }), stateHome, now, apiOrigin: "https://chatglm.test" });
	check("chatglm treats status 10001 as already claimed", already.state === "already", JSON.stringify(already));
	const authError = await chatglmCheckin(account, { fetch: async () => new Response("", { status: 401 }), stateHome, now, apiOrigin: "https://chatglm.test" }).then(() => undefined, (error) => error);
	check("chatglm reports an auth failure clearly", authError instanceof ChatglmAuthError && /失效/.test(String(authError?.message)), String(authError));

	const freshToken = makeJwt({ exp: Math.floor(now / 1000) + 3600, device_id: "dev-1" });
	const expiredToken = makeJwt({ exp: Math.floor(now / 1000) - 3600, device_id: "dev-1" });
	const refreshCalls = [];
	const refreshMock = async (url, init = {}) => {
		const u = new URL(String(url));
		refreshCalls.push({ path: u.pathname, headers: init.headers ?? {} });
		if (u.pathname === "/chatglm/user-api/user/refresh") return jsonResponse({ status: 0, message: "ok", result: { access_token: freshToken, refresh_token: "refresh-2" } });
		if (u.pathname === "/chatglm/member-api/member/daily_login_score") return jsonResponse({ status: 0, message: "签到成功", result: { score: 50 } });
		return jsonResponse({ status: 404 }, 404);
	};
	const refreshHome = join(dir, "refresh-state");
	const refreshed = await chatglmCheckin({ access: expiredToken, refresh: "refresh-1" }, { fetch: refreshMock, stateHome: refreshHome, now, apiOrigin: "https://chatglm.test" });
	const cache = JSON.parse(await readFile(join(refreshHome, "chatglm-token.json"), "utf8"));
	const refreshCall = refreshCalls.find((c) => c.path === "/chatglm/user-api/user/refresh");
	const dailyCall = refreshCalls.find((c) => c.path === "/chatglm/member-api/member/daily_login_score");
	check("chatglm refreshes an expired token before claiming", refreshed.state === "signed" && refreshed.credit === 50 && refreshCall?.headers?.Authorization === "Bearer refresh-1" && refreshCall?.headers?.["X-Device-Id"] === "dev-1" && dailyCall?.headers?.Authorization === `Bearer ${freshToken}`, JSON.stringify({ refreshed, paths: refreshCalls.map((c) => c.path) }));
	check("chatglm caches the refreshed token under the plugin state dir", cache.access === freshToken && cache.sourceCookie === expiredToken && cache.refresh === "refresh-2", JSON.stringify({ ...cache, access: "***" }));
	refreshCalls.length = 0;
	const second = await chatglmCheckin({ access: expiredToken, refresh: "refresh-1" }, { fetch: refreshMock, stateHome: refreshHome, now, apiOrigin: "https://chatglm.test" });
	check("chatglm reuses the cached token instead of refreshing again", second.state === "signed" && !refreshCalls.some((c) => c.path === "/chatglm/user-api/user/refresh") && refreshCalls.some((c) => c.path.endsWith("daily_login_score") && c.headers.Authorization === `Bearer ${freshToken}`), JSON.stringify({ second, paths: refreshCalls.map((c) => c.path) }));

	const deadError = await chatglmCheckin({ access: expiredToken, refresh: "dead" }, {
		fetch: async (url) => {
			const path = new URL(String(url)).pathname;
			if (path === "/chatglm/user-api/user/refresh") return jsonResponse({ status: 401, message: "invalid refresh token" });
			return jsonResponse({ status: 404 }, 404);
		},
		stateHome: join(dir, "dead-state"), now, apiOrigin: "https://chatglm.test"
	}).then(() => undefined, (error) => error);
	check("chatglm surfaces a failed refresh as an auth error", deadError instanceof ChatglmAuthError && /失效/.test(String(deadError?.message)), String(deadError));
}

// ----------------------------------------------------------- QuWork check-in
{
	const parsedSession = parseQuworkSession({ accessToken: "platform-token", llmToken: "llm-token", user: { display_name: "工作用户" } });
	check("quwork parses the platform token and display name", parsedSession?.accessToken === "platform-token" && parsedSession?.displayName === "工作用户" && parsedSession?.llmToken === "llm-token", JSON.stringify(parsedSession));

	const dir = join(root, "quwork");
	await mkdir(dir, { recursive: true });
	const dbPath = join(dir, "qurwork-desktop.sqlite");
	if (DatabaseSync) {
		const db = new DatabaseSync(dbPath);
		db.exec("CREATE TABLE auth_session (id INTEGER PRIMARY KEY, session_json TEXT)");
		db.prepare("INSERT INTO auth_session (session_json) VALUES (?)").run(JSON.stringify({ accessToken: "platform-token", llmToken: "llm-token", user: { display_name: "工作用户", username: "quwork-user" }, expiresAt: Date.now() + 86400000 }));
		db.close();
		const endpointConfigPath = join(dir, "endpoint.json");
		await writeFile(endpointConfigPath, JSON.stringify({ apiBaseUrl: "https://custom.example/v1/" }), "utf8");
		const session = await readQuworkSession({ dbPath, endpointConfigPath });
		check("quwork reads the platform session from auth_session", session.accessToken === "platform-token" && session.displayName === "工作用户" && session.accountBaseUrl === "https://custom.example", JSON.stringify({ ...session, accessToken: "***" }));
	}

	const creds = { accessToken: "platform-token", accountBaseUrl: "https://llm.test" };
	const calls = [];
	const mock = async (url, init = {}) => {
		const u = new URL(String(url));
		calls.push({ path: u.pathname, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body });
		if (u.pathname === "/api/user/daily-reward/status") return jsonResponse({ success: true, data: { can_claim: true, claimed: false, points: 100, consecutive_days: 3 } });
		if (u.pathname === "/api/user/daily-reward/claim") return jsonResponse({ success: true, message: "领取成功", data: { points: 100, consecutive_days: 4 } });
		return jsonResponse({}, 404);
	};
	const signed = await quworkCheckin(creds, { fetch: mock });
	check("quwork claims the daily reward after reading the status", signed.state === "signed" && signed.credit === 100 && calls.length === 2 && calls[0].path === "/api/user/daily-reward/status" && calls[1].path === "/api/user/daily-reward/claim" && calls[1].method === "POST", JSON.stringify({ signed, calls: calls.map((c) => `${c.method} ${c.path}`) }));
	check("quwork sends the platform bearer token", calls.every((c) => c.headers?.authorization === "Bearer platform-token"), JSON.stringify(calls.map((c) => c.headers?.authorization)));

	calls.length = 0;
	const alreadyStatus = await quworkCheckin(creds, {
		fetch: async (url) => {
			calls.push({ path: new URL(String(url)).pathname });
			return jsonResponse({ success: true, data: { can_claim: false, claimed: true, points: 100 } });
		}
	});
	check("quwork skips the claim when the status says already claimed", alreadyStatus.state === "already" && calls.length === 1, JSON.stringify({ alreadyStatus, calls: calls.map((c) => c.path) }));

	const claimFalse = await quworkCheckin(creds, {
		fetch: async (url) => {
			const path = new URL(String(url)).pathname;
			if (path.endsWith("/status")) return jsonResponse({ success: true, data: { can_claim: true, claimed: false } });
			return jsonResponse({ success: false, message: "当前没有可领取的奖励" });
		}
	});
	check("quwork treats a success:false claim as already claimed", claimFalse.state === "already", JSON.stringify(claimFalse));

	const authError = await quworkCheckin(creds, { fetch: async () => new Response("", { status: 401 }) }).then(() => undefined, (error) => error);
	check("quwork reports an auth failure clearly", authError instanceof QuWorkAuthError && /失效/.test(String(authError?.message)), String(authError));
	const missing = await quworkCheckin({}, { fetch: async () => jsonResponse({}) }).then(() => undefined, (error) => error);
	check("quwork rejects a session without the platform token", missing instanceof QuWorkAuthError && /失效/.test(String(missing?.message)), String(missing));
}

// ------------------------------------------ localCheckers wiring + advice
{
	const localRoot = join(root, "local-home");
	const fakeHome = join(localRoot, "home");
	const roaming = join(fakeHome, "AppData", "Roaming");
	const fakeDsh = join(fakeHome, ".dsh");
	await mkdir(fakeDsh, { recursive: true });
	const now = Date.now();
	const jwtToken = makeJwt({ exp: Math.floor(now / 1000) + 7 * 86400, device_id: "dev-1" });
	if (DatabaseSync) {
		await mkdir(join(roaming, "LobsterAI"), { recursive: true });
		const lobsterDb = new DatabaseSync(join(roaming, "LobsterAI", "lobsterai.sqlite"));
		lobsterDb.exec("CREATE TABLE kv (key TEXT, value TEXT)");
		lobsterDb.prepare("INSERT INTO kv (key, value) VALUES (?, ?)").run("auth_tokens", JSON.stringify({ accessToken: jwtToken, refreshToken: "refresh-1" }));
		lobsterDb.prepare("INSERT INTO kv (key, value) VALUES (?, ?)").run("auth_user", JSON.stringify({ id: 1, nickname: "龙虾用户" }));
		lobsterDb.close();

		await mkdir(join(roaming, "chatglm", "Network"), { recursive: true });
		const chatglmDb = new DatabaseSync(join(roaming, "chatglm", "Network", "Cookies"));
		chatglmDb.exec("CREATE TABLE cookies (name TEXT, value TEXT)");
		chatglmDb.prepare("INSERT INTO cookies (name, value) VALUES (?, ?)").run("chatglm_token", jwtToken);
		chatglmDb.prepare("INSERT INTO cookies (name, value) VALUES (?, ?)").run("chatglm_refresh_token", "refresh-1");
		chatglmDb.close();

		await mkdir(join(roaming, "qurwork-desktop"), { recursive: true });
		const quworkDb = new DatabaseSync(join(roaming, "qurwork-desktop", "qurwork-desktop.sqlite"));
		quworkDb.exec("CREATE TABLE auth_session (id INTEGER PRIMARY KEY, session_json TEXT)");
		quworkDb.prepare("INSERT INTO auth_session (session_json) VALUES (?)").run(JSON.stringify({ accessToken: "platform-token", llmToken: "llm-token", user: { display_name: "工作用户" } }));
		quworkDb.close();
	}
	const previous = {};
	for (const key of ["DSH_HOME", "DSH_CONNECT_ALL_HOME", "APPDATA", "DSH_CONNECT_LOCAL_HOME"]) previous[key] = process.env[key];
	process.env.DSH_HOME = fakeDsh;
	process.env.DSH_CONNECT_ALL_HOME = join(localRoot, "plugin-state");
	process.env.APPDATA = roaming;
	delete process.env.DSH_CONNECT_LOCAL_HOME;
	try {
		const checkers = await localCheckers({ userHome: fakeHome, dshHome: fakeDsh, stateHome: join(localRoot, "plugin-state"), platform: "win32", now, browsers: false });
		const byId = new Map(checkers.map((c) => [c.id, c]));
		check("localCheckers adds lobsterai, chatglm and quwork checkers", ["lobsterai", "chatglm", "quwork"].every((id) => byId.has(id)), JSON.stringify(checkers.map((c) => c.id)));
		check("localCheckers labels the new checkers", byId.get("lobsterai")?.label === "LobsterAI（龙虾用户）" && byId.get("chatglm")?.label === "智谱清言" && byId.get("quwork")?.label === "QuWork（工作用户）", JSON.stringify(["lobsterai", "chatglm", "quwork"].map((id) => byId.get(id)?.label)));

		const callPaths = [];
		const fetchMock = async (url) => {
			const u = new URL(String(url));
			callPaths.push(u.pathname);
			if (u.pathname === "/api/client-activities/slot") return jsonResponse({ code: 0, data: { activity: { activityCode: "act-1", configRevision: "rev-1" } } });
			if (u.pathname === "/api/client-activities/act-1/context") return jsonResponse({ code: 0, data: { state: { claimedToday: true } } });
			return jsonResponse({}, 404);
		};
		const wired = await localCheckers({ userHome: fakeHome, dshHome: fakeDsh, stateHome: join(localRoot, "plugin-state"), platform: "win32", now, browsers: false, fetch: fetchMock });
		const wiredById = new Map(wired.map((c) => [c.id, c]));
		const runResult = await wiredById.get("lobsterai")?.run();
		check("localCheckers passes an injectable fetch through to the checker", runResult?.state === "already" && callPaths.includes("/api/client-activities/slot"), JSON.stringify({ runResult, callPaths }));

		const emptyHome = join(root, "empty-home");
		await mkdir(emptyHome, { recursive: true });
		const emptyCheckers = await localCheckers({ userHome: emptyHome, dshHome: join(emptyHome, ".dsh"), stateHome: join(root, "empty-state"), platform: "win32", now, browsers: false });
		check("localCheckers skips missing client logins", !emptyCheckers.some((c) => ["lobsterai", "chatglm", "quwork"].includes(c.id)), JSON.stringify(emptyCheckers.map((c) => c.id)));
	} finally {
		for (const [key, value] of Object.entries(previous)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}

	const authPatterns = { lobsterai: /LobsterAI/, chatglm: /智谱清言|ChatGLM/, quwork: /QuWork/ };
	const authCases = [
		["lobsterai", "LobsterAI 登录已失效（HTTP 401）"],
		["chatglm", "智谱清言登录已失效"],
		["quwork", "QuWork 登录已失效"]
	];
	check("advice covers the new services' auth failures", authCases.every(([id, message]) => authPatterns[id].test(checkinAdvice(id, message))), JSON.stringify(authCases.map(([id, message]) => checkinAdvice(id, message))));
	const netCases = [
		["lobsterai:2", "连不上 LobsterAI（network）：fetch failed"],
		["chatglm", "连不上智谱清言（network）：fetch failed"],
		["quwork", "连不上 QuWork（network）：fetch failed"]
	];
	check("advice covers the new services' network failures", netCases.every(([id, message]) => authPatterns[id.split(":")[0]].test(checkinAdvice(id, message))), JSON.stringify(netCases.map(([id, message]) => checkinAdvice(id, message))));
}

await rm(root, { recursive: true, force: true });
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
