/**
 * Preset vendors offered by "Add provider".
 *
 * This is the full catalogue, mirroring FreeLLMAPI's own platform list: every
 * entry names the vendor, where to create a key, and whether it needs one at
 * all (`keyless`). `hidden` entries have no available free signup any more, so
 * they are not offered to new users — an existing credential still works.
 *
 * Adding a vendor is a data change here, not new code.
 *
 * @module dsh-connect-freellmapi/presets
 */

/** One preset vendor. */
export const PRESETS = [
	{ id: "aclide", name: "ACLIDE", url: "https://aclide.com/en/dashboard/api-keys", note: "shared monthly credits", hidden: true },
	{ id: "speka", name: "Speka", url: "https://speka.me/dashboard/keys", note: "$1 shared monthly credits" },
	{ id: "kenari", name: "Kenari", url: "https://kenari.id", note: "shared daily free chat and images" },
	{ id: "kiosapi", name: "KiosAPI", url: "https://kiosapi.id/dashboard/keys", note: "shared daily free chat" },
	{ id: "beatapi", name: "BeatAPI", url: "https://beatapi.io", note: "JEV decisions; temporary free offer" },
	{ id: "halx", name: "HAL-X", url: "https://hal-x.ai", note: "keyless decisions", keyless: true },
	{ id: "aisense", name: "AI SENSE", url: "https://www.aisense.no/free-public-api-decide-api-endpoint", note: "keyless decisions", keyless: true },
	{ id: "classifierdev", name: "classifier.dev", url: "https://classifier.dev/developers", note: "keyless decisions", keyless: true },
	{ id: "tanod", name: "Tanod", url: "https://tanod.dev/pricing/", note: "keyless, shared daily calls", keyless: true },
	{ id: "nutrient", name: "Nutrient", url: "https://dashboard.nutrient.io", note: "use Free with paid overages off" },
	{ id: "apinex", name: "APINex", url: "https://apinex.bond/keys", note: "shared daily free chat and decisions" },
	{ id: "onomeo", name: "onomeo", url: "https://onomeo.com/dashboard", note: "30 free calls / 5 hours, shared" },
	{ id: "iteracompute", name: "IteraCompute", url: "https://iteracompute.com/free/", note: "30M free tokens / month, shared" },
	{ id: "typhoon", name: "Typhoon", url: "https://playground.opentyphoon.ai", note: "free research API" },
	{ id: "plugsky", name: "Plugsky", url: "https://plugsky.com/dashboard", note: "free chat aliases" },
	{ id: "inferbase", name: "Inferbase", url: "https://inferbase.ai", note: "shared monthly and daily allowance" },
	{ id: "simplellm", name: "SimpleLLM", url: "https://app.simplellm.eu", note: "shared hourly and daily free quota" },
	{ id: "llmtr", name: "LLMTR", url: "https://llmtr.com", note: "daily free-model quotas" },
	{ id: "gizmo", name: "Gizmo", url: "https://gizmoplatforms.com/developers", note: "monthly free-model requests" },
	{ id: "blockrun", name: "BlockRun", url: "https://user.blockrun.ai/dashboard/keys", note: "zero-priced models" },
	{ id: "moondream", name: "Moondream", url: "https://moondream.ai/c/cloud/api-keys", note: "$5 shared monthly credits" },
	{ id: "jamai", name: "JamAI Base", url: "https://cloud.jamaibase.com", note: "monthly ELLM allowance" },
	{ id: "nabh", name: "nabh.cloud", url: "https://app.nabh.cloud", note: "50 shared monthly credits" },
	{ id: "zro", name: "Zro / MoonMath.ai", url: "https://zro.moonmath.ai/api-keys", note: "shared daily free usage" },
	{ id: "novai", name: "NovAI", url: "https://aiapi-pro.com", note: "daily free chat + video quota" },
	{ id: "apify", name: "Apify", url: "https://console.apify.com/settings/integrations", note: "Free plan · shared monthly credit for video, images and embeddings" },
	{ id: "varosity", name: "Varosity", url: "https://varosity.ai/app/keys/api-keys", note: "one-time $1.50 starter credit" },
	{ id: "cloudinary", name: "Cloudinary", url: "https://console.cloudinary.com/", note: "image generation" },
	{ id: "nyckel", name: "Nyckel", url: "https://www.nyckel.com/console/", note: "sentiment only" },
	{ id: "speechflow", name: "SpeechFlow", url: "https://speechflow.io", note: "file transcription" },
	{ id: "sttai", name: "STT.ai", url: "https://stt.ai/account/#tab-api", note: "file transcription, optional key", keyless: true },
	{ id: "meldport", name: "Meldport", url: "https://console.meldport.com", note: "monthly free tokens" },
	{ id: "rime", name: "Rime", url: "https://app.rime.ai", note: "shared monthly TTS / transcription credits" },
	{ id: "typecast", name: "Typecast", url: "https://studio.typecast.ai/developers/api", note: "15K credits/month; non-commercial, attribution required" },
	{ id: "cartesia", name: "Cartesia", url: "https://play.cartesia.ai/keys", note: "20K shared credits/month; non-commercial Free plan" },
	{ id: "silvr", name: "SilvR AI", url: "https://dashboard.silvrai.net", note: "$3.50 shared daily allowance" },
	{ id: "freetts", name: "FreeTTS", url: "https://freetts.org/dashboard?section=api-keys", note: "personal use only; watermarked TTS" },
	{ id: "voidai", name: "VoidAI", url: "https://voidai.app/dashboard/settings", note: "daily credits; verified Discord required" },
	{ id: "meganova", name: "MegaNova", url: "https://console.meganova.ai", note: "interactive only; turn off paid overages" },
	{ id: "kado", name: "Kado", url: "https://kado.so/dashboard/keys", note: "opt-in interactive chat; responses may include sponsors; use one client profile per user" },
	{ id: "munito", name: "Munito AI", url: "https://console.munito.ai/keys", note: "daily free chat; use an unfunded, phone-verified account" },
	{ id: "freeinference", name: "FreeInference", url: "https://freeinference.org", note: "research; requests logged" },
	{ id: "freemodel", name: "FreeModel", url: "https://freemodel.in/dashboard", note: "monthly allowance; Telegram verification" },
	{ id: "google", name: "Google AI Studio", url: "https://aistudio.google.com/apikey" },
	{ id: "groq", name: "Groq", url: "https://console.groq.com/keys" },
	{ id: "cerebras", name: "Cerebras", url: "https://cloud.cerebras.ai" },
	{ id: "sail", name: "Sail Research", url: "https://app.sailresearch.com", note: "$5 monthly with payment method" },
	{ id: "electronhub", name: "ElectronHub", url: "https://app.electronhub.ai", note: "shared weekly credits" },
	{ id: "experiential", name: "Experiential Labs", url: "https://platform.experientiallabs.ai", note: "shared monthly credits" },
	{ id: "router9", name: "Router9", url: "https://www.router9.com", note: "shared monthly credits" },
	{ id: "septor", name: "Septor Labs", url: "https://septorlabs.com/dashboard", note: "daily free-model quota" },
	{ id: "clod", name: "CLōD", url: "https://app.clod.io", note: "shared daily free requests" },
	{ id: "speechify", name: "Speechify", url: "https://platform.speechify.ai", note: "monthly free TTS characters" },
	{ id: "freeai", name: "Free.ai", url: "https://free.ai/account/#api-keys", note: "speech, transcription and embeddings" },
	{ id: "roboflow", name: "Roboflow", url: "https://app.roboflow.com", note: "CLIP embeddings; shared monthly credits" },
	{ id: "blaze", name: "BlazeAPI", url: "https://blazeapi.org/dashboard", note: "daily free tokens; Discord verification" },
	{ id: "lucidity", name: "Lucidity Composite", url: "https://composite.lucidity.sh", note: "daily free-model requests" },
	{ id: "airforce", name: "Api.Airforce", url: "https://api.airforce", note: "daily free requests; 1 per minute" },
	{ id: "dreamprompting", name: "DreamPrompting", url: "https://dreamprompting.com", note: "rolling 24h free tokens and requests" },
	{ id: "waterfall", name: "Waterfall", url: "https://getwaterfall.org", note: "community free models", hidden: true },
	{ id: "logfare", name: "Logfare", url: "https://logfare.ai", note: "fair-use free models" },
	{ id: "bai", name: "B.AI", url: "https://b.ai", note: "promotional free model" },
	{ id: "radeon", name: "AMD Radeon Cloud", url: "https://developer.amd.com.cn/radeon/tokenfactory", note: "free shared models" },
	{ id: "nvidia", name: "NVIDIA NIM", url: "https://build.nvidia.com/settings/api-keys" },
	{ id: "mistral", name: "Mistral", url: "https://console.mistral.ai/api-keys/" },
	{ id: "openrouter", name: "OpenRouter", url: "https://openrouter.ai/keys" },
	{ id: "cohere", name: "Cohere", url: "https://dashboard.cohere.com/api-keys" },
	{ id: "cloudflare", name: "Cloudflare Workers AI", url: "https://dash.cloudflare.com" },
	{ id: "zhipu", name: "Zhipu AI", url: "https://z.ai/manage-apikey/apikey-list", note: "Z.ai" },
	{ id: "ollama", name: "Ollama Cloud", url: "https://ollama.com/settings/keys" },
	{ id: "kilo", name: "Kilo Gateway", url: "https://app.kilo.ai", note: "no key needed", keyless: true },
	{ id: "pollinations", name: "Pollinations", url: "https://enter.pollinations.ai" },
	{ id: "ovh", name: "OVH AI Endpoints", url: "https://endpoints.ai.cloud.ovh.net", note: "no key needed", keyless: true },
	{ id: "llm7", name: "LLM7", url: "https://llm7.io", note: "anon ok" },
	{ id: "huggingface", name: "HuggingFace Router", url: "https://huggingface.co/settings/tokens" },
	{ id: "hfspaces", name: "Hugging Face Spaces", url: "https://huggingface.co/settings/tokens", note: "image and video · shared daily GPU time", keyless: true },
	{ id: "opencode", name: "OpenCode Zen", url: "https://opencode.ai/auth", note: "paid models only" },
	{ id: "agnes", name: "Agnes AI", url: "https://platform.agnes-ai.com", note: "free key" },
	{ id: "reka", name: "Reka", url: "https://platform.reka.ai", note: "prepaid credits" },
	{ id: "siliconflow", name: "SiliconFlow", url: "https://siliconflow.com", note: "image + TTS" },
	{ id: "routeway", name: "Routeway", url: "https://routeway.ai", note: "free key" },
	{ id: "bazaarlink", name: "BazaarLink", url: "https://bazaarlink.ai", note: "free key" },
	{ id: "ainative", name: "AINative Studio", url: "https://ainative.studio", note: "paid credits", hidden: true },
	{ id: "aion", name: "Aion Labs", url: "https://www.aionlabs.ai", note: "free key" },
	{ id: "requesty", name: "Requesty", url: "https://www.requesty.ai", note: "free key" },
	{ id: "navy", name: "NavyAI", url: "https://api.navy", note: "free key" },
	{ id: "nara", name: "NaraRouter", url: "https://router.bynara.id", note: "free key" },
	{ id: "sealion", name: "SEA-LION", url: "https://sea-lion.ai", note: "free key" },
	{ id: "orcarouter", name: "OrcaRouter", url: "https://www.orcarouter.ai", note: "free key" },
	{ id: "unorouter", name: "UnoRouter", url: "https://unorouter.com", note: "free key" },
	{ id: "xkiro", name: "xKiro", url: "https://xkiro.com", note: "free key" },
	{ id: "anyapi", name: "AnyAPI", url: "https://anyapi.ai", note: "free key" },
	{ id: "powertokens", name: "PowerTokens", url: "https://www.powertokens.ai", note: "free: glm-4.7-flash" },
	{ id: "puter", name: "Puter", url: "https://puter.com/dashboard", note: "use a dedicated free account token" },
	{ id: "cheapllm", name: "cheapllm.shop", url: "https://cheapllm.shop/signup", note: "free: DeepSeek V4.1 Flash" },
	{ id: "llmkiwi", name: "LLM.kiwi", url: "https://llm.kiwi/dashboard", note: "free: auto router" },
	{ id: "tokenreply", name: "TokenReply", url: "https://www.tokenreply.com/console/token", note: "free models" },
	{ id: "modelscope", name: "ModelScope", url: "https://modelscope.cn/my/myaccesstoken", note: "free key, needs Aliyun cn binding" },
	{ id: "aihorde", name: "AI Horde", url: "https://aihorde.net/register", note: "no key needed, slow", keyless: true },
	{ id: "qianfan", name: "Baidu Qianfan", url: "https://console.bce.baidu.com/qianfan/overview", note: "free ERNIE, needs cn real-name" },
	{ id: "volcengine", name: "Volcengine Ark", url: "https://console.volcengine.com/ark", note: "free daily, needs cn real-name" },
	{ id: "longcat", name: "LongCat", url: "https://longcat.chat/platform", note: "free daily, email signup ok" },
	{ id: "xfyun", name: "iFlytek Spark", url: "https://console.xfyun.cn", note: "free Lite, needs cn real-name" },
	{ id: "custom", name: "Custom", url: "", note: "OpenAI-compatible" }
];

/** Fast lookup by preset id. */
const BY_ID = new Map(PRESETS.map((preset) => [preset.id, preset]));

/** Resolve a preset id. */
export function presetOf(id) {
	if (typeof id !== "string") return undefined;
	return BY_ID.get(id.trim().toLowerCase());
}

/** Presets offered in the add-provider picker (hidden ones excluded). */
export function offeredPresets() {
	return PRESETS.filter((preset) => preset.hidden !== true);
}
