/**
 * Filesystem locations the plugin reads.
 *
 * Nothing here belongs to one specific client product: the plugin is a
 * universal provider hub, so the paths are the *generic* places where vendor
 * credentials end up (env, DSH home, XDG dirs, Windows roaming dirs). A caller
 * that wants to scan for local sign-ins gets a root list, not a product name.
 *
 * @module dsh-connect-all/paths
 */

import { cpSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { PLUGIN_NAME } from "./constants.js";

/** The plugin's historical id (before the rename to "connect all"). */
export const LEGACY_PLUGIN_NAME = "dsh-connect-freellmapi";

/** Root of the DSH home directory. */
export function dshHome() {
	return process.env.DSH_HOME ?? join(homedir(), ".dsh");
}

/** Directory this plugin owns for its own state files. */
export function stateDir() {
	return join(dshHome(), "state", PLUGIN_NAME);
}

/**
 * Copy the pre-rename state directory (settings, check-in history, engine
 * registration) once, when the new directory does not exist yet. Safe to call
 * on every load; returns true when a copy happened.
 */
export function migrateLegacyState() {
	try {
		if (LEGACY_PLUGIN_NAME === PLUGIN_NAME) return false;
		const oldDir = join(dshHome(), "state", LEGACY_PLUGIN_NAME);
		const newDir = stateDir();
		if (existsSync(newDir) || !existsSync(oldDir)) return false;
		mkdirSync(join(dshHome(), "state"), { recursive: true });
		cpSync(oldDir, newDir, { recursive: true, force: true });
		return true;
	} catch {
		return false;
	}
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

/**
 * Roots worth scanning for vendor credentials already on this machine.
 *
 * These are the conventional locations every client, CLI and browser helper
 * writes to — the point is that a vendor's sign-in is found wherever the
 * product that created it happened to put it, without the plugin knowing which
 * product that was.
 */
export function credentialRoots() {
	const home = homedir();
	const roots = [
		join(home, ".config"),
		join(home, ".local", "share"),
		join(home, ".local", "state"),
		dshHome()
	];
	const appData = process.env.APPDATA;
	if (appData) roots.push(appData);
	const localAppData = process.env.LOCALAPPDATA;
	if (localAppData) roots.push(localAppData);
	const xdgConfig = process.env.XDG_CONFIG_HOME;
	if (xdgConfig) roots.unshift(xdgConfig);
	const xdgData = process.env.XDG_DATA_HOME;
	if (xdgData) roots.unshift(xdgData);
	return [...new Set(roots.filter((root) => typeof root === "string" && root.length > 0))];
}
