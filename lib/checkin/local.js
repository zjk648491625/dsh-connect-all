/**
 * Check-in for the local client/CLI sources the hub detects.
 *
 * The ported check-in framework already knows how to sign in Trae, Qoder and
 * Doubao — it just needs a checker per account discovered on this machine.
 * Trae reads the desktop app / CLI login directly; Qoder reads the saved
 * personal access tokens; Doubao reads stored cookies (secrets.json) or the
 * signed-in cookie jar of a local Chromium browser / Doubao Work.
 *
 * @module dsh-connect-freellmapi/checkin/local
 */

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { findTraeCredentials, traeCheckin } from "./trae.js";
import { qoderCheckin } from "./qoder.js";
import { doubaoCheckin } from "./doubao.js";
import { loadDoubaos, loadQoders } from "./accounts.js";
import { findDoubaoLogins, readDoubaoCookie } from "./browser-cookies.js";

async function readJson(path) {
	try { return JSON.parse(await readFile(path, "utf8")); } catch { return undefined; }
}

/** Saved Qoder PATs from `.qoder-accounts.<region>.json` files. */
async function savedQoderAccounts(dshHome) {
	const out = [];
	let names = [];
	try { names = (await readdir(dshHome)).filter((n) => /^\.qoder-accounts\.\w+\.json$/.test(n)); } catch { return out; }
	for (const file of names) {
		const region = file.replace(/^\.qoder-accounts\./, "").replace(/\.json$/, "");
		const doc = await readJson(join(dshHome, file));
		for (const acct of Array.isArray(doc?.accounts) ? doc.accounts : []) {
			if (typeof acct?.pat !== "string" || acct.pat.trim().length < 20) continue;
			out.push({
				region: region === "intl" || region === "ai" ? "intl" : "cn",
				pat: acct.pat.trim(),
				name: typeof acct.accountName === "string" && acct.accountName ? acct.accountName : (typeof acct.id === "string" ? acct.id : "")
			});
		}
	}
	return out;
}

/**
 * Build the check-in checkers for local sources.
 *
 * @param {object} options
 * @param {string} [options.userHome] user home (desktop app / browser data)
 * @param {string} [options.dshHome] DSH home (`.qoder-accounts.*.json`)
 * @param {string} [options.stateHome] plugin state dir (secrets.json / check-in file)
 * @param {object} [options.ctx] context passed to `loadSecrets`-based helpers
 * @param {string} [options.platform] `process.platform` override
 * @param {number} [options.now] timestamp override
 * @param {boolean} [options.browsers] whether to inspect browser cookie jars (default true)
 */
export async function localCheckers(options = {}) {
	const userHome = options.userHome ?? homedir();
	const dshHome = options.dshHome ?? join(userHome, ".dsh");
	const stateHome = options.stateHome;
	const platform = options.platform ?? process.platform;
	const now = options.now ?? Date.now();
	const list = [];

	// ---- Trae (one checker per account) ------------------------------------
	try {
		const creds = await findTraeCredentials(userHome);
		creds.forEach((cred, index) => {
			const label = cred.accountId ? `Trae（${cred.source ?? "本机"}）` : "Trae";
			list.push({
				id: index === 0 ? "trae" : `trae:${index + 1}`,
				label,
				run: () => traeCheckin(cred)
			});
		});
	} catch { /* no Trae on this machine */ }

	// ---- Qoder (saved PATs: our secrets first, then the account files) ---
	const qoders = [];
	if (stateHome !== undefined) {
		try {
			const stored = await loadQoders({ paths: { home: stateHome } });
			for (const q of stored ?? []) {
				if (typeof q?.pat === "string" && q.pat.trim().length >= 20) {
					qoders.push({ region: q.region === "intl" ? "intl" : "cn", pat: q.pat.trim(), name: q.name ?? "" });
				}
			}
		} catch { /* no stored secrets */ }
	}
	const seenPat = new Set(qoders.map((q) => q.pat));
	for (const acct of await savedQoderAccounts(dshHome)) {
		if (seenPat.has(acct.pat)) continue;
		seenPat.add(acct.pat);
		qoders.push(acct);
	}
	qoders.forEach((q, index) => {
		list.push({
			id: index === 0 ? "qoder" : `qoder:${index + 1}`,
			label: q.name ? `Qoder（${q.name}）` : "Qoder",
			run: () => qoderCheckin(q.pat, q.region)
		});
	});

	// ---- Doubao (stored cookies, then browser / Doubao Work logins) --------
	const doubaos = [];
	if (stateHome !== undefined) {
		try {
			const stored = await loadDoubaos({ paths: { home: stateHome } });
			for (const d of stored ?? []) {
				if (typeof d?.cookie === "string" && d.cookie.trim().length > 0) {
					doubaos.push({ cookie: d.cookie.trim(), seed: d.seed ?? "stored", name: d.name ?? "" });
				}
			}
		} catch { /* no stored secrets */ }
	}
	if (options.browsers !== false && doubaos.length === 0) {
		try {
			const logins = await findDoubaoLogins(userHome, platform, now);
			const seenLabels = new Set();
			for (const login of logins) {
				if (seenLabels.has(login.label)) continue;
				try {
					const cookie = await readDoubaoCookie(login, platform, now);
					if (typeof cookie !== "string" || cookie.trim().length === 0) continue;
					seenLabels.add(login.label);
					const cookieText = cookie.trim();
					doubaos.push({
						cookie: cookieText,
						seed: createHash("sha256").update(cookieText).digest("hex").slice(0, 16),
						name: login.label
					});
				} catch { /* keychain/DPAPI refused: skip this browser */ }
			}
		} catch { /* no Chromium cookie store */ }
	}
	doubaos.forEach((d, index) => {
		list.push({
			id: index === 0 ? "doubao" : `doubao:${index + 1}`,
			label: d.name ? `豆包（${d.name}）` : "豆包",
			run: () => doubaoCheckin(d.cookie, d.seed)
		});
	});

	return list;
}
