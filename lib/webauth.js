/**
 * Browser sign-in for vendors that only issue credentials through a web page.
 *
 * Some vendors have no dashboard API key worth copying by hand: you sign in in
 * a browser and the console holds a token. The hub closes that gap generically:
 *
 *  1. it opens the vendor's sign-in page (or the user copies a link);
 *  2. a loopback listener waits for the redirect back, or the user pastes the
 *     resulting token / callback URL;
 *  3. the token is stored against the vendor like any other credential.
 *
 * Nothing vendor-specific is hard-coded beyond the authorize URL and where the
 * token sits in the redirect (`query`/`fragment` parameter name). The flow is
 * opt-in per vendor, so a vendor without it simply uses an API key.
 *
 * @module dsh-connect-freellmapi/webauth
 */

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";

/** How long one pending sign-in waits for the browser. */
const PENDING_TTL_MS = 10 * 60_000;

/** Open a URL in the OS default browser. */
export function openBrowser(url) {
	const safe = typeof url === "string" && /^https?:\/\//i.test(url) ? url : "";
	if (safe.length === 0) return false;
	try {
		let child;
		if (process.platform === "win32") child = spawn("cmd", ["/c", "start", "", safe], { detached: true, stdio: "ignore" });
		else if (process.platform === "darwin") child = spawn("open", [safe], { detached: true, stdio: "ignore" });
		else child = spawn("xdg-open", [safe], { detached: true, stdio: "ignore" });
		child.on("error", () => {});
		child.unref();
		return true;
	} catch {
		return false;
	}
}

/** Pull the credential out of a redirect URL or a bare token. */
export function extractToken(input, { param = "token" } = {}) {
	if (typeof input !== "string") return "";
	const text = input.trim();
	if (text.length === 0) return "";
	if (!/^https?:\/\//i.test(text)) return text; // pasted the token itself
	try {
		const url = new URL(text);
		const fromQuery = url.searchParams.get(param) ?? url.searchParams.get("access_token") ?? url.searchParams.get("code");
		if (typeof fromQuery === "string" && fromQuery.length > 0) return fromQuery;
		const hash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
		if (hash.length > 0) {
			const params = new URLSearchParams(hash);
			const fromHash = params.get(param) ?? params.get("access_token");
			if (typeof fromHash === "string" && fromHash.length > 0) return fromHash;
		}
	} catch { /* not a URL; treat the whole string as the token */ }
	return text;
}

/** A page the browser lands on after a successful sign-in. */
const DONE_PAGE = `<!doctype html><meta charset="utf-8"><title>已授权</title>
<style>body{font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#0f1720;color:#e6edf3}
.card{max-width:420px;padding:28px 32px;border-radius:14px;background:#161d26;border:1px solid #232c38;text-align:center}
h1{font-size:17px;margin:0 0 8px}p{margin:0;color:#9aa7b4;font-size:13px}</style>
<div class="card"><h1>已收到授权</h1><p>可以关闭这个页面，回到 DeepSeek Harness 继续。</p></div>`;

/**
 * Pending browser sign-ins, keyed by a one-shot id. The Host keeps them so the
 * page only ever holds the id.
 */
export class SignInRegistry {
	#pending = new Map();

	/** Start a sign-in; returns the id plus the URL to open. */
	start({ vendor, authorizeUrl, port = 0 }) {
		const id = randomUUID();
		const record = {
			id, vendor, createdAt: Date.now(), port,
			token: undefined, error: undefined, server: undefined, baseUrl: ""
		};
		this.#pending.set(id, record);
		for (const [key, value] of this.#pending) {
			if (Date.now() - value.createdAt > PENDING_TTL_MS) {
				this.#stop(key);
			}
		}
		return record;
	}

	/**
	 * Bind the loopback listener for one pending sign-in and return the redirect
	 * URL the vendor should send the browser back to.
	 */
	async listen(id, { path = "/callback", param = "token" } = {}) {
		const record = this.#pending.get(id);
		if (record === undefined) throw new Error("授权会话已过期");
		const server = createServer((req, res) => {
			const url = new URL(req.url ?? "/", "http://127.0.0.1");
			if (!url.pathname.startsWith(path)) {
				res.statusCode = 404;
				res.end("not found");
				return;
			}
			const token = extractToken(url.toString(), { param });
			if (token.length === 0) {
				record.error = "回调里没有拿到 token";
			} else {
				record.token = token;
			}
			res.statusCode = 200;
			res.setHeader("content-type", "text/html; charset=utf-8");
			res.end(DONE_PAGE);
		});
		await new Promise((resolve, reject) => {
			server.once("error", reject);
			server.listen(record.port, "127.0.0.1", resolve);
		});
		const address = server.address();
		const actual = typeof address === "object" && address !== null ? address.port : 0;
		record.server = server;
		record.baseUrl = `http://127.0.0.1:${actual}${path}`;
		return record.baseUrl;
	}

	/** Current state of one sign-in. */
	state(id) {
		const record = this.#pending.get(id);
		if (record === undefined) return undefined;
		return {
			id: record.id,
			vendor: record.vendor,
			ready: typeof record.token === "string" && record.token.length > 0,
			token: record.token,
			error: record.error,
			redirectUrl: record.baseUrl
		};
	}

	/** Accept a token the user pasted instead of waiting for the browser. */
	accept(id, raw) {
		const record = this.#pending.get(id);
		if (record === undefined) throw new Error("授权会话已过期");
		const token = extractToken(raw);
		if (token.length === 0) throw new Error("没有识别出 token");
		record.token = token;
		return token;
	}

	/** Close the listener and forget the session. */
	#stop(id) {
		const record = this.#pending.get(id);
		if (record === undefined) return;
		try { record.server?.close(); } catch { /* ignore */ }
		this.#pending.delete(id);
	}

	/** Take the token and retire the session. */
	consume(id) {
		const record = this.#pending.get(id);
		if (record === undefined) return undefined;
		const token = record.token;
		this.#stop(id);
		return token;
	}

	/** Drop one session (cancelled by the user). */
	cancel(id) {
		this.#stop(id);
	}

	/** Close every listener; called on plugin unload. */
	closeAll() {
		for (const id of [...this.#pending.keys()]) this.#stop(id);
	}
}
