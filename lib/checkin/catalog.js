/**
 * The catalogue of every check-in service this plugin knows about.
 *
 * The static list covers the built-in services; `checkinServiceList()` adds
 * any user-defined services from `checkin-custom.json` (flagged
 * `how: "custom"` and `custom: true`). Each entry carries bilingual labels and
 * a one-line usage hint so the host/UI can render the whole list without
 * hard-coding product names.
 *
 * `how` values:
 *   - "local"       — auto-detected from a local app / saved credential
 *   - "manual"      — takes manually pasted credentials (and may also be auto-detected locally)
 *   - "checkin-app" — needs the vendor's own app installed and signed in
 *   - "custom"      — a user-defined service imported as a JSON API definition
 *
 * @module dsh-connect-all/checkin/catalog
 */

import { loadCustomServices } from "./ext/custom-services.js";

/** Built-in check-in services (the 15 shipped with this plugin). */
export const CHECKIN_SERVICES = [
	{
		id: "trae",
		labelZh: "Trae",
		labelEn: "Trae",
		how: "local",
		hintZh: "本机安装并登录 Trae（桌面端或 Trae CLI）后自动签到",
		hintEn: "Install and sign in to Trae (desktop app or Trae CLI) on this computer; the daily check-in runs automatically"
	},
	{
		id: "qoder",
		labelZh: "Qoder",
		labelEn: "Qoder",
		how: "local",
		hintZh: "在签到卡片保存 Qoder 个人访问令牌（PAT），每天 10:00 后自动领取",
		hintEn: "Save a Qoder personal access token (PAT) in the check-in card; the daily reward is claimed automatically after 10:00"
	},
	{
		id: "doubao",
		labelZh: "豆包",
		labelEn: "Doubao",
		how: "local",
		hintZh: "在豆包电脑版、浏览器或豆包工作登录后自动读取登录并签到",
		hintEn: "Sign in to Doubao (desktop app, browser or Doubao Work); the stored cookie is read automatically for check-in"
	},
	{
		id: "workbuddy",
		labelZh: "WorkBuddy",
		labelEn: "WorkBuddy",
		how: "local",
		hintZh: "登录 WorkBuddy（国内版）后自动读取本机登录签到，也可手动添加令牌",
		hintEn: "Sign in to WorkBuddy (CN) so the local login is read automatically, or add a token manually"
	},
	{
		id: "officeace",
		labelZh: "OfficeAce（华为云）",
		labelEn: "OfficeAce (Huawei Cloud)",
		how: "local",
		hintZh: "在签到卡片添加 OfficeAce（华为云）登录后自动领取每日积分",
		hintEn: "Add an OfficeAce (Huawei Cloud) sign-in in the check-in card; the daily credits are claimed automatically"
	},
	{
		id: "minimax",
		labelZh: "MiniMax Code",
		labelEn: "MiniMax Code",
		how: "checkin-app",
		hintZh: "本机安装并登录 MiniMax Code 客户端后自动签到",
		hintEn: "Install and sign in to the MiniMax Code app on this computer; it is checked in automatically"
	},
	{
		id: "lingxi",
		labelZh: "WPS 灵犀",
		labelEn: "WPS Lingxi",
		how: "manual",
		hintZh: "本机已登录 WPS 灵犀可自动签到，也可在签到卡片手动填 wps_sid",
		hintEn: "Auto-detected when WPS Lingxi is signed in on this computer, or paste the wps_sid cookie manually in the check-in card"
	},
	{
		id: "dumate",
		labelZh: "百度 DuMate",
		labelEn: "Baidu DuMate",
		how: "manual",
		hintZh: "本机已登录百度 DuMate 可自动签到，也可手动填浏览器 Cookie（要含 bce-user-info）",
		hintEn: "Auto-detected when Baidu DuMate is signed in on this computer, or paste the browser Cookie manually (it must include bce-user-info)"
	},
	{
		id: "astudio",
		labelZh: "AStudio",
		labelEn: "AStudio",
		how: "manual",
		hintZh: "本机已登录 AStudio 可自动签到，也可手动填 accountId、token（和 ssoSessionId）",
		hintEn: "Auto-detected when AStudio is signed in on this computer, or paste accountId and token (and ssoSessionId) manually"
	},
	{
		id: "codearts",
		labelZh: "华为 CodeArts",
		labelEn: "Huawei CodeArts",
		how: "manual",
		hintZh: "浏览器登录华为云，或在签到卡片手动填临时 AK/SK（可带 security token）",
		hintEn: "Sign in to Huawei Cloud in the browser, or paste temporary AK/SK credentials (optionally with a security token) in the check-in card"
	},
	{
		id: "xiaohuanxiong",
		labelZh: "商汤小浣熊",
		labelEn: "SenseTime Raccoon",
		how: "manual",
		hintZh: "在签到卡片填入浏览器 Cookie 里的 xhx_token（30 天有效，不能续期）",
		hintEn: "Paste the xhx_token cookie from the browser in the check-in card (valid 30 days and cannot be renewed)"
	},
	{
		id: "teleagent",
		labelZh: "中国电信 TeleAgent",
		labelEn: "China Telecom TeleAgent",
		how: "manual",
		hintZh: "在签到卡片填入浏览器 Cookie 里的 x-token",
		hintEn: "Paste the x-token cookie from the browser in the check-in card"
	},
	{
		id: "lobsterai",
		labelZh: "LobsterAI",
		labelEn: "LobsterAI",
		how: "local",
		hintZh: "本机登录 LobsterAI 客户端后自动签到",
		hintEn: "Sign in to the LobsterAI app on this computer; the daily check-in runs automatically"
	},
	{
		id: "chatglm",
		labelZh: "智谱清言",
		labelEn: "ChatGLM",
		how: "local",
		hintZh: "本机登录智谱清言客户端后自动签到",
		hintEn: "Sign in to the 智谱清言 (ChatGLM) app on this computer; the daily check-in runs automatically"
	},
	{
		id: "quwork",
		labelZh: "QuWork",
		labelEn: "QuWork",
		how: "local",
		hintZh: "本机登录 QuWork 客户端后自动签到",
		hintEn: "Sign in to the QuWork app on this computer; the daily check-in runs automatically"
	}
];

/**
 * The full check-in service list: built-ins first, then any user-defined
 * services from `checkin-custom.json`. Returns a new array of plain objects.
 *
 * @param {object} [env] environment used to locate the plugin state dir (tests)
 * @returns {Promise<Array<{id: string, labelZh: string, labelEn: string, how: string, hintZh: string, hintEn: string, custom?: boolean}>>}
 */
export async function checkinServiceList(env = process.env) {
	const list = CHECKIN_SERVICES.map((item) => ({ ...item }));
	const builtin = new Set(CHECKIN_SERVICES.map((item) => item.id));
	let custom = [];
	try {
		custom = await loadCustomServices(env);
	} catch {
		custom = [];
	}
	for (const def of custom) {
		if (!def || typeof def.id !== "string" || def.id.length === 0 || builtin.has(def.id)) continue;
		const label = typeof def.name === "string" && def.name.length > 0
			? def.name
			: (typeof def.short === "string" && def.short.length > 0 ? def.short : def.id);
		list.push({
			id: def.id,
			labelZh: label,
			labelEn: label,
			how: "custom",
			hintZh: "用户自定义签到服务（在签到卡片导入接口定义）",
			hintEn: "User-defined check-in service (import its API definition in the check-in card)",
			custom: true
		});
	}
	return list;
}
