/**
 * Filesystem locations the plugin reads. Resolved lazily so the plugin mounts
 * even where FreeLLMAPI / OpenCode are absent — the failure becomes a status
 * message instead of a load error.
 *
 * @module dsh-connect-freellmapi/paths
 */

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Root of the DSH home directory. */
export function dshHome() {
	return process.env.DSH_HOME ?? join(homedir(), ".dsh");
}

/** Directory this plugin owns for its own state files. */
export function stateDir() {
	return join(dshHome(), "state", "dsh-connect-freellmapi");
}

/**
 * OpenCode's data directory: `$XDG_DATA_HOME/opencode`, else
 * `~/.local/share/opencode`. On Windows the user's OpenCode still uses that
 * POSIX-shaped path (that is what the FreeLLMAPI installer looks for too).
 */
export function opencodeDataDir() {
	const xdg = process.env.XDG_DATA_HOME;
	return xdg && xdg.trim().length > 0 ? join(xdg, "opencode") : join(homedir(), ".local", "share", "opencode");
}

/** OpenCode's config directory: `$XDG_CONFIG_HOME/opencode`, else `~/.config/opencode`. */
export function opencodeConfigDir() {
	const xdg = process.env.XDG_CONFIG_HOME;
	return xdg && xdg.trim().length > 0 ? join(xdg, "opencode") : join(homedir(), ".config", "opencode");
}

/** Credentials store written by OpenCode (`auth.json`). */
export function opencodeAuthPath() {
	return join(opencodeDataDir(), "auth.json");
}

/**
 * The OpenCode config file to write. OpenCode merges `opencode.json` and
 * `opencode.jsonc`; FreeLLMAPI's own `setup-opencode` writes `opencode.json`, so
 * that is the default — but when the user already has an `opencode.jsonc` (the
 * shape OpenCode's own docs generate), editing that one avoids leaving two
 * files that disagree about the same provider.
 */
export function opencodeConfigPath() {
	const dir = opencodeConfigDir();
	const jsonc = join(dir, "opencode.jsonc");
	const json = join(dir, "opencode.json");
	try {
		if (existsSync(jsonc) && !existsSync(json)) return jsonc;
	} catch { /* fall through to the FreeLLMAPI default */ }
	return json;
}

/** Default FreeLLMAPI checkout location when nothing is configured. */
export function defaultFreellmapiHome() {
	const configured = process.env.FREELLMAPI_HOME;
	if (configured && configured.trim().length > 0) return configured;
	return join(homedir(), "IdeaProjects", "freellmapi");
}

/**
 * Candidate SQLite database paths, most specific first. FreeLLMAPI resolves
 * `FREEAPI_DB_PATH`, else `<server>/data/freeapi.db` relative to its own root.
 */
export function freellmapiDbCandidates({ dbPath, freellmapiHome } = {}) {
	const list = [];
	if (typeof dbPath === "string" && dbPath.trim().length > 0) list.push(dbPath.trim());
	const envDb = process.env.FREEAPI_DB_PATH;
	if (envDb && envDb.trim().length > 0) list.push(envDb.trim());
	const home = typeof freellmapiHome === "string" && freellmapiHome.trim().length > 0
		? freellmapiHome.trim()
		: defaultFreellmapiHome();
	list.push(join(home, "server", "data", "freeapi.db"));
	return [...new Set(list)];
}

/** Encryption key file FreeLLMAPI keeps next to the database (dev installs). */
export function freellmapiKeyFilePath(dbPath) {
	return join(dbPath, "..", ".encryption-key");
}
