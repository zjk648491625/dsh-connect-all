// Local sign-in detection + engine management client.
//
// Works on a fake machine (temp home with every credential shape a real
// Windows profile has) so nothing here touches the machine running the tests.
// Secrets written into the fixtures must never appear in the detector output.
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { detectLocal, summarizeLocal, LOCAL_SOURCE_IDS } from "../lib/localdetect.js";
import { renderEngineConfig, ensureMgmtSecret } from "../lib/engine-host.js";
import { Mgmt } from "../lib/engine/mgmt.js";
import YAML from "yaml";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
	if (cond) { passed += 1; console.log("  PASS", name); }
	else { failed += 1; console.log("  FAIL", name, detail ?? ""); }
};

const SECRETS = {
	trae: "trae-access-token-aaaaaaaaaaaaaaaaaaaa",
	qoder: "pat-qoder-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
	minimax: "minimax-access-token-cccccccccccccccccccc",
	doubaoDpapi: "DPAPI-SECRET-BYTES",
	lobster: "lobster-access-token-dddddddddddddddddddd",
	quwork: "quwork-llm-token-eeeeeeeeeeeeeeeeeeeeeeee",
	chatglm: "chatglm-access-token-ffffffffffffffffffff",
	opencode: "sk-opencode-gggggggggggggggggggggggggggg",
	workbuddy: "workbuddy-vault-token-hhhhhhhhhhhhhhhhhhhhhh",
	codexCli: "codex-cli-token-iiiiiiiiiiiiiiiiiiii",
	claudeCli: "claude-cli-token-jjjjjjjjjjjjjjjjjjjj",
	envKey: "sk-" + "k".repeat(32)
};

const root = await mkdtemp(join(tmpdir(), "flapi-local-"));
const home = join(root, "home");
const dsh = join(home, ".dsh");
const local = join(home, "AppData", "Local");
const roaming = join(home, "AppData", "Roaming");
const future = Date.now() + 24 * 3600_000;
const past = Date.now() - 24 * 3600_000;

async function put(file, text) {
	await mkdir(join(file, ".."), { recursive: true });
	await writeFile(file, text, "utf8");
}
const json = (value) => JSON.stringify(value);

await mkdir(dsh, { recursive: true });
// ---- dsh-connect-trae own file ----
await put(join(dsh, ".trae-auth.cn.json"), json({
	version: 2,
	credentials: [{ accessToken: SECRETS.trae, accountName: "trae-user", expiresAtMs: future, edition: "cn" }]
}));
// ---- Qoder saved PATs (written by the old Qoder connector) ----
await put(join(dsh, ".qoder-accounts.cn.json"), json({
	version: 1,
	accounts: [{ id: "pat-1", accountName: "qoder-user", pat: SECRETS.qoder, addedAtMs: Date.now() }]
}));
// ---- MiniMax Code auth file ----
await put(join(dsh, ".minimaxcode-auth.json"), json({
	schemaVersion: 1, clientId: "mcode", accessToken: SECRETS.minimax, refreshToken: "r",
	expiresAtMs: future, obtainedAtMs: Date.now()
}));
// ---- Doubao sealed browser session ----
await put(join(dsh, "doubao-credentials-browser.dpapi"), SECRETS.doubaoDpapi.repeat(8));
// ---- WorkBuddy vault (dsh-connect-workbuddy) ----
await put(join(dsh, "workbuddy-vault", "cn", "acct-1.json"), json({
	version: 1, accountId: "acct-1",
	auth: { accessToken: SECRETS.workbuddy, refreshToken: "r", expiresAt: Math.floor(future / 1000), domain: "cn" },
	account: { uid: "u1", nickname: "workbuddy-user" }
}));
// ---- Engine OAuth credential files ----
await put(join(dsh, "state", "dsh-connect-freellmapi", "engine", "auth", "codex-acct@gmail.com.json"), "{}");
await put(join(dsh, "state", "dsh-connect-freellmapi", "engine", "auth", "claude-acct@example.com.json"), "{}");
// ---- ChatGLM token cache ----
await put(join(dsh, "state", "dsh-connect-chatglm", "token.json"), json({
	access: SECRETS.chatglm, refresh: "r", expiresAt: future, savedAt: Date.now()
}));
// ---- LobsterAI SQLite kv ----
try {
	const { DatabaseSync } = await import("node:sqlite");
	await mkdir(join(roaming, "LobsterAI"), { recursive: true });
	const db = new DatabaseSync(join(roaming, "LobsterAI", "lobsterai.sqlite"));
	db.exec("CREATE TABLE kv (key TEXT, value TEXT)");
	db.prepare("INSERT INTO kv (key, value) VALUES (?, ?)").run("auth_tokens", json({ accessToken: SECRETS.lobster, refreshToken: "r" }));
	db.close();
} catch { /* node:sqlite unavailable: the probe simply reports absent */ }
// ---- QuWork SQLite auth_session ----
try {
	const { DatabaseSync } = await import("node:sqlite");
	await mkdir(join(roaming, "qurwork-desktop"), { recursive: true });
	const db = new DatabaseSync(join(roaming, "qurwork-desktop", "qurwork-desktop.sqlite"));
	db.exec("CREATE TABLE auth_session (id INTEGER PRIMARY KEY, session_json TEXT)");
	db.prepare("INSERT INTO auth_session (session_json) VALUES (?)").run(json({ llmToken: SECRETS.quwork, user: { display_name: "quwork-user" } }));
	db.close();
} catch { /* ignore */ }
// ---- OpenCode CLI auth store ----
await put(join(local, "opencode", "auth.json"), json({ opencode: { type: "api", key: SECRETS.opencode } }));
// ---- GitHub CLI hosts.yml (fallback only; commands are skipped) ----
await put(join(roaming, "GitHub CLI", "hosts.yml"), "github.com:\n    oauth_token: ghp_placeholder\n    user: gh-user\n");
// ---- CLI login files ----
await put(join(home, ".codex", "auth.json"), json({ tokens: { access_token: SECRETS.codexCli, refresh_token: "r" } }));
await put(join(home, ".claude", ".credentials.json"), json({ claudeAiOauth: { accessToken: SECRETS.claudeCli, refreshToken: "r" } }));
await put(join(home, ".gemini", "oauth_creds.json"), json({ access_token: "gemini-token-llllllllllll", refresh_token: "r" }));
await put(join(home, ".qwen", "oauth_creds.json"), json({ access_token: "qwen-token-mmmmmmmmmmmmmmmm", refresh_token: "r" }));
await put(join(home, ".kimi", "config.json"), json({ token: "kimi-token-nnnnnnnnnnnnnnnnnnnn" }));

const env = {
	DSH_HOME: dsh,
	APPDATA: roaming,
	LOCALAPPDATA: local,
	PATH: "",
	DEEPSEEK_API_KEY: SECRETS.envKey
};

const results = await detectLocal({ home, env, platform: "win32", now: Date.now(), commands: false, browsers: false });
const byId = new Map(results.map((entry) => [entry.id, entry]));
const text = JSON.stringify(results);
const rank = (id) => { const i = LOCAL_SOURCE_IDS.indexOf(id); return i < 0 ? 99 : i; };

check("detectLocal returns entries", results.length > 5, String(results.length));
check("entries are ordered by LOCAL_SOURCE_IDS", results.every((entry, i) => i === 0 || rank(entry.id) >= rank(results[i - 1].id)), JSON.stringify(results.map((e) => e.id)));
check("no secret value leaks", !Object.values(SECRETS).some((secret) => secret.length > 12 && text.includes(secret)), "a fixture secret appeared in the detection output");

const expectOkay = [
	"trae", "qoder", "doubao", "minimaxcode", "lobsterai", "chatglm", "quwork",
	"opencode", "workbuddy", "codex", "claude", "gemini", "qwen", "kimi",
	"github", "deepseek"
];
for (const id of expectOkay) {
	check(`detected signed-in: ${id}`, byId.get(id)?.loggedIn === true, JSON.stringify(byId.get(id) ?? null));
}
check("workbuddy-ai is not signed in", byId.get("workbuddy-ai")?.loggedIn === false, JSON.stringify(byId.get("workbuddy-ai") ?? null));
check("engine credential marks codex signed in", (byId.get("codex")?.channels ?? []).some((c) => c.channel === "engine" && c.state === "logged-in"), JSON.stringify(byId.get("codex")?.channels));
check("CLI credential marks codex signed in", (byId.get("codex")?.channels ?? []).some((c) => c.channel === "cli" && c.state === "logged-in"), JSON.stringify(byId.get("codex")?.channels));
check("trae reports its client channel", (byId.get("trae")?.channels ?? []).some((c) => c.channel === "client" && c.state === "logged-in"));
check("doubao reports its sealed session channel", (byId.get("doubao")?.channels ?? []).some((c) => c.channel === "client" && c.state === "logged-in" && String(c.detail).includes("dsh-connect-doubao")), JSON.stringify(byId.get("doubao")?.channels));
check("github reports the terminal channel", (byId.get("github")?.channels ?? []).some((c) => c.channel === "terminal" && c.state === "logged-in"), JSON.stringify(byId.get("github")?.channels));

// Batch selection only returns what was asked for.
const subset = await detectLocal({ home, env, platform: "win32", now: Date.now(), commands: false, browsers: false, ids: ["trae", "qoder"] });
check("ids filter restricts the result", subset.length === 2 && subset.every((e) => ["trae", "qoder"].includes(e.id)), JSON.stringify(subset.map((e) => e.id)));
check("summarizeLocal counts signed-in sources", summarizeLocal(subset).signedIn === 2, JSON.stringify(summarizeLocal(subset)));

// An expired credential must not count as signed in.
const expiredHome = join(root, "expired");
await mkdir(join(expiredHome, ".dsh"), { recursive: true });
await put(join(expiredHome, ".dsh", ".minimaxcode-auth.json"), json({ accessToken: SECRETS.minimax, expiresAtMs: past }));
await put(join(expiredHome, ".dsh", ".trae-auth.cn.json"), json({ version: 2, credentials: [{ accessToken: SECRETS.trae, expiresAtMs: past }] }));
await put(join(expiredHome, ".dsh", "workbuddy-vault", "cn", "a.json"), json({ auth: { accessToken: SECRETS.workbuddy, expiresAt: Math.floor(past / 1000) } }));
const expired = await detectLocal({
	home: expiredHome, env: { DSH_HOME: join(expiredHome, ".dsh"), APPDATA: join(expiredHome, "AppData", "Roaming"), LOCALAPPDATA: join(expiredHome, "AppData", "Local"), PATH: "" },
	platform: "win32", now: Date.now(), commands: false, browsers: false
});
const expiredById = new Map(expired.map((e) => [e.id, e]));
check("expired minimax credential is signed out", expiredById.get("minimaxcode")?.loggedIn !== true, JSON.stringify(expiredById.get("minimaxcode")));
check("expired trae credential is signed out", expiredById.get("trae")?.loggedIn !== true, JSON.stringify(expiredById.get("trae")));
check("expired workbuddy credential is signed out", expiredById.get("workbuddy")?.loggedIn !== true, JSON.stringify(expiredById.get("workbuddy")));

// ---------------------------------------------------------------- engine management
{
	const doc = YAML.parse(renderEngineConfig({ port: 18317, apiKeys: ["k"], authDir: "/tmp/auth", mgmtSecret: "dshg_secret" }));
	check("engine config enables the management API", doc.management?.["secret-key"] === "dshg_secret" && doc.management?.["allow-remote"] === false && doc.management?.["disable-control-panel"] === true, JSON.stringify(doc.management));
	check("engine config without a secret omits management", YAML.parse(renderEngineConfig({ port: 18317, apiKeys: ["k"], authDir: "/tmp/auth" })).management === undefined);

	const engineDir = join(root, "engine");
	const secret1 = await ensureMgmtSecret(engineDir);
	const secret2 = await ensureMgmtSecret(engineDir);
	check("ensureMgmtSecret creates and reuses a secret", typeof secret1 === "string" && secret1.startsWith("dshg_") && secret1 === secret2, `${secret1} / ${secret2}`);

	// Fake management API: verify the Mgmt client sends the right path + auth header.
	const seen = [];
	const server = createServer((req, res) => {
		const chunks = [];
		req.on("data", (c) => chunks.push(c));
		req.on("end", () => {
			const body = Buffer.concat(chunks).toString("utf8");
			seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
			res.setHeader("content-type", "application/json");
			const url = new URL(req.url, "http://x");
			if (url.pathname === "/v8/management/oauth/auth-url") {
				res.end(JSON.stringify({ status: "ok", url: "https://auth.example/start", state: "st-1", flow: "device", user_code: "ABCD-1234" }));
			} else if (url.pathname === "/v8/management/oauth/status") {
				res.end(JSON.stringify({ status: "wait" }));
			} else if (url.pathname === "/v8/management/oauth/callback") {
				res.end(JSON.stringify({ status: "ok" }));
			} else {
				res.statusCode = 404; res.end("{}");
			}
		});
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const port = server.address().port;
	const mgmt = new Mgmt(port, secret1);
	const started = await mgmt.authUrl("codex");
	check("Mgmt.authUrl returns the engine flow", started?.url === "https://auth.example/start" && started?.state === "st-1" && started?.flow === "device", JSON.stringify(started));
	const status = await mgmt.oauthStatus("st-1");
	check("Mgmt.oauthStatus polls the state", status?.status === "wait", JSON.stringify(status));
	const callback = await mgmt.oauthCallback("codex", "http://127.0.0.1:1455/callback?code=x");
	check("Mgmt.oauthCallback posts provider + redirect_url", callback?.status === "ok" && seen.some((s) => s.url === "/v8/management/oauth/callback" && JSON.parse(s.body).redirect_url.includes("code=x")), JSON.stringify(seen.at(-1)));
	check("Mgmt sends the bearer secret", seen.every((s) => s.auth === `Bearer ${secret1}`), JSON.stringify(seen.map((s) => s.auth)));
	server.close();
}

await rm(root, { recursive: true, force: true });
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
