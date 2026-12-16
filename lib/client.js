/**
 * dsh-connect-freellmapi — browser bundle.
 *
 * One compact settings section with five tabs: overview, providers (FreeLLMAPI
 * + discovered vendors), models (upstream / finally exposed), model
 * groups (random / synthesize / best_of), and settings (connection, AI import).
 *
 * The bundle is a classic script loaded through the host module loader; it only
 * requires services the host injects, so nothing is bundled here.
 *
 * @module dsh-connect-freellmapi/client
 */

(function () {
	const loader = globalThis.__ModuleLoader__;
	if (loader === undefined) return;
	loader.load({ id: "@zjk01/dsh-connect-freellmapi", factory });
})()

function factory(require) {
	const React = require("react");
	const h = React.createElement;

	const NAMESPACE = "dsh-connect-freellmapi";
	const PACKAGE_NAME = "@zjk01/dsh-connect-freellmapi";
	const SETTINGS_SECTION_ID = NAMESPACE;
	const STATUS_PATH = "/plugins/dsh-connect-freellmapi/status";
	const ACTION_PATH = "/plugins/dsh-connect-freellmapi/action";
	const STYLE_ID = "dsh-connect-freellmapi/client.css";
	const DEFAULT_POLL_MS = 15_000;

	const ACTIONS = {
		updateSettings: "update-settings",
		refreshModels: "refresh-models",
		refreshProviders: "refresh-providers",
		saveGroups: "save-groups",
		aiImport: "ai-import",
		applyImport: "apply-import",
		saveProviders: "save-providers",
		addProvider: "add-provider",
		detectSessions: "detect-sessions",
		importSession: "import-session",
		discoverProviders: "discover-providers",
		importDiscovered: "import-discovered",
		startSignin: "start-signin",
		pollSignin: "poll-signin",
		finishSignin: "finish-signin",
		cancelSignin: "cancel-signin",
		refreshQuotas: "refresh-quotas",
		runCheckin: "run-checkin",
		openDashboard: "open-dashboard",
		routeCheck: "route-check",
		testModel: "test-model"
	};

	/** Brand mark: one hub (FreeLLMAPI) fanning out to many providers. */
	const BRAND_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">'
		+ '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B3B5C"/><stop offset="1" stop-color="#12A594"/></linearGradient></defs>'
		+ '<rect x="2" y="2" width="60" height="60" rx="14" fill="url(#bg)"/>'
		+ '<g fill="none" stroke="#BDF5E8" stroke-opacity="0.85" stroke-width="2.4" stroke-linecap="round"><path d="M32 32 L16 17 M32 32 L48 17 M32 32 L16 47 M32 32 L48 47"/></g>'
		+ '<g fill="#FFFFFF"><circle cx="32" cy="32" r="6.5"/><circle cx="16" cy="17" r="4"/><circle cx="48" cy="17" r="4"/><circle cx="16" cy="47" r="4"/><circle cx="48" cy="47" r="4"/></g>'
		+ '<path d="M28 32 h8 M32 28 v8" stroke="#0B3B5C" stroke-width="2" stroke-linecap="round" fill="none"/>'
		+ '</svg>';
	const BRAND_ICON = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(BRAND_SVG);

	const CARD_CSS = `
.lb-root { box-sizing: border-box; }
.lb-page { display: flex; flex-direction: column; gap: 8px; padding: 2px 0; }
.lb-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.lb-head-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.lb-title { font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary, CanvasText); }
.lb-sub { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #888); }
.lb-tabs { display: flex; gap: 6px; padding: 3px; border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); }
.lb-tab { flex: 1; padding: 5px 10px; border: 0; border-radius: calc(var(--dsw-radius-lg, 12px) - 3px); background: transparent; color: var(--dsw-alias-label-tertiary, #888); font-size: 13px; font-weight: 500; line-height: 1.3; cursor: pointer; transition: background-color .12s ease, color .12s ease; }
.lb-tab:hover { color: var(--dsw-alias-label-primary, CanvasText); }
.lb-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #5686fe); outline-offset: 1px; }
.lb-tab[aria-selected="true"] { background: var(--dsw-alias-bg-layer-3, Canvas); color: var(--dsw-alias-label-primary, CanvasText); box-shadow: var(--dsw-elevation-soft, 0 1px 3px rgba(0,0,0,.14)); }
.lb-panel { display: flex; flex-direction: column; gap: 7px; }
.lb-card { display: flex; flex-direction: column; gap: 6px; padding: 9px 12px; border: 1px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l1, rgba(127,127,127,.22))); border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1, Canvas)); }
.lb-card-body { display: flex; flex-direction: column; gap: 6px; }
.lb-card-title { font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-secondary, #666); }
.lb-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 12px; line-height: 1.4; }
.lb-row-label { flex: none; color: var(--dsw-alias-label-tertiary, #888); }
.lb-row-value { min-width: 0; color: var(--dsw-alias-label-primary, CanvasText); text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lb-muted { font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-tertiary, #888); }
.lb-num { font-size: 17px; font-weight: 600; line-height: 1.1; color: var(--dsw-alias-label-primary, CanvasText); font-variant-numeric: tabular-nums; }
.lb-btn-row { display: flex; flex-wrap: wrap; gap: 8px; }
.lb-btn { padding: 4px 11px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-primary, CanvasText); font-size: 12px; font-weight: 500; line-height: 1.5; cursor: pointer; transition: background-color .12s ease, border-color .12s ease; }
.lb-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.1)); }
.lb-btn:active { background: var(--dsw-alias-interactive-bg-active, rgba(127,127,127,.16)); }
.lb-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #5686fe); outline-offset: 1px; }
.lb-btn:disabled { opacity: .55; cursor: default; }
.lb-btn-primary { border-color: var(--dsw-alias-label-primary, CanvasText); background: var(--dsw-alias-label-primary, CanvasText); color: var(--dsw-alias-bg-layer-3, Canvas); }
.lb-input { box-sizing: border-box; padding: 5px 9px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-1, Canvas); color: var(--dsw-alias-label-primary, CanvasText); font-size: 12px; line-height: 1.5; width: 100%; }
.lb-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #5686fe); box-shadow: 0 0 0 3px rgba(86,134,254,.16); }
.lb-select { width: auto; max-width: 100%; }
.lb-textarea { min-height: 78px; resize: vertical; font-family: inherit; }
.lb-check { display: flex; align-items: center; gap: 7px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-primary, CanvasText); cursor: pointer; }
.lb-check input { flex: none; margin: 0; accent-color: var(--dsw-alias-brand-primary, #5686fe); }
.lb-list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; max-height: clamp(120px, calc(100vh - 500px), 360px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.lb-model { display: flex; align-items: flex-start; gap: 9px; padding: 4px 8px; border-radius: var(--dsw-radius-md, 8px); transition: background-color .12s ease; }
.lb-model:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }
.lb-model input { margin-top: 2px; accent-color: var(--dsw-alias-brand-primary, #5686fe); }
.lb-model-main { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.lb-model-name { font-size: 12px; font-weight: 500; line-height: 1.45; color: var(--dsw-alias-label-primary, CanvasText); word-break: break-word; }
.lb-model-id { margin-left: 6px; font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #888); }
.lb-model-meta { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-tertiary, #888); }
.lb-banner { padding: 7px 10px; border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.1)); color: var(--dsw-alias-label-secondary, #666); font-size: 12px; line-height: 1.5; word-break: break-word; }
.lb-banner-error { background: rgba(214,64,64,.12); color: var(--dsw-alias-state-error-primary, #d64040); }
.lb-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; margin-right: 5px; background: var(--dsw-alias-state-success-primary, #2ea44f); }
.lb-dot-off { background: var(--dsw-alias-state-error-primary, #d64040); }
.lb-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.lb-stat { display: flex; flex-direction: column; gap: 2px; padding: 7px 10px; border: 1px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l1, rgba(127,127,127,.22))); border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1, Canvas)); }
.lb-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 6px; border-radius: var(--dsw-radius-md, 8px); font-size: 12px; }
.lb-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }
.lb-item-main { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.lb-item-title { font-size: 12px; font-weight: 500; line-height: 1.45; color: var(--dsw-alias-label-primary, CanvasText); word-break: break-word; }
.lb-item-sub { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-tertiary, #888); word-break: break-word; }
.lb-badge { display: inline-block; padding: 0 6px; border-radius: 999px; font-size: 10px; line-height: 1.6; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.12)); color: var(--dsw-alias-label-secondary, #666); margin-left: 6px; vertical-align: middle; font-weight: 500; }
.lb-badge-ok { background: rgba(46,164,79,.14); color: var(--dsw-alias-state-success-primary, #2ea44f); }
.lb-form { display: flex; flex-direction: column; gap: 6px; }
.lb-field { display: flex; flex-direction: column; gap: 3px; }
.lb-field-label { font-size: 11px; color: var(--dsw-alias-label-tertiary, #888); }
.lb-inline { display: flex; align-items: center; gap: 8px; }
.lb-grow { flex: 1; min-width: 0; }
.lb-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.lb-chip { font-size: 10px; padding: 1px 7px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.12)); color: var(--dsw-alias-label-secondary, #666); }
.lb-member-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 2px 8px; max-height: clamp(96px, calc(100vh - 620px), 200px); overflow-y: auto; padding: 5px 7px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); border-radius: var(--dsw-radius-md, 8px); scrollbar-width: thin; }
`;

	function installStyles() {
		try {
			const document = globalThis.document;
			if (document === undefined || document.head === undefined) return;
			const existing = document.querySelector(`style[data-plugin-css="${STYLE_ID}"]`);
			if (existing !== null && existing !== undefined) { existing.textContent = CARD_CSS; return; }
			const tag = document.createElement("style");
			tag.dataset.plugin = PACKAGE_NAME;
			tag.dataset.pluginCss = STYLE_ID;
			tag.textContent = CARD_CSS;
			document.head.appendChild(tag);
		} catch { /* a host without a DOM still renders */ }
	}
	installStyles();

	// ------------------------------------------------------------------ i18n

	const zh = {
		title: "FreeLLMAPI",
		subtitle: "FreeLLMAPI 聚合网关 · 厂商、模型与模型组统一管理",
		navPanel: "FreeLLMAPI",
		tabOverview: "概览",
		tabProviders: "厂商",
		tabModels: "模型",
		tabGroups: "模型组",
		tabFree: "免费池",
		tabEngine: "引擎",
		freePoolTitle: "免费池",
		freePoolHint: "把各家的免费额度聚合成三个模型：只用免费的那部分，一家限流或额度用完就自动换下一家。",
		freePoolEmpty: "还没有可进池的免费额度。先接入厂商（填 key 或从本机导入），并确认该厂商在额度目录里。",
		freePoolTiers: "三档",
		freePoolTierEmpty: "暂无成员",
		freePoolOrderHint: "排序：每天重置的先试 → 每月重置的 → 有截止日的 → 长期免费的 → 本机模型兜底。",
		freePoolCooldown: "冷却中的来源",
		tierAuto: "free/auto · 全部免费模型",
		tierSmart: "free/smart · 只要大模型",
		tierFast: "free/fast · 小而快",
		engineTitle: "本地引擎",
		engineStatus: "状态",
		engineRunning: "运行中",
		engineStopped: "未运行",
		engineVersion: "版本",
		engineAddress: "地址",
		engineModels: "引擎模型数",
		engineMissing: "引擎二进制未安装：安装本包时通常会随平台包一起装好；没装上时可在设置里重新安装。",
		engineHint: "引擎负责订阅类来源（Codex、Kimi、Grok 等）的 OAuth 登录与路由；只监听本机，强制 key 鉴权。",
		engineLog: "最近日志",
		tabSettings: "设置",
		pollError: "无法获取插件状态",
		loading: "正在加载…",
		working: "正在处理",
		done: "完成",
		failed: "失败",
		refresh: "刷新",
		refreshModels: "刷新模型",
		openDashboard: "打开 FreeLLMAPI 仪表盘",
		selfTest: "自检当前提供器",
		testing: "测试中…",
		selfTestModel: "测试模型",
		selfTestOk: "通了",
		selfTestFail: "自检失败",
		connTitle: "连接状态",
		connStatus: "FreeLLMAPI",
		reachable: "已连接",
		unreachable: "未连接",
		connAddress: "接口地址",
		connKey: "统一 API key",
		keyReady: "已就绪",
		keyMissing: "未找到（请在 FreeLLMAPI 生成，或手动填写）",
		connDb: "配置文件",
		dbFound: "已找到",
		dbNotFound: "未找到 FreeLLMAPI 数据库",
		upstreamDown: "无法连接 FreeLLMAPI",
		upstreamHint: "请先启动 FreeLLMAPI（默认 http://127.0.0.1:3001），或在设置里改地址；数据库中的模型仍会列出。",
		statUpstream: "上游模型",
		statExtra: "其他厂商模型",
		statGroups: "模型组",
		statVisible: "最终提供",
		quickTitle: "快捷操作",
		routeCheck: "检查路由",
		disabledHint: "FreeLLMAPI 提供器已关闭：模型不会出现在 DSH 的模型选择器中。",
		bulkTitle: "AI 批量导入配置",
		bulkHint: "把一堆厂商的 key、端点粘进来（FreeLLMAPI 导出的 JSON、.env、CSV、聊天记录都行）。先按结构自动识别；识别不出来时，用当前可用的模型帮你解析。确认后一次性导入。",
		bulkPlaceholder: '例如：\n[{"platform":"deepseek","key":"sk-…"}]\n或\nDEEPSEEK_API_KEY=sk-…\nGROQ_API_KEY=gsk_…',
		bulkParse: "解析",
		connectedProviders: "已接入厂商",
		noProvidersYet: "还没有接入任何厂商。从下方预设列表里挑一个开始。",
		presetTitle: "预设厂商",
		presetHint: "点「接入」填一个 key 就能用；也可以「从本机 session 导入」，自动接入这台机器上已经登录过的厂商。",
		searchProviders: "搜索厂商…",
		connect: "接入",
		keyless: "免密钥",
		keylessHint: "这个厂商不需要密钥，直接点保存即可",
		pasteKey: "粘贴 API key",
		openKeyPage: "打开厂商 key 页面",
		addProviderHint: "保存后会自动拉取该厂商的模型列表；支持配额的厂商还会显示剩余额度。",
		importSession: "从本机 session 导入",
		importSelected: "导入选中",
		detecting: "检测中…",
		quotaBadge: "额度",
		checkinBadge: "签到",
		extraProviders: "其他厂商（直连）",
		noExtraProviders: "还没有其他厂商。用下方「一键发现」自动接入本机已有的凭据，或手动添加。",
		noKey: "无密钥",
		modelsSuffix: "个模型",
		delete: "删除",
		addProvider: "添加厂商",
		cancel: "取消",
		providerName: "显示名",
		providerBaseUrl: "Base URL",
		providerKey: "API key",
		providerModels: "模型（可选，逗号分隔）",
		saveProvider: "保存厂商",
		providerHint: "OpenAI 兼容接口；Base URL 可带或不带 /v1。",
		importTitle: "AI 导入配置",
		importHint: "粘贴一堆 key 和厂商列表（ENV、JSON、CSV 或随手写的文本都可以）。规则先解析一遍，再用 FreeLLMAPI 的模型（默认 auto）让 AI 补全厂商、Base URL 与归属；确认后导入为「其他厂商」。",
		importPlaceholder: "例如：\nDEEPSEEK_API_KEY=sk-...\nSILICONFLOW_API_KEY=sk-...\nGROQ_API_KEY=gsk_...\n也可以整段 JSON / CSV",
		importAnalyze: "解析并让 AI 分析",
		analyzing: "解析中…",
		importApply: "导入这些厂商",
		importAiError: "AI 分析不可用",
		noBaseUrl: "（无 Base URL）",
		detectTitle: "一键发现厂商",
		detectHint: "自动发现本机已有的厂商凭据：环境变量，以及任何本地客户端 / CLI / 浏览器助手留下的登录信息（按密钥特征识别厂商，不针对某个具体产品），还有本机已运行的 OpenAI 兼容服务。发现过程不联网、只读本地；导入时再拉模型列表。",
		detectRun: "发现可接入厂商",
		detecting: "发现中…",
		detectImport: "导入选中",
		noKeyNeeded: "无需密钥",
		alreadySaved: "已接入",
		subUpstream: "上游模型",
		subFinal: "最终提供",
		searchModels: "搜索模型…",
		modelsListTitle: "FreeLLMAPI 模型",
		modelsHint: "勾选 = 在 DSH 中可见；取消勾选 = 隐藏。auto / auto:<链> / fusion 也是可选模型。",
		finalModelsTitle: "最终提供的模型",
		finalHint: "DSH 模型选择器里实际会出现的模型（上游 + 其他厂商 + 模型组，已去掉隐藏项）。",
		kindAuto: "auto",
		kindChain: "自动链",
		kindFusion: "fusion",
		kindModel: "模型",
		kindExtra: "直连",
		kindGroup: "模型组",
		visibleToggle: "在 DSH 中可见",
		strategyLabel: "策略",
		groupsTitle: "模型组",
		groupsHint: "组名就是请求时的模型 id。random：随机挑一个成员并按顺序故障转移；synthesize：所有成员都回答后由评审模型整合；best_of：所有成员都回答后由评审模型选出最好的一份。",
		newGroup: "新建模型组",
		groupName: "组名（模型 id）",
		groupNameHint: "只能用字母、数字、点、下划线和连字符；不能与现有模型 id 重名（重名时以上游为准）。",
		groupDescription: "描述",
		groupStrategy: "策略",
		strategyRandom: "random · 随机 + 故障转移",
		strategySynthesize: "synthesize · 多模型整合",
		strategyBestOf: "best_of · 多模型择优",
		groupMembers: "成员模型",
		groupMembersHint: "从上游模型 / 其他厂商模型中选择（可多选）",
		groupSave: "保存模型组",
		groupEdit: "编辑",
		groupDelete: "删除",
		groupEnabled: "启用",
		noGroups: "还没有模型组。点「新建模型组」创建第一个。",
		groupNoMembers: "请至少选择一个成员模型。",
		groupBadName: "组名不合法（只能包含字母、数字、点、下划线和连字符）。",
		judgeTitle: "评审 / 整合模型",
		judgeModel: "评审模型",
		judgeAuto: "自动（auto）",
		judgeHint: "synthesize 和 best_of 用它来整合或择优；默认 auto 交给 FreeLLMAPI 自动选。",
		synthPrompt: "整合/评审提示词（可选）",
		synthPromptPlaceholder: "留空使用内置提示词。",
		settingsTitle: "连接设置",
		enabledLabel: "启用 FreeLLMAPI 提供器",
		baseUrlLabel: "FreeLLMAPI 地址",
		apiKeyLabel: "统一 API key",
		apiKeyPlaceholder: "留空 = 自动从 FreeLLMAPI 数据库读取",
		freellmapiHomeLabel: "FreeLLMAPI 目录",
		freellmapiHomePlaceholder: "例如 C:\\Users\\you\\IdeaProjects\\freellmapi",
		dbPathLabel: "数据库路径（可选）",
		dbPathPlaceholder: "留空 = <目录>/server/data/freeapi.db",
		useAutoKey: "改为自动读取密钥",
		saveSettings: "保存设置",
		saved: "设置已保存",
		checkinTitle: "签到与额度",
		checkinHint: "对支持签到 / 额度查询的厂商自动执行；额度按厂商接口实时读取。",
		checkinRun: "立即签到",
		checkinOnStart: "启动时自动签到",
		checkinEvery: "重复间隔（小时，0 = 不重复）",
		quotaRefresh: "刷新额度",
		quotaTitle: "额度",
		quotaNone: "暂无数额",
		quotaAt: "更新于",
		checkinResult: "签到结果",
		signinTitle: "网页一键授权",
		signinHint: "只有支持网页登录的厂商会出现在这里。点一下会打开厂商登录页；登录完成后自动接上，不需要粘贴任何东西。",
		signinStart: "一键授权",
		signinPoll: "我已完成登录",
		signinOpened: "已打开厂商登录页；登录完成后会自动完成授权：",
		signinWaiting: "等待登录完成…",
		signinNoVendors: "当前没有支持网页登录的厂商（其余厂商需要填写 API key）。",
		signinDone: "授权完成",
		discoverScanned: "已扫描",
		diagnosticsTitle: "诊断",
		settingsHint: "改动地址、密钥、目录或数据库路径后会自动重新读取模型目录。",
		settingsSaved: "已保存",
		required: "必填"
	};

	const en = {
		title: "FreeLLMAPI",
		subtitle: "FreeLLMAPI gateway · providers, models and model groups in one place",
		navPanel: "FreeLLMAPI",
		tabOverview: "Overview",
		tabProviders: "Providers",
		tabModels: "Models",
		tabGroups: "Groups",
		tabFree: "Free pool",
		tabEngine: "Engine",
		freePoolTitle: "Free pool",
		freePoolHint: "Aggregates every vendor's free allowance into three models; when one source is rate limited or used up, the next takes over.",
		freePoolEmpty: "No free allowance can join the pool yet. Connect a vendor first (paste a key or import from this machine) and make sure its allowance is in the catalogue.",
		freePoolTiers: "Three tiers",
		freePoolTierEmpty: "no members yet",
		freePoolOrderHint: "Order: daily-resetting first → monthly → dated → permanent → local models last.",
		freePoolCooldown: "Sources cooling down",
		tierAuto: "free/auto · every free model",
		tierSmart: "free/smart · large models only",
		tierFast: "free/fast · small and fast",
		engineTitle: "Local engine",
		engineStatus: "Status",
		engineRunning: "Running",
		engineStopped: "Stopped",
		engineVersion: "Version",
		engineAddress: "Address",
		engineModels: "Engine models",
		engineMissing: "Engine binary is not installed: the per-platform package normally brings it; reinstall the plugin to fetch it.",
		engineHint: "The engine handles OAuth sign-in and routing for subscription sources (Codex, Kimi, Grok, …); loopback only, key auth enforced.",
		engineLog: "Recent log",
		tabSettings: "Settings",
		pollError: "Cannot fetch plugin status",
		loading: "Loading…",
		working: "Working",
		done: "Done",
		failed: "Failed",
		refresh: "Refresh",
		refreshModels: "Refresh models",
		openDashboard: "Open FreeLLMAPI dashboard",
		selfTest: "Self-test provider",
		testing: "Testing…",
		selfTestModel: "Test model",
		selfTestOk: "OK",
		selfTestFail: "Self-test failed",
		connTitle: "Connection",
		connStatus: "FreeLLMAPI",
		reachable: "Connected",
		unreachable: "Not connected",
		connAddress: "Endpoint",
		connKey: "Unified API key",
		keyReady: "Ready",
		keyMissing: "Not found (create one in FreeLLMAPI or enter it manually)",
		connDb: "Config file",
		dbFound: "Found",
		dbNotFound: "FreeLLMAPI database not found",
		upstreamDown: "Cannot reach FreeLLMAPI",
		upstreamHint: "Start FreeLLMAPI (default http://127.0.0.1:3001) or change the URL in Settings; models from the database are still listed.",
		statUpstream: "Upstream models",
		statExtra: "Extra models",
		statGroups: "Groups",
		statVisible: "Exposed",
		quickTitle: "Quick actions",
		routeCheck: "Check route",
		disabledHint: "The FreeLLMAPI provider is disabled: its models are hidden from the DSH model picker.",
		bulkTitle: "AI bulk import",
		bulkHint: "Paste keys and endpoints for many vendors at once (a FreeLLMAPI JSON export, .env, CSV or a chat log all work). Structure is detected first; when it is not, a model you already have parses it. Confirm to import everything in one go.",
		bulkPlaceholder: 'e.g.\n[{"platform":"deepseek","key":"sk-…"}]\nor\nDEEPSEEK_API_KEY=sk-…\nGROQ_API_KEY=gsk_…',
		bulkParse: "Parse",
		connectedProviders: "Connected providers",
		noProvidersYet: "No providers connected yet. Pick one from the preset list below to start.",
		presetTitle: "Preset providers",
		presetHint: "Press “Connect” and paste one key; or use “Import from this machine” to adopt vendors this machine already signed in to.",
		searchProviders: "Search providers…",
		connect: "Connect",
		keyless: "keyless",
		keylessHint: "This vendor needs no key — just save",
		pasteKey: "Paste the API key",
		openKeyPage: "Open the vendor's key page",
		addProviderHint: "Saving pulls the vendor's model list; vendors with a quota endpoint also show their remaining balance.",
		importSession: "Import from this machine",
		importSelected: "Import selected",
		detecting: "Detecting…",
		quotaBadge: "quota",
		checkinBadge: "check-in",
		extraProviders: "Extra providers (direct)",
		noExtraProviders: "No extra providers yet. Use one-click discovery below to adopt credentials already on this machine, or add one manually.",
		noKey: "no key",
		modelsSuffix: "models",
		delete: "Delete",
		addProvider: "Add provider",
		cancel: "Cancel",
		providerName: "Display name",
		providerBaseUrl: "Base URL",
		providerKey: "API key",
		providerModels: "Models (optional, comma separated)",
		saveProvider: "Save provider",
		providerHint: "OpenAI-compatible endpoint; Base URL may or may not include /v1.",
		importTitle: "AI import",
		importHint: "Paste a pile of keys and a vendor list (ENV, JSON, CSV or free text). Rules parse it first, then a FreeLLMAPI model (auto by default) fills in vendors, base URLs and ownership; confirm to import as extra providers.",
		importPlaceholder: "e.g.\nDEEPSEEK_API_KEY=sk-...\nSILICONFLOW_API_KEY=sk-...\nGROQ_API_KEY=gsk_...\nor a whole JSON / CSV block",
		importAnalyze: "Parse with AI",
		analyzing: "Parsing…",
		importApply: "Import these providers",
		importAiError: "AI analysis unavailable",
		noBaseUrl: "(no base URL)",
		detectTitle: "One-click detect & import",
		detectHint: "Finds provider credentials already on this machine: environment variables, sign-ins left by any local client, CLI or browser helper (the vendor is identified from the shape of the secret, not from which product wrote it), and OpenAI-compatible services already running. Discovery is offline and read-only; model lists are fetched on import.",
		detectRun: "Detect providers",
		detecting: "Detecting…",
		detectImport: "Import selected",
		noKeyNeeded: "no key needed",
		alreadySaved: "imported",
		subUpstream: "Upstream models",
		subFinal: "Exposed",
		searchModels: "Search models…",
		modelsListTitle: "FreeLLMAPI models",
		modelsHint: "Checked = visible in DSH; unchecked = hidden. auto / auto:<chain> / fusion are models too.",
		finalModelsTitle: "Finally exposed models",
		finalHint: "What DSH's model picker actually offers (upstream + extra providers + groups, minus hidden).",
		kindAuto: "auto",
		kindChain: "chain",
		kindFusion: "fusion",
		kindModel: "model",
		kindExtra: "direct",
		kindGroup: "group",
		visibleToggle: "Visible in DSH",
		strategyLabel: "strategy",
		groupsTitle: "Model groups",
		groupsHint: "The group name is the request model id. random: shuffle the members and fail over; synthesize: ask every member, then a judge merges the answers; best_of: ask every member, then a judge picks the best.",
		newGroup: "New group",
		groupName: "Group name (model id)",
		groupNameHint: "Letters, digits, dots, underscores and hyphens only; must not collide with an existing model id (upstream wins).",
		groupDescription: "Description",
		groupStrategy: "Strategy",
		strategyRandom: "random · shuffle + failover",
		strategySynthesize: "synthesize · merge answers",
		strategyBestOf: "best_of · pick the best",
		groupMembers: "Members",
		groupMembersHint: "Pick from upstream / extra provider models (multi-select)",
		groupSave: "Save group",
		groupEdit: "Edit",
		groupDelete: "Delete",
		groupEnabled: "Enabled",
		noGroups: "No model groups yet. Click “New group” to create one.",
		groupNoMembers: "Pick at least one member model.",
		groupBadName: "Invalid group name (letters, digits, dots, underscores, hyphens only).",
		judgeTitle: "Judge / synthesizer model",
		judgeModel: "Judge model",
		judgeAuto: "Auto (auto)",
		judgeHint: "Used by synthesize and best_of; auto lets FreeLLMAPI choose.",
		synthPrompt: "Merge / judge prompt (optional)",
		synthPromptPlaceholder: "Leave empty to use the built-in prompt.",
		settingsTitle: "Connection settings",
		enabledLabel: "Enable the FreeLLMAPI provider",
		baseUrlLabel: "FreeLLMAPI URL",
		apiKeyLabel: "Unified API key",
		apiKeyPlaceholder: "Empty = read it from FreeLLMAPI's database",
		freellmapiHomeLabel: "FreeLLMAPI home",
		freellmapiHomePlaceholder: "e.g. C:\\Users\\you\\IdeaProjects\\freellmapi",
		dbPathLabel: "Database path (optional)",
		dbPathPlaceholder: "Empty = <home>/server/data/freeapi.db",
		useAutoKey: "Read the key automatically",
		saveSettings: "Save settings",
		saved: "Settings saved",
		checkinTitle: "Check-in & quota",
		checkinHint: "Runs for vendors that support check-in or quota queries; quota is read live from each vendor's endpoint.",
		checkinRun: "Check in now",
		checkinOnStart: "Check in on Host start",
		checkinEvery: "Repeat every (hours, 0 = never)",
		quotaRefresh: "Refresh quota",
		quotaTitle: "Quota",
		quotaNone: "no quota",
		quotaAt: "updated",
		checkinResult: "Check-in result",
		signinTitle: "One-click browser sign-in",
		signinHint: "Only vendors that sign in through a web page appear here. One click opens their sign-in page; once you are signed in it completes by itself — nothing to paste.",
		signinStart: "Sign in",
		signinPoll: "I have signed in",
		signinOpened: "Opened the vendor's sign-in page; authorisation completes automatically once you are signed in:",
		signinWaiting: "Waiting for the sign-in…",
		signinNoVendors: "No vendor here signs in through a web page (the others need an API key).",
		signinDone: "Authorised",
		discoverScanned: "scanned",
		diagnosticsTitle: "Diagnostics",
		settingsHint: "Changing the URL, key, home or database path reloads the model catalogue automatically.",
		settingsSaved: "Saved",
		required: "required"
	};

	// --------------------------------------------------------------- store

	let snapshot;
	let fetchedAt = 0;
	let transportError;
	let actionState;
	const listeners = new Set();
	let timer;

	function view() {
		return { status: snapshot, fetchedAt, transportError, actionState };
	}
	function publish() {
		for (const listener of [...listeners]) listener(view());
	}
	async function load() {
		try {
			const response = await fetch(STATUS_PATH, { headers: { accept: "application/json" } });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			snapshot = await response.json();
			fetchedAt = Date.now();
			transportError = undefined;
		} catch (error) {
			transportError = error instanceof Error ? error.message : String(error);
		}
		publish();
	}
	function subscribe(listener) {
		listeners.add(listener);
		listener(view());
		if (listeners.size === 1) {
			timer = setInterval(() => void load(), DEFAULT_POLL_MS);
			if (typeof timer.unref === "function") timer.unref();
			void load();
		}
		return () => { listeners.delete(listener); };
	}
	function useStatus() {
		const [state, setState] = React.useState(() => view());
		React.useEffect(() => subscribe(setState), []);
		return [state, load];
	}

	async function act(action, body) {
		actionState = { phase: "pending", action };
		publish();
		let outcome;
		try {
			const response = await fetch(`${ACTION_PATH}?action=${encodeURIComponent(action)}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body ?? {})
			});
			const payload = await response.json().catch(() => undefined);
			const ok = response.ok && payload?.ok !== false;
			outcome = { ok, action, payload, message: payload?.message ?? payload?.error };
			actionState = {
				phase: ok ? "ok" : "failed", action,
				message: payload?.message ?? payload?.error ?? (ok ? undefined : `HTTP ${response.status}`)
			};
		} catch (error) {
			outcome = { ok: false, action, error };
			actionState = { phase: "failed", action, message: error instanceof Error ? error.message : String(error) };
		}
		publish();
		void load();
		return outcome;
	}

	// -------------------------------------------------------------- helpers

	function fmtContext(value) {
		if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "";
		if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M ctx`;
		if (value >= 1_000) return `${Math.round(value / 1_000)}K ctx`;
		return `${value} ctx`;
	}

	function badge(text, ok) {
		return h("span", { className: `lb-badge${ok ? " lb-badge-ok" : ""}` }, text);
	}

	function ActionBanner({ t, state }) {
		const a = state.actionState;
		if (!a) return null;
		if (a.phase === "pending") return h("div", { className: "lb-banner" }, `${t("working")}…`);
		return h("div", { className: `lb-banner${a.phase === "failed" ? " lb-banner-error" : ""}` }, a.message ?? (a.phase === "ok" ? t("done") : t("failed")));
	}

	function statCard(label, value) {
		return h("div", { className: "lb-stat" },
			h("div", { className: "lb-num" }, String(value)),
			h("div", { className: "lb-muted" }, label)
		);
	}

	function field(label, control, hint) {
		return h("label", { className: "lb-field" },
			h("span", { className: "lb-field-label" }, label),
			control,
			hint ? h("span", { className: "lb-muted" }, hint) : null
		);
	}

	// ------------------------------------------------------------ OverviewTab

	function OverviewTab({ t, state }) {
		const s = state.status;
		const [testing, setTesting] = React.useState(false);
		const [testModel, setTestModel] = React.useState("");
		const [testResult, setTestResult] = React.useState(null);
		if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
		const up = s.upstream ?? {};
		const db = s.db ?? {};
		const counts = s.counts ?? {};
		const visible = s.catalogVisible ?? [];
		const chosen = testModel || (visible[0]?.wire ?? "");
		const runTest = async () => {
			setTesting(true);
			setTestResult(null);
			const out = await act(ACTIONS.testModel, { model: chosen });
			setTesting(false);
			setTestResult(out.payload ?? { ok: false, error: out.error ? String(out.error) : t("failed") });
		};
		return h("div", { className: "lb-panel" },
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("connTitle")),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("connStatus")),
					h("span", { className: "lb-row-value" }, h("span", { className: `lb-dot ${up.reachable ? "" : "lb-dot-off"}` }), up.reachable ? t("reachable") : t("unreachable"))
				),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("connAddress")),
					h("span", { className: "lb-row-value", title: up.v1 ?? "" }, up.v1 ?? up.baseUrl ?? "—")
				),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("connKey")),
					h("span", { className: "lb-row-value" }, (s.settings?.hasApiKey || db.unifiedKeyFound) ? t("keyReady") : t("keyMissing"))
				),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("connDb")),
					h("span", { className: "lb-row-value", title: db.path ?? "" }, db.found ? (db.path || t("dbFound")) : t("dbNotFound"))
				),
				up.reachable ? null : h("div", { className: "lb-banner lb-banner-error" }, `${t("upstreamDown")}${up.error ? `：${up.error}` : ""}`),
				!up.reachable ? h("div", { className: "lb-muted" }, t("upstreamHint")) : null,
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshModels, {}) }, t("refreshModels")),
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.openDashboard, {}) }, t("openDashboard")),
					h("button", { type: "button", className: "lb-btn", disabled: testing || chosen.length === 0, onClick: () => void runTest() }, testing ? t("testing") : t("selfTest"))
				),
				h("div", { className: "lb-inline" },
					h("span", { className: "lb-row-label" }, t("selfTestModel")),
					h("select", { className: "lb-input lb-select lb-grow", value: chosen, onChange: (e) => setTestModel(e.target.value) },
						visible.map((entry) => h("option", { key: entry.wire, value: entry.wire }, entry.wire))
					)
				),
				testResult ? h("div", { className: `lb-banner${testResult.ok ? "" : " lb-banner-error"}` },
					testResult.ok ? `${t("selfTestOk")}：${testResult.reply ?? ""}（${testResult.elapsedMs ?? 0}ms）` : `${t("selfTestFail")}：${testResult.error ?? "unknown"}`) : null
			),
			h("div", { className: "lb-grid" },
				statCard(t("statUpstream"), counts.upstream ?? 0),
				statCard(t("statExtra"), counts.extra ?? 0),
				statCard(t("statGroups"), counts.groups ?? 0),
				statCard(t("statVisible"), counts.visible ?? 0)
			),
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("quickTitle")),
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.routeCheck, {}) }, t("routeCheck")),
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.discoverProviders, {}) }, t("detectRun"))
				),
				s.settings?.enabled === false ? h("div", { className: "lb-banner" }, t("disabledHint")) : null
			)
		);
	}

	// ----------------------------------------------------------- ProvidersTab

	function ProvidersTab({ t, state }) {
		const s = state.status;
		/** Add-provider flow: "list" (catalogue) → "form" (key for one preset). */
		const [adding, setAdding] = React.useState(null);
		const [query, setQuery] = React.useState("");
		const [keyInput, setKeyInput] = React.useState("");
		const [baseInput, setBaseInput] = React.useState("");
		const [busy, setBusy] = React.useState(false);
		const [sessionResult, setSessionResult] = React.useState(null);
		const [detecting, setDetecting] = React.useState(false);
		// Bulk import: one pasted blob → parsed providers, confirmed once.
		const [importText, setImportText] = React.useState("");
		const [importing, setImporting] = React.useState(false);
		const [importResult, setImportResult] = React.useState(null);
		if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));

		const extras = s.settings?.extraProviders ?? [];
		const fm = s.providers?.freellmapi ?? [];
		const presets = s.presets ?? [];
		const connected = new Set(extras.map((p) => p.id));
		const q = query.trim().toLowerCase();
		const offered = presets.filter((preset) => {
			if (q.length === 0) return true;
			return preset.id.includes(q) || preset.name.toLowerCase().includes(q) || (preset.note ?? "").toLowerCase().includes(q);
		});

		const saveExtras = (list) => act(ACTIONS.saveProviders, { providers: list });

		const startAdd = (preset) => {
			setAdding(preset);
			setKeyInput("");
			const known = (s.vendors ?? []).find((v) => v.id === preset.id);
			setBaseInput(known?.baseUrl ?? "");
		};

		/** Save one preset vendor with the key the user pasted. */
		const submitAdd = async () => {
			if (adding === null) return;
			setBusy(true);
			const out = await act(ACTIONS.addProvider, {
				preset: adding.id,
				apiKey: keyInput.trim(),
				baseUrl: baseInput.trim()
			});
			setBusy(false);
			if (out.ok) { setAdding(null); setKeyInput(""); }
		};

		/** Adopt whatever this machine already has signed in. */
		const detectSessions = async () => {
			setDetecting(true);
			const out = await act(ACTIONS.detectSessions, {});
			setDetecting(false);
			setSessionResult(out.payload ?? { ok: false, error: out.error ? String(out.error) : t("failed") });
		};
		const importSessions = async () => {
			const ids = (sessionResult?.providers ?? []).filter((p) => !p.alreadySaved).map((p) => p.id);
			const out = await act(ACTIONS.importSession, ids.length > 0 ? { ids } : {});
			if (out.ok) setSessionResult(null);
		};

		/** Parse the pasted blob. Keys stay on the Host; only masks come back. */
		const analyzeImport = async () => {
			if (importText.trim().length === 0) return;
			setImporting(true);
			const out = await act(ACTIONS.aiImport, { text: importText });
			setImporting(false);
			setImportResult(out.payload ?? { ok: false, error: out.error ? String(out.error) : t("failed") });
		};
		const applyImport = async () => {
			const token = importResult?.token;
			if (typeof token !== "string" || token.length === 0) return;
			setImporting(true);
			const out = await act(ACTIONS.applyImport, { token });
			setImporting(false);
			if (out.ok) {
				setImportResult(null);
				setImportText("");
			}
		};

		return h("div", { className: "lb-panel" },
			// ---------------------------------------------------------- connected
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, `${t("connectedProviders")}（${extras.length}）`),
				extras.length === 0
					? h("div", { className: "lb-muted" }, t("noProvidersYet"))
					: h("ul", { className: "lb-list" }, extras.map((p) => h("li", { key: p.id, className: "lb-item" },
						h("label", { className: "lb-check lb-grow", style: { alignItems: "flex-start" } },
							h("input", {
								type: "checkbox", checked: p.enabled !== false,
								onChange: (e) => void saveExtras(extras.map((x) => x.id === p.id ? { ...x, enabled: e.target.checked } : x))
							}),
							h("span", { className: "lb-item-main" },
								h("span", { className: "lb-item-title" }, p.name,
									p.canQuota ? badge(t("quotaBadge")) : null,
									p.canCheckin ? badge(t("checkinBadge")) : null,
									p.quota ? badge(`${p.quota.label ?? ""} ${p.quota.available ?? ""} ${p.quota.currency ?? ""}`.trim()) : null
								),
								h("span", { className: "lb-item-sub" }, `${p.baseUrl} · ${p.hasApiKey ? p.apiKeyMasked : t("noKeyNeeded")}`)
							)
						),
						h("button", { type: "button", className: "lb-btn", onClick: () => void saveExtras(extras.filter((x) => x.id !== p.id)) }, t("delete"))
					))),
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => { setAdding(null); setQuery(""); } }, t("addProvider")),
					h("button", { type: "button", className: "lb-btn", disabled: detecting, onClick: () => void detectSessions() }, detecting ? t("detecting") : t("importSession")),
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshQuotas, {}) }, t("quotaRefresh"))
				),
				// session import preview
				sessionResult ? h("div", { className: `lb-banner${sessionResult.ok === false ? " lb-banner-error" : ""}` },
					sessionResult.ok === false ? (sessionResult.error ?? t("failed")) : (sessionResult.message ?? "")) : null,
				(sessionResult?.providers ?? []).length > 0 ? h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn lb-primary", onClick: () => void importSessions() },
						`${t("importSelected")}（${sessionResult.providers.filter((p) => !p.alreadySaved).length}）`)
				) : null,
				(sessionResult?.providers ?? []).length > 0 ? h("ul", { className: "lb-list" },
					sessionResult.providers.map((p) => h("li", { key: p.id, className: "lb-item" },
						h("div", { className: "lb-item-main" },
							h("span", { className: "lb-item-title" }, p.name, badge(p.alreadySaved ? t("alreadySaved") : p.source)),
							h("span", { className: "lb-item-sub" }, `${p.keyHint || t("noKeyNeeded")}${p.detail ? ` · ${p.detail}` : ""}`)
						)
					))
				) : null
			),

			// ------------------------------------------------------ preset picker
			adding === null ? h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, `${t("presetTitle")}（${offered.length}）`),
				h("div", { className: "lb-muted" }, t("presetHint")),
				h("input", { className: "lb-input", placeholder: t("searchProviders"), value: query, onChange: (e) => setQuery(e.target.value) }),
				h("ul", { className: "lb-list" }, offered.map((preset) => h("li", { key: preset.id, className: "lb-item" },
					h("div", { className: "lb-item-main" },
						h("span", { className: "lb-item-title" }, preset.name,
							connected.has(preset.id) ? badge(t("alreadySaved")) : null,
							preset.keyless ? badge(t("keyless")) : null),
						preset.note ? h("span", { className: "lb-item-sub" }, preset.note) : null
					),
					h("button", { type: "button", className: "lb-btn", onClick: () => startAdd(preset) }, t("connect"))
				)))
			) : h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, `${t("connect")}：${adding.name}`),
				adding.note ? h("div", { className: "lb-muted" }, adding.note) : null,
				field(t("providerKey"), h("input", {
					className: "lb-input", type: "password", value: keyInput,
					placeholder: adding.keyless ? t("keylessHint") : t("pasteKey"),
					onChange: (e) => setKeyInput(e.target.value)
				})),
				field(t("providerBaseUrl"), h("input", {
					className: "lb-input", value: baseInput,
					placeholder: "https://…/v1",
					onChange: (e) => setBaseInput(e.target.value)
				})),
				h("div", { className: "lb-btn-row" },
					h("button", {
						type: "button", className: "lb-btn lb-btn-primary", disabled: busy,
						onClick: () => void submitAdd()
					}, busy ? t("working") : t("saveProvider")),
					// Vendors without a console page (the "custom" escape hatch) get no link.
					adding.url ? h("button", {
						type: "button", className: "lb-btn",
						onClick: () => void act(ACTIONS.openDashboard, { url: adding.url })
					}, t("openKeyPage")) : null,
					h("button", { type: "button", className: "lb-btn", onClick: () => setAdding(null) }, t("cancel"))
				),
				h("div", { className: "lb-muted" }, t("addProviderHint"))
			),

			// ------------------------------------------------------- bulk import
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("bulkTitle")),
				h("div", { className: "lb-muted" }, t("bulkHint")),
				h("textarea", {
					className: "lb-input lb-textarea", value: importText,
					placeholder: t("bulkPlaceholder"),
					onChange: (e) => setImportText(e.target.value)
				}),
				h("div", { className: "lb-btn-row" },
					h("button", {
						type: "button", className: "lb-btn lb-btn-primary",
						disabled: importing || importText.trim().length === 0,
						onClick: () => void analyzeImport()
					}, importing ? t("analyzing") : t("bulkParse")),
					(importResult?.providers ?? []).length > 0
						? h("button", { type: "button", className: "lb-btn", onClick: () => void applyImport() },
							`${t("importApply")}（${importResult.providers.length}）`)
						: null
				),
				importResult
					? h("div", { className: `lb-banner${importResult.ok === false ? " lb-banner-error" : ""}` },
						importResult.ok === false ? (importResult.error ?? t("failed")) : (importResult.message ?? ""),
						importResult.aiError ? ` · ${t("importAiError")}：${importResult.aiError}` : "")
					: null,
				(importResult?.providers ?? []).length > 0
					? h("ul", { className: "lb-list" }, importResult.providers.map((p, i) => h("li", { key: p.id ?? i, className: "lb-item" },
						h("div", { className: "lb-item-main" },
							h("div", { className: "lb-item-title" }, p.name || p.id, badge(p.id)),
							h("div", { className: "lb-item-sub" }, `${p.baseUrl || t("noBaseUrl")} · ${p.keyHint ?? ""}`)
						)
					)))
					: null
			)
		);
	}

	// -------------------------------------------------------------- ModelsTab

	function ModelsTab({ t, state }) {
		const s = state.status;
		const [sub, setSub] = React.useState("upstream");
		const [query, setQuery] = React.useState("");
		if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
		const hidden = new Set(s.hiddenModelIds ?? []);
		const toggle = (wire, visible) => {
			const next = visible ? (s.hiddenModelIds ?? []).filter((x) => x !== wire) : [...(s.hiddenModelIds ?? []), wire];
			void act(ACTIONS.updateSettings, { hiddenModelIds: next });
		};
		const upstream = (s.catalog ?? []).filter((e) => e.kind !== "group");
		const visible = s.catalogVisible ?? [];
		const q = query.trim().toLowerCase();
		const match = (e) => q.length === 0 || e.wire.toLowerCase().includes(q) || (e.displayName ?? "").toLowerCase().includes(q);
		const kindLabel = (kind) => ({
			auto: t("kindAuto"), chain: t("kindChain"), fusion: t("kindFusion"),
			model: t("kindModel"), extra: t("kindExtra"), group: t("kindGroup")
		}[kind] ?? kind);
		const subBtn = (label, id) => h("button", {
			type: "button", className: "lb-tab", role: "tab", "aria-selected": sub === id ? "true" : "false",
			style: { flex: "none" }, onClick: () => setSub(id)
		}, label);
		return h("div", { className: "lb-panel" },
			h("div", { className: "lb-tabs", role: "tablist" }, subBtn(t("subUpstream"), "upstream"), subBtn(t("subFinal"), "final")),
			h("div", { className: "lb-inline" },
				h("input", { className: "lb-input lb-grow", placeholder: t("searchModels"), value: query, onChange: (e) => setQuery(e.target.value) }),
				h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshModels, {}) }, t("refresh"))
			),
			sub === "upstream"
				? h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, `${t("modelsListTitle")}（${upstream.filter(match).length}/${upstream.length}）`),
					h("div", { className: "lb-muted" }, t("modelsHint")),
					h("ul", { className: "lb-list" }, upstream.filter(match).map((e) => h("li", { key: e.wire, className: "lb-model" },
						h("input", { type: "checkbox", checked: !hidden.has(e.wire), title: t("visibleToggle"), onChange: (ev) => toggle(e.wire, ev.target.checked) }),
						h("div", { className: "lb-model-main" },
							h("div", { className: "lb-model-name" }, e.displayName ?? e.wire, badge(kindLabel(e.kind), e.kind === "auto" || e.kind === "chain"), h("span", { className: "lb-model-id" }, e.wire)),
							h("div", { className: "lb-model-meta" }, [e.ownedBy, fmtContext(e.contextWindow)].filter(Boolean).join(" · "))
						)
					)))
				)
				: h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, `${t("finalModelsTitle")}（${visible.filter(match).length}）`),
					h("div", { className: "lb-muted" }, t("finalHint")),
					h("ul", { className: "lb-list" }, visible.filter(match).map((e) => h("li", { key: e.wire, className: "lb-model" },
						h("div", { className: "lb-model-main" },
							h("div", { className: "lb-model-name" }, e.displayName ?? e.wire, badge(kindLabel(e.kind), e.kind === "auto" || e.kind === "group"), h("span", { className: "lb-model-id" }, e.wire)),
							h("div", { className: "lb-model-meta" }, [e.strategy ? `${t("strategyLabel")} ${e.strategy}` : "", e.ownedBy, fmtContext(e.contextWindow)].filter(Boolean).join(" · "))
						)
					)))
				)
		);
	}

	// -------------------------------------------------------------- GroupsTab

	function PromptEditor({ t, state }) {
		const s = state.status;
		const [value, setValue] = React.useState(null);
		React.useEffect(() => {
			if (value === null && s?.settings) setValue(s.settings.synthPrompt ?? "");
		}, [s, value]);
		if (value === null) return null;
		return h("div", { className: "lb-form" },
			field(t("synthPrompt"), h("textarea", {
				className: "lb-input lb-textarea", value,
				placeholder: t("synthPromptPlaceholder"),
				onChange: (e) => setValue(e.target.value)
			})),
			h("div", { className: "lb-btn-row" },
				h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.updateSettings, { synthPrompt: value }) }, t("saveSettings"))
			)
		);
	}

	function GroupsTab({ t, state }) {
		const s = state.status;
		const [editing, setEditing] = React.useState(null);
		const [form, setForm] = React.useState({ name: "", description: "", strategy: "random", models: [], enabled: true });
		const [formError, setFormError] = React.useState("");
		if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
		const groups = s.groups ?? [];
		const candidates = (s.catalog ?? []).filter((e) => e.kind !== "group");
		const startNew = () => { setEditing("__new__"); setForm({ name: "", description: "", strategy: "random", models: [], enabled: true }); setFormError(""); };
		const startEdit = (g) => { setEditing(g.name); setForm({ name: g.name, description: g.description ?? "", strategy: g.strategy ?? "random", models: [...(g.models ?? [])], enabled: g.enabled !== false }); setFormError(""); };
		const saveGroup = async () => {
			const entry = { name: form.name.trim(), description: form.description.trim(), strategy: form.strategy, models: form.models, enabled: form.enabled };
			if (entry.name.length === 0 || !/^[A-Za-z0-9._-]+$/.test(entry.name)) { setFormError(t("groupBadName")); return; }
			if (entry.models.length === 0) { setFormError(t("groupNoMembers")); return; }
			const next = editing === "__new__" ? [...groups.filter((g) => g.name !== entry.name), entry] : groups.map((g) => g.name === editing ? entry : g);
			const out = await act(ACTIONS.saveGroups, { groups: next });
			if (out.ok) { setEditing(null); setFormError(""); }
		};
		const toggleEnabled = (g, checked) => void act(ACTIONS.saveGroups, { groups: groups.map((x) => x.name === g.name ? { ...x, enabled: checked } : x) });
		const remove = (g) => void act(ACTIONS.saveGroups, { groups: groups.filter((x) => x.name !== g.name) });
		const toggleMember = (wire, checked) => setForm((f) => ({ ...f, models: checked ? [...new Set([...f.models, wire])] : f.models.filter((m) => m !== wire) }));
		const strategyLabel = (strategy) => ({ random: t("strategyRandom"), synthesize: t("strategySynthesize"), best_of: t("strategyBestOf") }[strategy] ?? strategy);

		return h("div", { className: "lb-panel" },
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, `${t("groupsTitle")}（${groups.length}）`),
				h("div", { className: "lb-muted" }, t("groupsHint")),
				groups.length === 0 ? h("div", { className: "lb-muted" }, t("noGroups")) : h("ul", { className: "lb-list" }, groups.map((g) => h("li", { key: g.name, className: "lb-item" },
					h("label", { className: "lb-check", style: { alignItems: "flex-start" } },
						h("input", { type: "checkbox", checked: g.enabled !== false, title: t("groupEnabled"), onChange: (e) => void toggleEnabled(g, e.target.checked) }),
						h("span", { className: "lb-item-main" },
							h("span", { className: "lb-item-title" }, g.name, badge(strategyLabel(g.strategy))),
							h("span", { className: "lb-item-sub" }, `${g.models.join(" · ")}${g.description ? ` — ${g.description}` : ""}`)
						)
					),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", onClick: () => startEdit(g) }, t("groupEdit")),
						h("button", { type: "button", className: "lb-btn", onClick: () => void remove(g) }, t("groupDelete"))
					)
				))),
				editing === null ? h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: startNew }, t("newGroup"))
				) : null
			),
			editing !== null ? h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, editing === "__new__" ? t("newGroup") : `${t("groupEdit")}：${editing}`),
				h("div", { className: "lb-form" },
					field(t("groupName"), h("input", {
						className: "lb-input", value: form.name, disabled: editing !== "__new__",
						onChange: (e) => setForm({ ...form, name: e.target.value })
					}), t("groupNameHint")),
					field(t("groupDescription"), h("input", { className: "lb-input", value: form.description, onChange: (e) => setForm({ ...form, description: e.target.value }) })),
					field(t("groupStrategy"), h("select", { className: "lb-input lb-select", value: form.strategy, onChange: (e) => setForm({ ...form, strategy: e.target.value }) },
						h("option", { value: "random" }, t("strategyRandom")),
						h("option", { value: "synthesize" }, t("strategySynthesize")),
						h("option", { value: "best_of" }, t("strategyBestOf"))
					)),
					h("label", { className: "lb-check" },
						h("input", { type: "checkbox", checked: form.enabled, onChange: (e) => setForm({ ...form, enabled: e.target.checked }) }),
						t("groupEnabled")
					),
					h("div", { className: "lb-field" },
						h("span", { className: "lb-field-label" }, `${t("groupMembers")}（${form.models.length}）`),
						h("div", { className: "lb-muted" }, t("groupMembersHint")),
						h("div", { className: "lb-member-grid" }, candidates.map((e) => h("label", { key: e.wire, className: "lb-check", title: e.wire },
							h("input", { type: "checkbox", checked: form.models.includes(e.wire), onChange: (ev) => toggleMember(e.wire, ev.target.checked) }),
							h("span", { className: "lb-item-main" },
								h("span", { className: "lb-item-title", style: { fontWeight: 400 } }, e.displayName ?? e.wire),
								h("span", { className: "lb-item-sub" }, e.wire)
							)
						)))
					),
					formError.length > 0 ? h("div", { className: "lb-banner lb-banner-error" }, formError) : null,
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => void saveGroup() }, t("groupSave")),
						h("button", { type: "button", className: "lb-btn", onClick: () => { setEditing(null); setFormError(""); } }, t("cancel"))
					)
				)
			) : null,
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("judgeTitle")),
				h("div", { className: "lb-inline" },
					h("span", { className: "lb-row-label" }, t("judgeModel")),
					h("select", {
						className: "lb-input lb-select lb-grow", value: s.settings?.judgeModel ?? "",
						onChange: (e) => void act(ACTIONS.updateSettings, { judgeModel: e.target.value })
					},
						h("option", { value: "" }, t("judgeAuto")),
						candidates.map((e) => h("option", { key: e.wire, value: e.wire }, e.wire))
					)
				),
				h("div", { className: "lb-muted" }, t("judgeHint")),
				h(PromptEditor, { t, state })
			)
		);
	}

	// ------------------------------------------------------------- FreePoolTab

	function FreePoolTab({ t, state }) {
		const s = state.status;
		if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
		const pool = s.freePool ?? { tiers: {}, models: [] };
		const tiers = pool.tiers ?? {};
		const cooldowns = s.freePoolCooldowns ?? [];
		const tierRows = [
			["auto", t("tierAuto")],
			["smart", t("tierSmart")],
			["fast", t("tierFast")]
		];
		return h("div", { className: "lb-panel" },
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("freePoolTitle")),
				h("div", { className: "lb-muted" }, t("freePoolHint")),
				(pool.models ?? []).length === 0
					? h("div", { className: "lb-muted" }, t("freePoolEmpty"))
					: h("div", { className: "lb-chips" }, pool.models.map((id) => h("span", { key: id, className: "lb-chip" }, id)))
			),
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("freePoolTiers")),
				h("ul", { className: "lb-list" }, tierRows.map(([tier, label]) => {
					const members = tiers[tier] ?? [];
					return h("li", { key: tier, className: "lb-item" },
						h("div", { className: "lb-item-main" },
							h("div", { className: "lb-item-title" }, label, badge(`free/${tier}`)),
							h("div", { className: "lb-item-sub" }, members.length === 0
								? t("freePoolTierEmpty")
								: members.slice(0, 6).map((m) => m.alias ?? m).join(" · ") + (members.length > 6 ? ` … +${members.length - 6}` : ""))
						)
					);
				})),
				h("div", { className: "lb-muted" }, t("freePoolOrderHint"))
			),
			cooldowns.length > 0 ? h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("freePoolCooldown")),
				h("ul", { className: "lb-list" }, cooldowns.map((c) => h("li", { key: c.source, className: "lb-item" },
					h("span", { className: "lb-item-sub" }, `${c.source} → ${new Date(c.until).toLocaleString()}`)
				)))
			) : null
		);
	}

	// --------------------------------------------------------------- EngineTab

	function EngineTab({ t, state }) {
		const s = state.status;
		if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
		const engine = s.engine ?? {};
		return h("div", { className: "lb-panel" },
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("engineTitle")),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("engineStatus")),
					h("span", { className: "lb-row-value" },
						h("span", { className: `lb-dot ${engine.running ? "" : "lb-dot-off"}` }),
						engine.running ? t("engineRunning") : t("engineStopped"))
				),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("engineVersion")),
					h("span", { className: "lb-row-value" }, engine.installed ?? "—")
				),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("engineAddress")),
					h("span", { className: "lb-row-value", title: engine.baseUrl ?? "" }, engine.baseUrl ?? "—")
				),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("engineModels")),
					h("span", { className: "lb-row-value" }, String(engine.models ?? 0))
				),
				engine.canStart === false ? h("div", { className: "lb-banner lb-banner-error" }, t("engineMissing")) : null,
				h("div", { className: "lb-muted" }, t("engineHint"))
			),
			(engine.log ?? []).length > 0 ? h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("engineLog")),
				h("ul", { className: "lb-list" }, engine.log.map((line, i) => h("li", { key: i, className: "lb-item" },
					h("span", { className: "lb-item-sub" }, line)
				)))
			) : null
		);
	}

	// ------------------------------------------------------------ SettingsTab

	function SettingsTab({ t, state }) {
		const s = state.status;
		const [form, setForm] = React.useState(null);
		/** Browser sign-in state (declared before any early return: hooks order). */
		const [signinVendor, setSigninVendor] = React.useState("");
		const [signinId, setSigninId] = React.useState(null);
		const [signinUrl, setSigninUrl] = React.useState("");
		const [signinDone, setSigninDone] = React.useState(false);
		const [signinBusy, setSigninBusy] = React.useState(false);
		React.useEffect(() => {
			if (form === null && s?.settings) {
				setForm({
					enabled: s.settings.enabled !== false,
					baseUrl: s.settings.baseUrl ?? "",
					apiKey: "",
					freellmapiHome: s.settings.freellmapiHome ?? "",
					dbPath: s.settings.dbPath ?? "",
					judgeModel: s.settings.judgeModel ?? "",
					synthPrompt: s.settings.synthPrompt ?? ""
				});
			}
		}, [s, form]);
		// Poll the pending session; when the browser has handed the credential back
		// the Host completes it with no further input. Declared before the early
		// return below: hooks must run in the same order on every render.
		React.useEffect(() => {
			if (signinId === null) return undefined;
			let cancelled = false;
			const tick = async () => {
				const out = await act(ACTIONS.pollSignin, { id: signinId });
				if (cancelled) return;
				const payload = out.payload ?? {};
				if (payload.ready === true) {
					const done = await act(ACTIONS.finishSignin, { id: signinId });
					if (cancelled) return;
					if (done.ok) {
						setSigninDone(true);
						setSigninId(null);
						setSigninUrl("");
					}
				}
			};
			const timer = setInterval(() => void tick(), 1_500);
			void tick();
			return () => { cancelled = true; clearInterval(timer); };
		}, [signinId]);
		if (!s || form === null) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
		const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

		// Only sources that sign in through a web page may appear here.
		const signinVendors = (s.presets ?? []).filter((p) => p.webAuth === true);
		const activeSigninVendor = signinVendor || (signinVendors[0]?.id ?? "");
		const startSignin = async () => {
			if (activeSigninVendor.length === 0) return;
			setSigninBusy(true);
			setSigninDone(false);
			const out = await act(ACTIONS.startSignin, { vendor: activeSigninVendor });
			setSigninBusy(false);
			const payload = out.payload ?? {};
			if (payload.ok === true && typeof payload.id === "string") {
				setSigninId(payload.id);
				setSigninUrl(payload.authorizeUrl ?? "");
			}
		};
		const finishSignin = async () => {
			if (signinId === null) return;
			setSigninBusy(true);
			const out = await act(ACTIONS.finishSignin, { id: signinId });
			setSigninBusy(false);
			if (out.ok) { setSigninDone(true); setSigninId(null); setSigninUrl(""); }
		};
		const save = async () => {
			const patch = {
				enabled: form.enabled,
				baseUrl: form.baseUrl.trim(),
				freellmapiHome: form.freellmapiHome.trim(),
				dbPath: form.dbPath.trim(),
				judgeModel: form.judgeModel.trim(),
				synthPrompt: form.synthPrompt
			};
			if (form.apiKey.trim().length > 0) patch.apiKey = form.apiKey.trim();
			const out = await act(ACTIONS.updateSettings, patch);
			if (out.ok) setForm((f) => ({ ...f, apiKey: "" }));
		};
		return h("div", { className: "lb-panel" },
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("settingsTitle")),
				h("label", { className: "lb-check" },
					h("input", { type: "checkbox", checked: form.enabled, onChange: set("enabled") }),
					t("enabledLabel")
				),
				field(t("baseUrlLabel"), h("input", { className: "lb-input", value: form.baseUrl, onChange: set("baseUrl") })),
				field(t("apiKeyLabel"), h("input", {
					className: "lb-input", type: "password", value: form.apiKey,
					placeholder: s.settings.hasApiKey ? `${s.settings.apiKeyMasked} · ${t("apiKeyPlaceholder")}` : t("apiKeyPlaceholder"),
					onChange: set("apiKey")
				})),
				s.settings.hasApiKey ? h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.updateSettings, { apiKey: "" }) }, t("useAutoKey"))
				) : null,
				field(t("freellmapiHomeLabel"), h("input", { className: "lb-input", value: form.freellmapiHome, placeholder: t("freellmapiHomePlaceholder"), onChange: set("freellmapiHome") })),
				field(t("dbPathLabel"), h("input", { className: "lb-input", value: form.dbPath, placeholder: t("dbPathPlaceholder"), onChange: set("dbPath") })),
				h("div", { className: "lb-muted" }, t("settingsHint")),
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => void save() }, t("saveSettings"))
				)
			),
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("checkinTitle")),
				h("div", { className: "lb-muted" }, t("checkinHint")),
				h("label", { className: "lb-check" },
					h("input", {
						type: "checkbox", checked: s.settings?.checkin?.onStart !== false,
						onChange: (e) => void act(ACTIONS.updateSettings, { checkin: { ...(s.settings?.checkin ?? {}), onStart: e.target.checked } })
					}),
					t("checkinOnStart")
				),
				field(t("checkinEvery"), h("input", {
					className: "lb-input", type: "number", min: 0, max: 168,
					value: String(s.settings?.checkin?.everyHours ?? 24),
					onChange: (e) => void act(ACTIONS.updateSettings, { checkin: { ...(s.settings?.checkin ?? {}), everyHours: Number(e.target.value) } })
				})),
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn lb-primary", onClick: () => void act(ACTIONS.runCheckin, {}) }, t("checkinRun")),
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshQuotas, {}) }, t("quotaRefresh"))
				),
				Array.isArray(s.checkin?.results) && s.checkin.results.length > 0
					? h("div", { className: "lb-chips" }, s.checkin.results.map((r) => h("span", { key: r.id, className: "lb-chip" }, `${r.name ?? r.id} ${r.ok ? "✓" : "✗"}`)))
					: null
			),
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("signinTitle")),
				h("div", { className: "lb-muted" }, t("signinHint")),
				signinVendors.length === 0
					? h("div", { className: "lb-muted" }, t("signinNoVendors"))
					: h("div", { className: "lb-inline" },
						h("select", {
							className: "lb-input lb-select lb-grow", value: activeSigninVendor,
							onChange: (e) => setSigninVendor(e.target.value)
						},
							signinVendors.map((v) => h("option", { key: v.id, value: v.id }, v.name))
						),
						h("button", { type: "button", className: "lb-btn lb-primary", disabled: signinBusy, onClick: () => void startSignin() }, t("signinStart"))
					),
				// No paste field: the loopback callback captures the credential and the
				// page polls until it lands, so the user only signs in.
				signinId !== null ? h("div", { className: "lb-form" },
					signinUrl
						? h("div", { className: "lb-banner" }, `${t("signinOpened")} ${signinUrl}`)
						: h("div", { className: "lb-banner" }, t("signinWaiting")),
					signinDone ? h("div", { className: "lb-banner" }, t("signinDone")) : null,
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", disabled: signinBusy, onClick: () => void finishSignin() }, t("signinPoll")),
						h("button", { type: "button", className: "lb-btn", onClick: () => { void act(ACTIONS.cancelSignin, { id: signinId }); setSigninId(null); setSigninUrl(""); setSigninDone(false); } }, t("cancel"))
					)
				) : null
			),
			h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("diagnosticsTitle")),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("connDb")),
					h("span", { className: "lb-row-value", title: s.db?.path ?? "" }, s.db?.found ? (s.db?.path ?? t("dbFound")) : t("dbNotFound"))
				),
				s.db?.found === false && Array.isArray(s.db?.searched) && s.db.searched.length > 0
					? h("ul", { className: "lb-list" }, s.db.searched.map((p) => h("li", { key: p, className: "lb-item" }, h("span", { className: "lb-item-sub" }, p))))
					: null,
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.routeCheck, {}) }, t("routeCheck")),
					h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshProviders, {}) }, t("refresh"))
				)
			)
		);
	}

	// --------------------------------------------------------------- section

	function SettingsPanel({ t }) {
		const [tab, setTab] = React.useState("overview");
		const [state] = useStatus();
		const tabs = [
			["overview", t("tabOverview")],
			["providers", t("tabProviders")],
			["models", t("tabModels")],
			["free", t("tabFree")],
			["groups", t("tabGroups")],
			["engine", t("tabEngine")],
			["settings", t("tabSettings")]
		];
		let body;
		if (tab === "overview") body = h(OverviewTab, { t, state });
		else if (tab === "providers") body = h(ProvidersTab, { t, state });
		else if (tab === "models") body = h(ModelsTab, { t, state });
		else if (tab === "free") body = h(FreePoolTab, { t, state });
		else if (tab === "groups") body = h(GroupsTab, { t, state });
		else if (tab === "engine") body = h(EngineTab, { t, state });
		else body = h(SettingsTab, { t, state });

		return h("div", { className: "lb-root lb-page" },
			h("div", { className: "lb-head" },
				h("div", { className: "lb-head-text" },
					h("div", { className: "lb-title" }, t("title")),
					h("div", { className: "lb-sub" }, t("subtitle"))
				)
			),
			state.transportError !== undefined
				? h("div", { className: "lb-banner lb-banner-error" }, `${t("pollError")}: ${state.transportError}`)
				: null,
			h("div", { className: "lb-tabs", role: "tablist" },
				tabs.map(([id, label]) => h("button", {
					key: id, className: "lb-tab", role: "tab", "aria-selected": tab === id ? "true" : "false",
					onClick: () => setTab(id)
				}, label))
			),
			h(ActionBanner, { t, state }),
			body
		);
	}

	function PluginPage({ t }) {
		return h(SettingsPanel, { t });
	}

	// ------------------------------------------------------------------- apply

	return {
		inject: ["slots", "locale"],
		apply(context) {
			// The locale service allows one owner per (namespace, locale). During a
			// hot reload the previous instance may still hold the pair for a tick;
			// claim whatever is free and take the rest as the old owner releases
			// it, rather than failing the whole plugin.
			context.effect(() => {
				const disposers = [];
				const claimed = new Set();
				let busy = false;
				let stop;
				const claim = () => {
					if (busy) return;
					busy = true;
					try {
						for (const [locale, dict] of [["zh", zh], ["en", en]]) {
							if (claimed.has(locale)) continue;
							try {
								disposers.push(context.locale.register(NAMESPACE, locale, dict));
								claimed.add(locale);
							} catch {
								// Still owned by an instance that has not released it yet.
							}
						}
					} finally {
						busy = false;
					}
				};
				claim();
				if (claimed.size < 2 && typeof context.locale.subscribe === "function") {
					stop = context.locale.subscribe(() => {
						claim();
						if (claimed.size >= 2 && stop !== undefined) {
							const off = stop;
							stop = undefined;
							off();
						}
					});
				}
				return () => {
					if (stop !== undefined) { stop(); stop = undefined; }
					for (const dispose of disposers.splice(0)) {
						try { dispose(); } catch { /* already released */ }
					}
				};
			}, "dsh-connect-freellmapi locale");
			const t = context.locale.bind(NAMESPACE);

			try {
				context.slots.inject("settings.section", () =>
					context.slots.register(
						{ name: "settings.section", id: SETTINGS_SECTION_ID, order: 45, label: () => t("navPanel"), locale: NAMESPACE, inject: () => ({ t }) },
						SettingsPanel
					)
				);
			} catch (error) {
				console.error("[dsh-connect-freellmapi] settings section failed to register:", error);
			}

			try {
				context.slots.inject("settings.section.icon", () =>
					context.slots.register(
						{ name: "settings.section.icon", id: SETTINGS_SECTION_ID, order: 45 },
						(props) => {
							const size = typeof props?.size === "number" && props.size > 0 ? props.size : 16;
							return h("img", {
								src: BRAND_ICON, alt: "", width: size, height: size, "aria-hidden": "true",
								style: { width: `${size}px`, height: `${size}px`, display: "block", borderRadius: "4px", objectFit: "contain", opacity: props?.active === false ? 0.75 : 1 }
							});
						}
					)
				);
			} catch (error) {
				console.error("[dsh-connect-freellmapi] settings icon failed to register:", error);
			}

			try {
				context.slots.inject("plugins.bundle.config", () =>
					context.slots.register(
						{ name: "plugins.bundle.config", id: `${SETTINGS_SECTION_ID}-page`, key: NAMESPACE, locale: NAMESPACE, inject: () => ({ t }) },
						PluginPage
					)
				);
			} catch (error) {
				console.error("[dsh-connect-freellmapi] plugin page failed to register:", error);
			}
		}
	};
}





