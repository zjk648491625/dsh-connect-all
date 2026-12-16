/**
 * Identity of the "connect all" plugin.
 *
 * One hub that brings every vendor the machine is signed in to — env vars,
 * local clients, CLIs, browser sessions and subscription OAuth — into DSH:
 * model routing, model groups, the free pool, quota, daily check-in and the
 * bundled CLIProxyAPI engine.
 *
 * @module dsh-connect-all/constants
 */

/** The npm package name (used by the client module loader). */
export const PACKAGE_NAME = "@zjk01/dsh-connect-all";

/** The runtime/plugin name. Kept bare: it is the settings namespace and the /plugins/<id>/ route prefix. */
export const PLUGIN_NAME = "dsh-connect-all";

/** The llm provider id shown in the model picker (kept stable across the rename). */
export const PROVIDER_ID = "freellmapi";

/** Display name in the model picker. */
export const PROVIDER_DISPLAY_NAME = "连接一切";

/** FreeLLMAPI's default local address (its server listens on 3001). */
export const DEFAULT_BASE_URL = "http://127.0.0.1:3001";

/** How long (ms) the model catalogue is cached before a refresh is attempted. */
export const MODELS_TTL_MS = 5 * 60_000;

/** The idle timeout for one bridged request. */
export const STREAM_IDLE_TIMEOUT_MS = 180_000;

/** Local model-group strategies (inspired by FreeLLMAPI's custom model groups). */
export const GROUP_STRATEGIES = ["random", "synthesize", "best_of"];

/** Names used by the local status/action routes. */
export const STATUS_PATH = `/plugins/${PLUGIN_NAME}/status`;
export const ACTION_PATH = `/plugins/${PLUGIN_NAME}/action`;

/** The settings section id in the web UI. */
export const SETTINGS_SECTION_ID = PLUGIN_NAME;
