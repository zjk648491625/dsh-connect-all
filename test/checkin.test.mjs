// Check-in history / streaks, the WorkBuddy billing protocol and the
// pre-rename state migration. Pure unit tests against a temp directory.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runCheckin, loadCheckin, streakOf, totalCreditOf } from "../lib/checkin/index.js";
import { buddyCheckin, BUDDY_PRODUCTS } from "../lib/checkin/buddy.js";
import { LEGACY_PLUGIN_NAME, migrateLegacyState, stateDir } from "../lib/paths.js";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
	if (cond) { passed += 1; console.log("  PASS", name); }
	else { failed += 1; console.log("  FAIL", name, detail ?? ""); }
};

const root = await mkdtemp(join(tmpdir(), "flapi-checkin-"));
const home = join(root, "home");
await mkdir(home, { recursive: true });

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

await rm(root, { recursive: true, force: true });
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
