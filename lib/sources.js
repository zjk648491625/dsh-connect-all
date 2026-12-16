/**
 * The preset sources, aligned with dsh-model's own catalogue.
 *
 * Each source declares how it is reached (`kind`), how it is signed in
 * (`login`), what it costs (`tier`), and where to get a key. Adding a source is
 * a data change here.
 *
 * kind:
 *   engine    — the bundled CLIProxyAPI engine handles OAuth and routing
 *   workbuddy — our own bridge for the WorkBuddy protocol
 *   opencode  — a plain key against the OpenCode Zen endpoint
 *   apikey    — any OpenAI-compatible endpoint with a key
 *   local     — a model server on this machine (no key)
 *
 * login: device (link + code, polled) | paste (paste the redirect URL) |
 *        link (link, polled) | key (paste a key) | none
 *
 * tier: free | limited (free with caps) | paid
 *
 * @module dsh-connect-freellmapi/sources
 */

/** One preset source. */
export const SOURCES = [
	{ id: "workbuddy", label: "WorkBuddy", kind: "workbuddy", login: "link", tier: "free", variant: "workbuddy", stage: "experimental", note: "账号自带免费积分（剩余见用量）", noteEn: "Free credits on the account (see usage)" },
	{ id: "workbuddy-ai", label: "WorkBuddy AI", kind: "workbuddy", login: "link", tier: "free", variant: "workbuddy-ai", stage: "experimental", note: "账号自带免费积分（剩余见用量）", noteEn: "Free credits on the account (see usage)" },
	{ id: "codex", label: "Codex (ChatGPT)", kind: "engine", login: "device", tier: "paid", engineProvider: "codex", filePrefix: "codex-", subscribeUrl: "https://chatgpt.com/pricing", note: "需要 ChatGPT Plus / Pro 订阅", noteEn: "Needs a ChatGPT Plus / Pro subscription" },
	{ id: "claude", label: "Claude", kind: "engine", login: "paste", tier: "paid", engineProvider: "claude", filePrefix: "claude-", subscribeUrl: "https://claude.com/pricing", risky: true, note: "需要 Claude Pro / Max 订阅", noteEn: "Needs a Claude Pro / Max subscription" },
	{ id: "kimi", label: "Kimi", kind: "engine", login: "device", tier: "paid", engineProvider: "kimi", filePrefix: "kimi-", subscribeUrl: "https://www.kimi.com/code/#pricing", note: "需要 Kimi Code 套餐（普通 Kimi 账号调用会被拒）", noteEn: "Needs a Kimi Code plan (a regular Kimi account is refused)" },
	{ id: "xai", label: "Grok (xAI)", kind: "engine", login: "device", tier: "paid", engineProvider: "xai", filePrefix: "xai-", subscribeUrl: "https://grok.com/plans", note: "需要 SuperGrok 或 X Premium+ 订阅", noteEn: "Needs SuperGrok or X Premium+" },
	{ id: "meta", label: "Muse (Meta)", kind: "engine", login: "device", tier: "paid", engineProvider: "meta", filePrefix: "meta-", note: "需要 Muse Code 套餐（$5 / 月起），meta.ai 的免费版接不进来", noteEn: "Needs a Muse Code plan (from $5/mo); the free meta.ai tier cannot be used here" },
	{ id: "antigravity", label: "Antigravity", kind: "engine", login: "paste", tier: "limited", engineProvider: "antigravity", filePrefix: "antigravity-", risky: true, note: "Google 账号有免费额度，额度有限", noteEn: "Free quota with a Google account, limited" },
	{ id: "devin", label: "Devin", kind: "engine", login: "paste", tier: "paid", engineProvider: "devin", filePrefix: "devin-", subscribeUrl: "https://devin.ai/pricing", probeModel: "devin/swe-1-7-lightning", note: "需要 Devin Pro（$20 / 月）；免费档实测调用被拒（insufficient_quota）", noteEn: "Needs Devin Pro ($20/mo); the free tier is refused in testing (insufficient_quota)" },
	{ id: "ollama", label: "Ollama（本地）", kind: "local", login: "none", tier: "free", subscribeUrl: "https://ollama.com/download", note: "本机运行，免费；装好并启动 Ollama、拉一个模型后自动出现", noteEn: "Runs on this machine, free; appears once Ollama is installed, running and has a model" },
	{ id: "lmstudio", label: "LM Studio（本地）", kind: "local", login: "none", tier: "free", subscribeUrl: "https://lmstudio.ai", note: "本机运行，免费；在 LM Studio 里打开本地服务（Developer → Start Server）后自动出现", noteEn: "Runs on this machine, free; appears once the LM Studio local server is started (Developer → Start Server)" },
	{ id: "gemini", label: "Gemini（Google AI Studio）", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://aistudio.google.com/apikey", note: "免费 key，每天有次数上限；免费档的对话可能被用来训练模型", noteEn: "Free key with daily limits; free-tier prompts may be used for training" },
	{ id: "groq", label: "Groq", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://console.groq.com/keys", note: "免费 key，每个模型每分钟 / 每天有上限", noteEn: "Free key with per-model per-minute / per-day limits" },
	{ id: "openrouter", label: "OpenRouter", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://openrouter.ai/keys", note: "名字带 :free 的模型免费（每天约 50 次，充值 10 美元后约 1000 次）；其余按量付费", noteEn: ":free models are free (about 50/day, about 1,000/day after a $10 top-up); others pay as you go" },
	{ id: "siliconflow", label: "硅基流动 SiliconFlow", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://cloud.siliconflow.cn/account/ak", note: "实名认证后部分小模型免费（限速）；其余按量付费", noteEn: "Some small models are free after identity verification (rate limited); others pay as you go" },
	{ id: "zhipu", label: "智谱 GLM", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://open.bigmodel.cn/usercenter/apikeys", note: "GLM-4.7-Flash、GLM-4.6V-Flash 免费（官方价格页）；名字带 Flash 的其他模型多数收费，其余按量付费。国内直连", noteEn: "GLM-4.7-Flash and GLM-4.6V-Flash are free (official pricing page); most other Flash-named models are paid, the rest pay as you go. Reachable from China" },
	{ id: "spark", label: "讯飞星火", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://console.xfyun.cn/services/cbm", note: "按量计费；key 填控制台里的 APIPassword。国内直连", noteEn: "Pay as you go; use the APIPassword from the console. Reachable from China" },
	{ id: "qianfan", label: "百度千帆", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://console.bce.baidu.com/iam/#/iam/apikey/list", note: "按量计费。国内直连", noteEn: "Pay as you go. Reachable from China" },
	{ id: "ark", label: "火山方舟（豆包大模型）", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey", note: "按量付费，新用户有限时免费额度；模型要先在控制台开通。国内直连", noteEn: "Pay as you go with a time-limited free quota for new users; enable models in the console first. Reachable from China" },
	{ id: "minimax", label: "MiniMax 开放平台", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://platform.minimaxi.com/user-center/basic-information/interface-key", note: "按量付费或 Coding Plan 套餐。国内直连", noteEn: "Pay as you go or a Coding Plan. Reachable from China" },
	{ id: "modelarts", label: "华为云 ModelArts", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://console.huaweicloud.com/modelarts/?region=cn-southwest-2#/model-studio/authmanage", note: "按量付费，新用户有免费额度；模型要先在 ModelArts Studio 里开通。国内直连", noteEn: "Pay as you go with a free quota for new users; enable models in ModelArts Studio first. Reachable from China" },
	{ id: "modelscope", label: "魔搭 ModelScope", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://modelscope.cn/my/myaccesstoken", note: "每天约 2000 次免费调用（单个模型另有上限，北京时间 0 点重置）；要先绑定阿里云账号。key 填魔搭的访问令牌。国内直连", noteEn: "About 2,000 free calls a day (each model has its own cap; resets at midnight Beijing time); link an Alibaba Cloud account first. Use your ModelScope access token. Reachable from China" },
	{ id: "hunyuan", label: "腾讯混元", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://console.cloud.tencent.com/hunyuan/start", note: "按量计费。国内直连", noteEn: "Pay as you go. Reachable from China" },
	{ id: "dashscope", label: "阿里云百炼", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://bailian.console.aliyun.com/?tab=model#/api-key", note: "按量付费；新用户每个模型约 100 万 token 免费（北京地域，约 90 天有效）。国内直连", noteEn: "Pay as you go; new users get about 1M free tokens per model (Beijing region, valid about 90 days). Reachable from China" },
	{ id: "moonshot", label: "Moonshot（Kimi 开放平台）", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://platform.moonshot.cn/console/api-keys", note: "按量付费（Kimi 官方 API，和 Kimi Code 套餐是两回事）。国内直连", noteEn: "Pay as you go (the official Kimi API, separate from the Kimi Code plan). Reachable from China" },
	{ id: "stepfun", label: "阶跃星辰 StepFun", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://platform.stepfun.com/interface-key", note: "按量付费。国内直连", noteEn: "Pay as you go. Reachable from China" },
	{ id: "mistral", label: "Mistral", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://console.mistral.ai/api-keys", note: "免费的 Experiment 档：验证手机号即可，不用信用卡；限速，免费档的请求可能被用来训练模型", noteEn: "Free Experiment plan: verify a phone number, no card needed; rate limited, and free-tier requests may be used for training" },
	{ id: "nvidia", label: "NVIDIA（build.nvidia.com）", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://build.nvidia.com/settings/api-keys", note: "开发者试用免费，按每分钟次数限速（各模型不同）；不用信用卡", noteEn: "Free developer trial, rate limited per minute (varies by model); no card needed" },
	{ id: "deepseek", label: "DeepSeek 官方", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://platform.deepseek.com/api_keys", note: "按量付费（价格低）", noteEn: "Pay as you go (low prices)" },
	{ id: "cloudflare", label: "Cloudflare Workers AI", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://dash.cloudflare.com/profile/api-tokens", note: "免费计划每天 1 万 Neurons，超额即停（不扣钱）；地址要填带账户 ID 的", noteEn: "10,000 Neurons a day on the free plan, stops when used up (no charge); the URL includes your account ID" },
	{ id: "scnet", label: "超算互联网 SCNet", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://www.scnet.cn/", note: "新用户实名后可领 1 亿 Token（到 2026-12-31，每日限量），用完扣现金余额。国内直连", noteEn: "New verified users can claim 100M tokens (until 2026-12-31, daily limited); after that it uses your cash balance. Reachable from China" },
	{ id: "ling", label: "蚂蚁百灵 Ling", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://ling.tbox.cn/open", note: "每月 1 日送 10 元抵扣券，新用户另送 20 元；用完按量付费。国内直连", noteEn: "¥10 credit on the 1st of each month, ¥20 more for new users; pay as you go after that. Reachable from China" },
	{ id: "tokenhub", label: "腾讯云 TokenHub", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://console.cloud.tencent.com/tokenhub", note: "新人语言模型送 100 万 Token（到 2026-12-31）；用完按量付费。国内直连", noteEn: "1M tokens for new users (until 2026-12-31); pay as you go after that. Reachable from China" },
	{ id: "intern", label: "书生 InternLM", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://internlm.intern-ai.org.cn/api/tokens", note: "测试期每月送免费额度，以账户为准。国内直连", noteEn: "Free monthly credits during the beta; see your account. Reachable from China" },
	{ id: "sensenova", label: "商汤日日新 SenseNova", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://platform.sensenova.cn/console/keys", note: "公测期有积分池（滚动 5 小时、每周两层上限，Flash-Lite 另有专属额度），以账户页为准；手机号注册后创建 sk- 开头的 key。国内直连", noteEn: "Public beta credit pools (rolling 5-hour and weekly caps, plus a Flash-Lite pool); see your account page. Register with a phone number and create an sk- key. Reachable from China" },
	{ id: "kilo", label: "Kilo Gateway", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://app.kilo.ai", note: "平台标明价格为 0 的模型（:free、isFree）免费；其余按量付费。要能上外网", noteEn: "Models the platform prices at 0 (:free, isFree) are free; others pay as you go. Needs access outside China" },
	{ id: "zenmux", label: "ZenMux", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://zenmux.ai", note: "名字标「(Free)」的模型免费；其余按量付费。要能上外网", noteEn: "Models labelled \"(Free)\" are free; others pay as you go. Needs access outside China" },
	{ id: "orcarouter", label: "OrcaRouter", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://www.orcarouter.ai", note: "orcarouter/free 和 -free 结尾的模型官方标价为 0（限速）；其余按量付费。要能上外网", noteEn: "orcarouter/free and the -free models are priced at 0 (rate limited); others pay as you go. Needs access outside China" },
	{ id: "sambanova", label: "SambaNova Cloud", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://cloud.sambanova.ai/apis", note: "没绑付款方式时是免费档（限速），新账号送 5 美元额度（30 天）；绑卡后按量付费。要能上外网", noteEn: "Free tier (rate limited) while no payment method is linked, plus $5 credit for new accounts (30 days); pay as you go after linking a card. Needs access outside China" },
	{ id: "huggingface", label: "Hugging Face Inference Providers", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://huggingface.co/settings/tokens", note: "免费用户每月送 0.10 美元额度、不能按量付费；PRO 用户超额会扣钱。要能上外网", noteEn: "Free users get $0.10 a month and no pay as you go; PRO users are charged beyond their credit. Needs access outside China" },
	{ id: "ollama-cloud", label: "Ollama Cloud", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://ollama.com/settings/keys", note: "免费计划按 GPU 时间限量（每 5 小时、每周重置），不用绑卡；Pro / Max 是包月订阅。要能上外网", noteEn: "Free plan limited by GPU time (resets every 5 hours and weekly), no card; Pro / Max are monthly plans. Needs access outside China" },
	{ id: "amd-tokenlab", label: "AMD Token Lab（国际版）", kind: "apikey", login: "key", tier: "limited", subscribeUrl: "https://notebooks.amd.com/tokenlab", note: "加入 AMD AI 开发者计划（Global）送点数，用 Gemma、DeepSeek 等开源模型；不用绑卡。要能上外网", noteEn: "Complimentary points with the AMD AI Developer Program (Global) for open models such as Gemma and DeepSeek; no card needed. Needs access outside China" },
	{ id: "teleai", label: "中国电信星辰 TeleAI", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://console.teleai.com.cn/model-service-web/system-management/api-key", note: "星辰大模型开放平台的 API key（和 TeleAgent 智能体的积分是两回事）；按 Token 套餐 / 按量计费。国内直连", noteEn: "API key from the TeleAI model platform (separate from TeleAgent points); billed by token plan or usage. Reachable from China" },
	{ id: "custom", label: "其他 OpenAI 兼容服务", kind: "apikey", login: "key", tier: "paid", note: "填地址和 key，接入任意 OpenAI 兼容服务", noteEn: "Enter a URL and a key for any OpenAI-compatible service" },
	{ id: "freellmapi", label: "FreeLLMAPI", kind: "apikey", login: "key", tier: "paid", subscribeUrl: "https://github.com/zjk648491625/freellmapi", note: "你自建的 FreeLLMAPI 聚合网关：填它的地址和统一 key 即可（不必常开）。也可以直接导入它的 JSON 配置。", noteEn: "Your own FreeLLMAPI gateway: enter its URL and unified key (it need not be running all the time). Its JSON config can be imported too." },
	{ id: "opencode", label: "OpenCode Zen", kind: "opencode", login: "key", tier: "paid", subscribeUrl: "https://opencode.ai/zen", note: "要先充值拿 key 按量计费；它的免费模型只能在 OpenCode 软件里用", noteEn: "Top up for a pay-as-you-go key; its free models only work inside the OpenCode app" }
];

/**
 * Aliases accepted when resolving a source id.
 *
 * Deliberately no `openai -> codex`: that mapping made sense in a tool whose only
 * OpenAI access was the ChatGPT subscription, but here "openai" is an ordinary
 * API-key vendor and must stay one.
 */
const ALIASES = {
	grok: "xai", muse: "meta", chatgpt: "codex",
	"workbuddy-cn": "workbuddy", wb: "workbuddy", "wb-ai": "workbuddy-ai"
};

/** Resolve a source id or alias. */
export function sourceOf(id) {
	if (typeof id !== "string") return undefined;
	const key = id.trim().toLowerCase();
	const resolved = ALIASES[key] ?? key;
	return SOURCES.find((source) => source.id === resolved);
}

/** A user-added `custom-<name>` source id. */
export const isCustomSourceId = (id) => /^custom-[a-z0-9][a-z0-9-]{0,31}$/.test(String(id ?? ""));

/** Sources that need no credential at all. */
export function keylessSources() {
	return SOURCES.filter((source) => source.kind === "local" || source.login === "none");
}

/**
 * The catalogue offered by "add provider", shaped like the old preset entries so
 * callers keep one contract: `{ id, name, url, note, keyless, login, tier }`.
 *
 * `login` is what decides whether a browser sign-in button is shown at all:
 * only `device` / `paste` / `link` sources can be authorised in a browser;
 * `key` sources need a pasted key and must never show that button.
 */
export function offeredPresets() {
	return SOURCES.map((source) => ({
		id: source.id,
		name: source.label,
		url: source.subscribeUrl ?? "",
		note: source.note ?? "",
		noteEn: source.noteEn ?? "",
		keyless: source.kind === "local" || source.login === "none",
		login: source.login,
		tier: source.tier,
		kind: source.kind,
		engineProvider: source.engineProvider,
		filePrefix: source.filePrefix,
		/** Whether this source can be authorised in a browser in one click. */
		webAuth: source.login === "device" || source.login === "paste" || source.login === "link",
		risky: source.risky === true
	}));
}

/** Resolve one preset entry by id or alias. */
export function presetOf(id) {
	const source = sourceOf(id);
	if (source === undefined) return undefined;
	return offeredPresets().find((preset) => preset.id === source.id);
}

/** Sources grouped by what they cost, for the settings page. */
export function sourcesByTier() {
	const out = { free: [], limited: [], paid: [] };
	for (const source of SOURCES) (out[source.tier] ?? out.paid).push(source);
	return out;
}
