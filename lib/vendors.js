/**
 * The vendor registry.
 *
 * One entry per model vendor the hub knows how to reach. An entry declares:
 *
 *  - how the vendor is addressed (`baseUrl`, OpenAI-compatible by default);
 *  - where a credential for it may already live (`env`, `aliases`);
 *  - whether it can report quota (`quota`) — a small declarative HTTP probe;
 *  - whether it can check in (`checkin`) — only where a documented endpoint exists.
 *
 * A vendor that declares neither capability still works as a plain model
 * provider; the hub simply shows no quota and no check-in button for it. Nothing
 * here invents an endpoint: `quota`/`checkin` are only present for vendors whose
 * documented API we can call, and every one of them is a plain
 * `{ url, method, headers, parse }` descriptor so adding a vendor stays a data
 * change rather than new code.
 *
 * @module dsh-connect-freellmapi/vendors
 */

/** Replace `{key}` in a URL/header template. */
function fill(template, key) {
	return typeof template === "string" ? template.replace(/\{key\}/g, key) : template;
}

/**
 * Vendor table. `id` is the stable provider id used in settings and model ids
 * (`<id>/<model>`); `aliases` are other spellings that resolve to it.
 */
export const VENDORS = [
	{
		id: "deepseek",
		name: "DeepSeek",
		baseUrl: "https://api.deepseek.com/v1",
		env: ["DEEPSEEK_API_KEY"],
		docs: "https://platform.deepseek.com",
		authUrl: "https://platform.deepseek.com/api_keys",
		quota: {
			url: "https://api.deepseek.com/user/balance",
			headers: { authorization: "Bearer {key}" },
			parse(body) {
				const info = Array.isArray(body?.balance_infos) ? body.balance_infos[0] : undefined;
				if (info === undefined) return undefined;
				const total = Number(info.total_balance);
				if (!Number.isFinite(total)) return undefined;
				return { available: total, currency: String(info.currency ?? "CNY"), label: "余额" };
			}
		}
	},
	{
		id: "openai",
		name: "OpenAI",
		baseUrl: "https://api.openai.com/v1",
		env: ["OPENAI_API_KEY"],
		docs: "https://platform.openai.com",
		authUrl: "https://platform.openai.com/api-keys",
	},
	{
		id: "openrouter",
		name: "OpenRouter",
		baseUrl: "https://openrouter.ai/api/v1",
		env: ["OPENROUTER_API_KEY"],
		docs: "https://openrouter.ai/keys",
		authUrl: "https://openrouter.ai/settings/keys",
		quota: {
			url: "https://openrouter.ai/api/v1/credits",
			headers: { authorization: "Bearer {key}" },
			parse(body) {
				const total = Number(body?.data?.total_credits);
				const used = Number(body?.data?.total_usage);
				if (!Number.isFinite(total)) return undefined;
				const remaining = Number.isFinite(used) ? total - used : total;
				return { available: remaining, currency: "USD", label: "额度" };
			}
		}
	},
	{
		id: "siliconflow",
		name: "硅基流动 SiliconFlow",
		baseUrl: "https://api.siliconflow.cn/v1",
		env: ["SILICONFLOW_API_KEY"],
		aliases: ["silicon"],
		docs: "https://cloud.siliconflow.cn",
		authUrl: "https://cloud.siliconflow.cn/account/ak",
		quota: {
			url: "https://api.siliconflow.cn/v1/user/info",
			headers: { authorization: "Bearer {key}" },
			parse(body) {
				const data = body?.data;
				if (data === undefined) return undefined;
				const balance = Number(data.balance ?? data.chargeBalance);
				if (!Number.isFinite(balance)) return undefined;
				return { available: balance, currency: "CNY", label: "余额" };
			}
		}
	},
	{
		id: "moonshot",
		name: "Moonshot Kimi",
		baseUrl: "https://api.moonshot.cn/v1",
		env: ["MOONSHOT_API_KEY", "KIMI_API_KEY"],
		aliases: ["kimi"],
		docs: "https://platform.moonshot.cn",
		authUrl: "https://platform.moonshot.cn/console/api-keys",
		quota: {
			url: "https://api.moonshot.cn/v1/users/me/balance",
			headers: { authorization: "Bearer {key}" },
			parse(body) {
				const data = body?.data;
				if (data === undefined) return undefined;
				const balance = Number(data.available_balance);
				if (!Number.isFinite(balance)) return undefined;
				return { available: balance, currency: "CNY", label: "余额" };
			}
		}
	},
	{
		id: "zhipu",
		name: "智谱 GLM",
		baseUrl: "https://open.bigmodel.cn/api/paas/v4",
		env: ["ZHIPU_API_KEY", "GLM_API_KEY", "BIGMODEL_API_KEY"],
		aliases: ["bigmodel", "glm"],
		docs: "https://open.bigmodel.cn",
		authUrl: "https://open.bigmodel.cn/usercenter/apikeys",
	},
	{
		id: "dashscope",
		name: "阿里云百炼 DashScope",
		baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
		env: ["DASHSCOPE_API_KEY", "QWEN_API_KEY", "ALIYUN_API_KEY"],
		aliases: ["qwen", "aliyun", "bailian"],
		docs: "https://bailian.console.aliyun.com",
		authUrl: "https://bailian.console.aliyun.com/?tab=model#/api-key",
	},
	{
		id: "volcengine",
		name: "火山方舟 Ark",
		baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
		env: ["ARK_API_KEY", "VOLCENGINE_API_KEY", "DOUBAO_API_KEY"],
		aliases: ["ark", "doubao", "volces"],
		docs: "https://console.volcengine.com/ark",
		authUrl: "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey",
	},
	{
		id: "groq",
		name: "Groq",
		baseUrl: "https://api.groq.com/openai/v1",
		env: ["GROQ_API_KEY"],
		docs: "https://console.groq.com/keys",
		authUrl: "https://console.groq.com/keys",
	},
	{
		id: "google",
		name: "Google Gemini",
		baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
		env: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY"],
		aliases: ["gemini", "google-ai"],
		docs: "https://aistudio.google.com/apikey",
		authUrl: "https://aistudio.google.com/apikey",
	},
	{
		id: "xai",
		name: "xAI Grok",
		baseUrl: "https://api.x.ai/v1",
		env: ["XAI_API_KEY"],
		aliases: ["grok"],
		docs: "https://console.x.ai",
		authUrl: "https://console.x.ai/team/default/api-keys",
	},
	{
		id: "minimax",
		name: "MiniMax",
		baseUrl: "https://api.minimaxi.com/v1",
		env: ["MINIMAX_API_KEY"],
		docs: "https://platform.minimaxi.com",
		authUrl: "https://platform.minimaxi.com/user-center/basic-information/interface-key",
	},
	{
		id: "mistral",
		name: "Mistral",
		baseUrl: "https://api.mistral.ai/v1",
		env: ["MISTRAL_API_KEY"],
		docs: "https://console.mistral.ai",
		authUrl: "https://console.mistral.ai/api-keys",
	},
	{
		id: "together",
		name: "Together",
		baseUrl: "https://api.together.xyz/v1",
		env: ["TOGETHER_API_KEY"],
		docs: "https://api.together.ai",
		authUrl: "https://api.together.ai/settings/api-keys",
	},
	{
		id: "fireworks",
		name: "Fireworks",
		baseUrl: "https://api.fireworks.ai/inference/v1",
		env: ["FIREWORKS_API_KEY"],
		docs: "https://fireworks.ai/account/api-keys",
		authUrl: "https://fireworks.ai/account/api-keys",
	},
	{
		id: "nvidia",
		name: "NVIDIA NIM",
		baseUrl: "https://integrate.api.nvidia.com/v1",
		env: ["NVIDIA_API_KEY", "NIM_API_KEY"],
		aliases: ["nim"],
		docs: "https://build.nvidia.com",
		authUrl: "https://build.nvidia.com/settings/api-keys",
	},
	{
		id: "perplexity",
		name: "Perplexity",
		baseUrl: "https://api.perplexity.ai",
		env: ["PERPLEXITY_API_KEY"],
		docs: "https://www.perplexity.ai/settings/api",
		authUrl: "https://www.perplexity.ai/settings/api",
	},
	{
		id: "cerebras",
		name: "Cerebras",
		baseUrl: "https://api.cerebras.ai/v1",
		env: ["CEREBRAS_API_KEY"],
		docs: "https://cloud.cerebras.ai",
		authUrl: "https://cloud.cerebras.ai/platform/api-keys",
	},
	{
		id: "deepinfra",
		name: "DeepInfra",
		baseUrl: "https://api.deepinfra.com/v1/openai",
		env: ["DEEPINFRA_API_KEY"],
		docs: "https://deepinfra.com/dash/api_keys",
		authUrl: "https://deepinfra.com/dash/api_keys",
	},
	{
		id: "novita",
		name: "Novita",
		baseUrl: "https://api.novita.ai/v3/openai",
		env: ["NOVITA_API_KEY"],
		docs: "https://novita.ai/settings/key-management",
		authUrl: "https://novita.ai/settings/key-management",
	},
	{
		id: "sambanova",
		name: "SambaNova",
		baseUrl: "https://api.sambanova.ai/v1",
		env: ["SAMBANOVA_API_KEY"],
		docs: "https://cloud.sambanova.ai",
		authUrl: "https://cloud.sambanova.ai/apis",
	},
	{
		id: "ollama",
		name: "Ollama（本机）",
		baseUrl: "http://127.0.0.1:11434/v1",
		local: true,
		keyless: true,
		docs: "https://ollama.com"
	},
	{
		id: "lmstudio",
		name: "LM Studio（本机）",
		baseUrl: "http://127.0.0.1:1234/v1",
		local: true,
		keyless: true,
		docs: "https://lmstudio.ai"
	}
];

/** Fast lookup by canonical id or alias. */
const BY_KEY = new Map();
for (const vendor of VENDORS) {
	BY_KEY.set(vendor.id, vendor);
	for (const alias of vendor.aliases ?? []) BY_KEY.set(alias, vendor);
}

/** Resolve a vendor id or alias to its registry entry. */
export function vendorOf(id) {
	if (typeof id !== "string") return undefined;
	return BY_KEY.get(id.trim().toLowerCase());
}

/** Display name for a vendor id, falling back to the id itself. */
export function vendorName(id) {
	return vendorOf(id)?.name ?? id;
}

/** The canonical id for a vendor id or alias. */
export function canonicalId(id) {
	return vendorOf(id)?.id ?? String(id ?? "").trim().toLowerCase();
}

/** Vendors that declare a quota probe. */
export function quotaVendors() {
	return VENDORS.filter((vendor) => vendor.quota !== undefined);
}

/** Vendors that declare a check-in endpoint. */
export function checkinVendors() {
	return VENDORS.filter((vendor) => vendor.checkin !== undefined);
}

/**
 * Run one vendor's declarative quota probe.
 * @returns {Promise<{ok: boolean, available?: number, currency?: string, label?: string, error?: string}>}
 */
export async function probeQuota(vendor, apiKey, { timeoutMs = 8_000 } = {}) {
	if (vendor?.quota === undefined) return { ok: false, error: "该厂商未提供配额查询接口" };
	if (typeof apiKey !== "string" || apiKey.length === 0) return { ok: false, error: "缺少 API key" };
	const headers = { accept: "application/json" };
	for (const [name, value] of Object.entries(vendor.quota.headers ?? {})) {
		headers[name.toLowerCase()] = fill(value, apiKey);
	}
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
	try {
		const response = await fetch(fill(vendor.quota.url, apiKey), {
			method: vendor.quota.method ?? "GET",
			headers,
			signal: controller.signal
		});
		const text = await response.text();
		let body;
		try { body = JSON.parse(text); } catch { body = undefined; }
		if (!response.ok) {
			return { ok: false, error: `HTTP ${response.status}: ${text.slice(0, 200)}` };
		}
		const parsed = vendor.quota.parse?.(body);
		if (parsed === undefined || parsed === null) return { ok: false, error: "响应中没有可识别的余额字段" };
		return { ok: true, ...parsed };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : String(error) };
	} finally {
		clearTimeout(timer);
	}
}


