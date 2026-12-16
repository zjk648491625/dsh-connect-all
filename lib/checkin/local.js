/**
 * Check-in for the local client/CLI sources the hub detects.
 *
 * The ported check-in framework already knows how to sign in Trae, Qoder and
 * Doubao — it just needs a checker per account discovered on this machine.
 * Trae reads the desktop app / CLI login directly; Qoder reads the saved
 * personal access tokens; Doubao reads stored cookies (secrets.json) or the
 * signed-in cookie jar of a local Chromium browser / Doubao Work.
 *
 * @module dsh-connect-all/checkin/local
 */

import { createHash } from "node:crypto";
import { access, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { findTraeCredentials, traeCheckin } from "./trae.js";
import { qoderCheckin } from "./qoder.js";
import { doubaoCheckin } from "./doubao.js";
import { buddyCheckers } from "./buddy.js";
import { readLobsterAccount, lobsterCheckin } from "./lobsterai.js";
import { readChatglmCookies, chatglmCheckin } from "./chatglm.js";
import { readQuworkSession, quworkCheckin } from "./quwork.js";
import {
	officeAceClaim, officeAceExpiring, refreshOfficeAce
} from "./officeace.js";
import { loadDoubaos, loadOfficeAces, loadQoders, updateOfficeAce } from "./accounts.js";
import { findDoubaoLogins, readDoubaoCookie } from "./browser-cookies.js";

async function readJson(path) {
	try { return JSON.parse(await readFile(path, "utf8")); } catch { return undefined; }
}

/** First of `paths` that exists on disk, or undefined. */
async function firstExisting(paths) {
	for (const path of paths) {
		try {
			await access(path);
			return path;
		} catch {
			// Try the next candidate.
		}
	}
	return undefined;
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
	const env = options.env ?? process.env;
	const fetchOption = options.fetch ? { fetch: options.fetch } : {};
	// Where the desktop clients keep their roaming data. An isolated/test home
	// must not fall through to this machine's real %APPDATA%; the real profile
	// prefers APPDATA (Windows) and also checks the XDG-style fallback.
	const isolated = options.userHome !== undefined || process.env.DSH_CONNECT_LOCAL_HOME !== undefined;
	const appDataRoots = isolated
		? [join(userHome, "AppData", "Roaming"), join(userHome, ".config")]
		: [...new Set([
			env.APPDATA,
			platform === "win32" ? join(userHome, "AppData", "Roaming") : undefined,
			join(userHome, ".config")
		].filter((root) => typeof root === "string" && root.length > 0))];
	const list = [];

	// ---- Trae (one checker per account) ------------------------------------
	try {
		const creds = [];
		const seenTokens = new Set();
		try {
			// The dsh-connect-trae plugin keeps its own copy at <DSH_HOME>/.trae-auth.<region>.json;
			// the CN one uses the same api.trae.cn check-in endpoint.
			const names = (await readdir(dshHome)).filter((n) => /^\.trae-auth\.(?:cn|solocn)\.json$/.test(n));
			for (const file of names) {
				const doc = await readJson(join(dshHome, file));
				const list = Array.isArray(doc?.credentials) ? doc.credentials : (doc?.credential ? [doc.credential] : []);
				for (const cred of list) {
					const token = typeof cred?.accessToken === "string" ? cred.accessToken : "";
					if (token.split(".").length !== 3 || seenTokens.has(token)) continue;
					const exp = Number(cred?.expiresAtMs);
					if (Number.isFinite(exp) && exp > 0 && exp <= now) continue;
					seenTokens.add(token);
					creds.push({
						token, deviceId: "",
						...(cred?.userId !== undefined && cred.userId !== null && String(cred.userId) !== "" ? { accountId: String(cred.userId) } : {}),
						source: "dsh-connect-trae"
					});
				}
			}
		} catch { /* no dsh-connect-trae copy */ }
		for (const cred of await findTraeCredentials(userHome)) {
			if (!cred.token || seenTokens.has(cred.token)) continue;
			seenTokens.add(cred.token);
			creds.push(cred);
		}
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

	// ---- WorkBuddy (CN: vault sign-in + manually added tokens) ------------
	try {
		const buddies = await buddyCheckers({ dshHome, manual: true });
		for (const checker of buddies) list.push(checker);
	} catch { /* no WorkBuddy accounts */ }

	// ---- OfficeAce (Huawei Cloud): renew if needed, then claim -----------
	if (stateHome !== undefined) {
		try {
			const acctCtx = { paths: { home: stateHome } };
			const officeaces = await loadOfficeAces(acctCtx);
			officeaces.forEach((account, index) => {
				list.push({
					id: index === 0 ? "officeace" : `officeace:${index + 1}`,
					label: account.name ? `OfficeAce（${account.name}）` : "OfficeAce（华为云）",
					run: async () => {
						let cred = account.cred;
						if (officeAceExpiring(cred)) {
							cred = await refreshOfficeAce(cred);
							// The refresh token is single-use: persist the rotated token first.
							await updateOfficeAce(acctCtx, account.id, cred);
						}
						const result = await officeAceClaim(cred);
						return { state: result.state, ...(result.credit !== undefined ? { credit: result.credit } : {}) };
					}
				});
			});
		} catch { /* no OfficeAce accounts */ }
	}

	// ---- LobsterAI (client login in the SQLite kv table) -------------------
	try {
		const dbPath = await firstExisting(appDataRoots.map((root) => join(root, "LobsterAI", "lobsterai.sqlite")));
		if (dbPath !== undefined) {
			const loopbackPath = await firstExisting(appDataRoots.map((root) => join(root, "LobsterAI", "openclaw", "loopback-state.json")));
			const account = await readLobsterAccount({ dbPath, loopbackPath });
			if (account.accessToken || account.refreshToken) {
				list.push({
					id: "lobsterai",
					label: account.nickname ? `LobsterAI（${account.nickname}）` : "LobsterAI",
					run: () => lobsterCheckin(account, { stateHome, now, ...fetchOption })
				});
			}
		}
	} catch { /* no LobsterAI login on this machine */ }

	// ---- 智谱清言 (client cookies in the Chromium cookie store) ------------
	try {
		const cookiesPath = await firstExisting(appDataRoots.map((root) => join(root, "chatglm", "Network", "Cookies")));
		if (cookiesPath !== undefined) {
			const tokens = await readChatglmCookies({ cookiesPath });
			if (tokens.access || tokens.refresh) {
				list.push({
					id: "chatglm",
					label: "智谱清言",
					run: () => chatglmCheckin(tokens, { stateHome, now, ...fetchOption })
				});
			}
		}
	} catch { /* no 智谱清言 login on this machine */ }

	// ---- QuWork (client session in auth_session.session_json) --------------
	try {
		const dbPath = await firstExisting(appDataRoots.map((root) => join(root, "qurwork-desktop", "qurwork-desktop.sqlite")));
		if (dbPath !== undefined) {
			const endpointConfigPath = await firstExisting(appDataRoots.map((root) => join(root, "qurwork-desktop", "quwork-api-endpoint-config-cache.json")));
			const session = await readQuworkSession({ dbPath, endpointConfigPath });
			if (session.accessToken) {
				list.push({
					id: "quwork",
					label: session.displayName ? `QuWork（${session.displayName}）` : "QuWork",
					run: () => quworkCheckin(session, { now, ...fetchOption })
				});
			}
		}
	} catch { /* no QuWork login on this machine */ }

	return list;
}
