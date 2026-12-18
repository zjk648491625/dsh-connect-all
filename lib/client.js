/**
 * dsh-connect-all — browser bundle.
 *
 * One compact settings section with five tabs: overview, providers (FreeLLMAPI
 * + discovered vendors), models (upstream / finally exposed), model
 * groups (random / synthesize / best_of), and settings (connection, AI import).
 *
 * The bundle is a classic script loaded through the host module loader; it only
 * requires services the host injects, so nothing is bundled here.
 *
 * @module dsh-connect-all/client
 */

(function () {
	(function () {
		const loader = globalThis.__ModuleLoader__;
		if (loader === undefined) return;
		loader.load({ id: "@zjk01/dsh-connect-all", factory });
	})()

	function factory(require) {
		const React = require("react");
		const h = React.createElement;

		const NAMESPACE = "dsh-connect-all";
		const PACKAGE_NAME = "@zjk01/dsh-connect-all";
		const SETTINGS_SECTION_ID = NAMESPACE;
		const STATUS_PATH = "/plugins/dsh-connect-all/status";
		const ACTION_PATH = "/plugins/dsh-connect-all/action";
		const STYLE_ID = "dsh-connect-all/client.css";
		const DEFAULT_POLL_MS = 15_000;

		const ACTIONS = {
			updateSettings: "update-settings",
			refreshModels: "refresh-models",
			refreshProviders: "refresh-providers",
			saveGroups: "save-groups",
			aiGenerateGroup: "ai-generate-group",
			aiImport: "ai-import",
			applyImport: "apply-import",
			saveProviders: "save-providers",
			addProvider: "add-provider",
			detectSessions: "detect-sessions",
			detectLocal: "detect-local",
			importSession: "import-session",
			discoverProviders: "discover-providers",
			importDiscovered: "import-discovered",
			startSignin: "start-signin",
			pollSignin: "poll-signin",
			finishSignin: "finish-signin",
			engineCallback: "engine-callback",
			cancelSignin: "cancel-signin",
			refreshQuotas: "refresh-quotas",
			runCheckin: "run-checkin",
			checkinSetAuto: "checkin-set-auto",
			checkinState: "checkin-state",
			checkinAddManual: "checkin-add-manual",
			checkinRemoveManual: "checkin-remove-manual",
			checkinAddQoder: "checkin-add-qoder",
			checkinRemoveQoder: "checkin-remove-qoder",
			checkinAddDoubao: "checkin-add-doubao",
			checkinRemoveDoubao: "checkin-remove-doubao",
			checkinScanDoubao: "checkin-scan-doubao",
			checkinRemoveOfficeAce: "checkin-remove-officeace",
			checkinImportCustom: "checkin-import-custom",
			checkinDeleteCustom: "checkin-delete-custom",
			officeaceStart: "officeace-login-start",
			officeacePoll: "officeace-login-poll",
			officeaceCancel: "officeace-login-cancel",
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
	.lb-page { display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; max-height: 100%; padding: 2px 0; overflow: hidden; }
	.lb-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex: none; }
	.lb-head-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
	.lb-title { font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary, CanvasText); }
	.lb-tabs { display: flex; gap: 6px; padding: 3px; border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); flex: none; }
	.lb-tab { flex: 1; padding: 5px 10px; border: 0; border-radius: calc(var(--dsw-radius-lg, 12px) - 3px); background: transparent; color: var(--dsw-alias-label-tertiary, #888); font-size: 13px; font-weight: 500; line-height: 1.3; cursor: pointer; transition: background-color .12s ease, color .12s ease; }
	.lb-tab:hover { color: var(--dsw-alias-label-primary, CanvasText); }
	.lb-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #5686fe); outline-offset: 1px; }
	.lb-tab[aria-selected="true"] { background: var(--dsw-alias-bg-layer-3, Canvas); color: var(--dsw-alias-label-primary, CanvasText); box-shadow: var(--dsw-elevation-soft, 0 1px 3px rgba(0,0,0,.14)); }
	.lb-panel { display: flex; flex-direction: column; gap: 7px; min-height: 0; }
	.lb-page > .lb-panel { flex: 1 1 auto; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; padding-right: 2px; }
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
	.lb-list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
	.lb-model { display: flex; align-items: flex-start; gap: 9px; padding: 4px 8px; border-radius: var(--dsw-radius-md, 8px); transition: background-color .12s ease; }
	.lb-model:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }
	.lb-model input { margin-top: 2px; accent-color: var(--dsw-alias-brand-primary, #5686fe); }
	.lb-model-main { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
	.lb-model-name { font-size: 12px; font-weight: 500; line-height: 1.45; color: var(--dsw-alias-label-primary, CanvasText); word-break: break-word; }
	.lb-model-id { margin-left: 6px; font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #888); }
	.lb-model-meta { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-tertiary, #888); }
	.lb-banner { padding: 7px 10px; border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.1)); color: var(--dsw-alias-label-secondary, #666); font-size: 12px; line-height: 1.5; word-break: break-word; }
	.lb-banner-error { background: rgba(214,64,64,.12); color: var(--dsw-alias-state-error-primary, #d64040); }
	.lb-head .lb-banner { max-height: 64px; overflow-y: auto; }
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
	.lb-chip-ok { background: rgba(46,164,79,.14); color: var(--dsw-alias-state-success-primary, #2ea44f); }
	.lb-filter-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 6px; }
	.lb-threshold { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #888); white-space: nowrap; }
		.lb-threshold .lb-input { padding: 3px 6px; width: 64px; flex: none; }
		.lb-quick-row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
		.lb-title-row { display: flex; align-items: center; gap: 6px; }
		.lb-help { position: relative; display: inline-flex; align-items: center; flex: none; }
		.lb-help-btn { width: 16px; height: 16px; padding: 0; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.4)); background: transparent; color: var(--dsw-alias-label-tertiary, #888); font-size: 10px; font-weight: 600; line-height: 1; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
		.lb-help-btn:hover, .lb-help-btn[aria-expanded="true"] { color: var(--dsw-alias-label-primary, CanvasText); border-color: currentColor; }
		.lb-help-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #5686fe); outline-offset: 1px; }
	.lb-help-pop { position: absolute; top: calc(100% + 6px); left: 0; z-index: 60; width: max-content; max-width: min(360px, 72vw); max-height: min(60vh, 320px); overflow-y: auto; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.25)); background: var(--dsw-alias-bg-layer-2, Canvas); color: var(--dsw-alias-label-primary, CanvasText); font-size: 11px; line-height: 1.6; font-weight: 400; text-align: left; white-space: normal; box-shadow: 0 6px 20px rgba(0,0,0,.18); }
	.lb-help-pop-fixed { position: fixed; }
		.lb-metric-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
		.lb-metric-select { flex: none; min-width: 108px; }
		.lb-range { display: flex; flex-direction: column; gap: 2px; flex: 1 1 200px; min-width: 180px; }
		.lb-range-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary, #666); }
		.lb-range-value { font-weight: 600; color: var(--dsw-alias-label-primary, CanvasText); font-variant-numeric: tabular-nums; }
		.lb-range-track { position: relative; height: 18px; }
		.lb-range-track input[type="range"] { position: absolute; inset: 0; width: 100%; height: 18px; margin: 0; padding: 0; background: transparent; pointer-events: none; -webkit-appearance: none; appearance: none; }
		.lb-range-track input[type="range"]:focus-visible { outline: none; }
		.lb-range-track input[type="range"]::-webkit-slider-runnable-track { height: 4px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.22)); }
		.lb-range-track input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; pointer-events: auto; width: 14px; height: 14px; margin-top: -5px; border-radius: 50%; border: 2px solid var(--dsw-alias-bg-layer-1, #fff); background: var(--dsw-alias-brand-primary, #5686fe); box-shadow: 0 1px 3px rgba(0,0,0,.25); cursor: grab; }
		.lb-range-track input[type="range"]::-moz-range-track { height: 4px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.22)); }
		.lb-range-track input[type="range"]::-moz-range-thumb { pointer-events: auto; width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--dsw-alias-bg-layer-1, #fff); background: var(--dsw-alias-brand-primary, #5686fe); box-shadow: 0 1px 3px rgba(0,0,0,.25); cursor: grab; }
		.lb-range-track .lb-range-min { z-index: 1; }
		.lb-range-track .lb-range-max { z-index: 2; }
		.lb-range-track.lb-range-single input[type="range"] { pointer-events: auto; z-index: 1; }
		.lb-range-scale { display: flex; justify-content: space-between; font-size: 10px; line-height: 1.2; color: var(--dsw-alias-label-tertiary, #888); }
		.lb-thinking { flex: none; max-width: 152px; padding: 3px 6px; font-size: 11px; }
	.lb-member-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 2px 8px; max-height: clamp(96px, calc(100vh - 620px), 200px); overflow-y: auto; padding: 5px 7px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); border-radius: var(--dsw-radius-md, 8px); scrollbar-width: thin; }
	.lb-overview-list { display: flex; flex-direction: column; gap: 2px; }
	.lb-row-click { cursor: pointer; }
	.lb-row-click:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }
	.lb-modal-backdrop { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 18px; background: rgba(0,0,0,.42); backdrop-filter: blur(2px); }
	.lb-modal { width: min(680px, 100%); max-height: min(88vh, 780px); overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; border-radius: var(--dsw-radius-lg, 14px); background: var(--dsw-alias-bg-layer-3, Canvas); border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); box-shadow: 0 14px 44px rgba(0,0,0,.3); box-sizing: border-box; }
	.lb-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
	.lb-modal-title { font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary, CanvasText); }
	.lb-picker-modal { width: min(640px, 100%); max-height: min(86vh, 760px); }
	.lb-picker-head { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.lb-modal-x { padding: 2px 9px; font-size: 16px; line-height: 1.2; border-radius: 8px; }
	.lb-picker-search { display: flex; align-items: center; gap: 8px; }
	.lb-picker-search .lb-input { flex: 1; }
	.lb-picker-list { max-height: min(56vh, 460px); gap: 2px; padding: 2px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
	.lb-picker-avatar { flex: none; width: 30px; height: 30px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.12)); color: var(--dsw-alias-label-secondary, #666); }
	.lb-picker-row .lb-item-main { flex: 1; min-width: 0; }
	.lb-picker-row .lb-btn { flex: none; }
	.lb-picker-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
	.lb-picker-empty { padding: 20px 0; text-align: center; }
	.lb-svc-result { display: flex; flex-direction: column; gap: 1px; margin-top: 3px; padding: 4px 6px; border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); }
	.lb-svc-result-title { font-size: 11px; font-weight: 500; line-height: 1.45; color: var(--dsw-alias-label-secondary, #666); }
	.lb-local-ch { display: flex; flex-direction: column; gap: 3px; padding: 7px 9px; border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); }
	.lb-link-text { word-break: break-all; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #666); }
	.lb-code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11px; word-break: break-all; padding: 6px 8px; border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); }
	.lb-picker-row { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: var(--dsw-radius-md, 8px); }
	.lb-picker-row:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }
	.lb-picker-check { flex: none; margin: 0; accent-color: var(--dsw-alias-brand-primary, #5686fe); }
	.lb-picker-row input[type="checkbox"] { margin: 0; }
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
			title: "连接一切",
			navPanel: "连接一切",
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
			disabledHint: "「连接一切」模型提供器已关闭：模型不会出现在 DSH 的模型选择器中。开启后会自动启动本机桥接。",
			bulkTitle: "AI 批量导入配置",
			bulkHint: "把一堆厂商的 key、端点粘进来（FreeLLMAPI 导出的 JSON、.env、CSV、聊天记录都行）。先按结构自动识别；识别不出来时，用当前可用的模型帮你解析。确认后一次性导入。",
			bulkPlaceholder: '例如：\n[{"platform":"deepseek","key":"sk-…"}]\n或\nDEEPSEEK_API_KEY=sk-…\nGROQ_API_KEY=gsk_…',
			bulkParse: "解析",
			connectedProviders: "已接入厂商",
			noProvidersYet: "还没有接入任何厂商。从下方预设列表里挑一个开始。",
			presetTitle: "预设厂商",
			presetHint: "点「接入厂商」选择厂商，填 Key 或完成网页授权；本机登录过的厂商会自动标出「已登录」，用「检测本机」可一次扫描。",
			addVendor: "接入厂商",
			pickVendorTitle: "接入厂商",
			pickVendorHint: "选择要接入的厂商，下一步填写 Key 或完成网页授权。",
			pickVendorEmpty: "没有匹配的厂商",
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
			modelsListTitle: "上游模型",
			modelsHint: "勾选 = 在 DSH 中可见；取消勾选 = 隐藏。auto / auto:<链> / fusion 也是可选模型。",
			finalModelsTitle: "最终提供的模型",
			finalHint: "DSH 模型选择器里实际会出现的模型（上游 + 其他厂商 + 模型组，已去掉隐藏项）。",
			langCode: "zh",
			modelsMetricsHint: "速度/智能来自公开模型目录（0–100 百分位）；评分 = 稳定 50% + 速度 25% + 智能 25%；活跃 = 近 7 天调用次数；倍率 = 积分消耗倍率（免费为 0，多来源取平均）。",
			metaSpeed: "速度",
			metaIntel: "智能",
			metaScore: "评分",
			metaActivity: "活跃",
			metaFree: "免费",
			metaCredits: "倍率",
			metaCatalogue: "公开模型目录",
			metaCatalogueShort: "目录",
			metaNoCatalogue: "未获取到公开模型目录（离线或尚未刷新），智能/速度暂缺，仍可按活跃度与免费筛选。",
			metaNoCatalogueShort: "公开目录未加载",
			metaReliability: "稳定",
			metaLatency: "均耗时",
			metaLastUsed: "最近使用",
			metaFormulaHint: "评分 = 稳定 50% + 速度 25% + 智能 25%（无调用记录时稳定按 50 计）",
			filterFreeAll: "全部",
			filterFreeOnly: "只看免费",
			filterFreePaid: "只看非免费",
			sortDefault: "默认顺序",
			sortSpeed: "速度（高→低）",
			sortIntel: "智能（高→低）",
			sortScore: "评分（高→低）",
			sortActivity: "活跃度（高→低）",
			sortCredits: "积分倍率（低→高）",
			sortName: "名称",
			filterTopAll: "全部",
			filterTopN: "Top",
			minSpeed: "速度≥",
			minIntel: "智能≥",
			minScore: "评分≥",
			minActivity: "活跃≥",
			maxCredits: "倍率≤",
			metricLabel: "指标",
			metricUnlimited: "不限",
			helpTipLabel: "说明",
			quickTitle: "快捷选择",
			quickSpeedTop: "速度 Top",
			quickIntelTop: "智能 Top",
			quickScoreTop: "评分 Top",
			quickActivityTop: "活跃 Top",
			quickAutoBest: "机选最优",
			quickSpeedBest: "速度最优",
			quickIntelBest: "智能最优",
			quickReset: "重置筛选",
			bulkFreeOnly: "一键勾选免费",
			bulkPaidOff: "一键取消付费",
			bulkHint: "「一键勾选免费」勾选所有确认免费的模型（取消隐藏）；「一键取消付费」取消勾选所有非免费模型（未确认免费的也算非免费）。模型组和免费池不受影响。",
			metricsEmpty: "没有符合筛选条件的模型。",
			thinkLabel: "思考强度",
			thinkHint: "思考强度就是 DSH 模型选择器里的 Effort 档位。选中某档后，DSH 未指定档位时按它发送 reasoning_effort；「不提供」则模型选择器不显示 Effort。基础档 = Off/Low/Medium/High，扩展档再加 Minimal/XHigh/Max。上游是否接受某个档位由上游决定，被拒时选 Off 或换档。",
			thinkNone: "不提供",
			thinkAuto: "跟随成员",
			thinkCustom: "自定义",
			thinkBase: "基础档",
			thinkFull: "扩展档",
			thinkOptional: "可选",
			thinkChip: "思考",
			thinkBulkOn: "全部开启思考（基础档）",
			thinkBulkOff: "全部关闭思考",
			thinkGroupHint: "跟随成员 = 只声明所有成员都支持的档位（默认 Off）；不提供 = 组内请求不发送思考参数；也可为这个组单独指定档位和默认档位。",
			thinkLvOff: "Off",
			thinkLvMinimal: "Minimal",
			thinkLvLow: "Low",
			thinkLvMedium: "Medium",
			thinkLvHigh: "High",
			thinkLvXhigh: "XHigh",
			thinkLvMax: "Max",
			ckServicesTitle: "已登录的签到服务",
			ckServicesHint: "仅显示支持签到且已登录 / 已配置的账号；浏览器、客户端与终端检测到的登录会自动加入，点「检测本机登录」刷新。",
			ckDetect: "检测本机登录",
			ckDetecting: "正在检测本机登录…",
			ckEmptyLoggedIn: "还没有已登录的签到账号。点「检测本机登录」获取浏览器 / 客户端 / 终端登录状态，或点「增加签到」选择支持签到的厂商。",
			ckAddButton: "增加签到",
			ckAddTitle: "增加签到",
			ckAddHint: "只列出支持签到的厂商；选择后按提示检测本机登录或填写凭据。",
			ckSearchVendors: "搜索签到厂商",
			ckPickerEmpty: "没有匹配的签到厂商",
			ckVendorLoginTitle: "本机登录状态",
			ckOtherResults: "其他签到结果",
			ckSvcLocal: "本机已登录",
			ckSvcAccounts: "已配置账号",
			ckSvcNotReady: "未检测到登录 / 未配置账号",
			ckSvcCustom: "自定义",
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
			// ---- AI-generated model group ----
			aiGroupButton: "AI 生成模型组",
			aiGroupTitle: "AI 生成模型组",
			aiGroupHint: "用已经配置且可用的模型，按用途挑成员并自动勾选；生成后填入下面的编辑表单，可再改，确认后保存。",
			aiGroupPurpose: "用途 / 描述",
			aiGroupPurposePlaceholder: "例如：写代码用，优先上下文长、稳定的模型；或：日常聊天用，快一点、免费优先",
			aiGroupName: "组名（可选）",
			aiGroupNamePlaceholder: "留空由 AI 起名",
			aiGroupStrategy: "策略",
			aiGroupLimit: "最多成员数",
			aiGroupGenerate: "生成并勾选模型",
			aiGroupGenerating: "AI 正在挑选…",
			aiGroupAvailable: "可用模型",
			aiGroupNoModels: "当前没有可用模型，先接入厂商或刷新模型。",
			synthPrompt: "整合/评审提示词（可选）",
			synthPromptPlaceholder: "留空使用内置提示词。",
			settingsTitle: "连接设置",
			enabledLabel: "在 DSH 中启用「连接一切」模型提供器（对外提供模型服务）",
			enabledHint: "开启后，本插件汇总的模型会出现在 DSH 的模型选择器里（提供器 id 仍为 freellmapi，旧会话不受影响）。本机回环桥接随插件加载自动启动；如果尚未运行，开启此开关会自动启动桥接和本地引擎。",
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
			required: "必填",
			// ---- overview (simple summary) ----
			ovSummaryTitle: "概览",
			ovSummaryConnected: "已接入厂商",
			ovSummaryConnectedHint: "已经接入本插件的模型厂商（逗号分隔预览）",
			ovSummaryCheckedIn: "已签到厂商",
			ovSummaryCheckedInHint: "今日已签到 / 已领取的厂商（部分预览）",
			ovSummaryModels: "接入总模型",
			ovSummaryModelsHint: "DSH 中可见的全部模型（含引擎、直连、模型组、免费池）",
			ovSummaryFreeModels: "免费模型",
			ovSummaryFreeHint: "免费池模型 + 免费 / 限额免费厂商的模型 + 名字带 free 的模型",
			ovSummaryTokens: "可用 Token（估算）",
			ovSummaryTokensHint: "按当前可见模型的上下文窗口合计估算（同一时刻只能用其中一个）",
			ovSummaryNamesMore: "（共 {n} 个）",
			// ---- overview (vendor perspective) ----
			ovHeadTitle: "已登录 / 已接入的厂商",
			ovHeadHint: "点「详情」重新授权或查看接入配置；本机登录的客户端、CLI 与终端工具也列在这里。",
			ovNoVendors: "还没有接入或登录任何厂商。去「厂商」页接入，或先检测本机登录。",
			ovDetail: "详情",
			ovConnected: "已接入",
			ovLoggedIn: "已登录",
			ovCheckedIn: "今日已签到",
			ovCheckinPending: "今日未签到",
			ovCheckinFailed: "签到失败",
			ovRuntimeTitle: "运行状态",
			ovRuntimeEngine: "本地引擎",
			ovRuntimeModels: "模型数",
			ovRuntimeBridge: "对话桥接",
			ovRuntimeRunning: "运行中",
			ovRuntimeStopped: "未运行",
			ovRuntimeReady: "就绪",
			ovRuntimeNotReady: "未就绪",
			ovGoProviders: "去厂商页接入",
			ovRefreshLocal: "检测本机登录",
			ovCheckinRun: "一键签到",
			ovSignedCount: "个已登录",
			// ---- local detection & batch ----
			batchDetect: "批量检测所选",
			batchAll: "全选",
			batchClear: "清除选择",
			batchSelectHint: "勾选一批厂商后一键检测：浏览器网页登录、CLI 登录、客户端登录、终端工具等。",
			batchNone: "先勾选要检测的厂商",
			localToolsTitle: "本机登录的接入方",
			localToolsHint: "桌面客户端、CLI / 终端工具与内置引擎的登录态都会显示在这里。",
			detectLocalNow: "检测本机登录",
			detectingLocal: "正在检测本机登录…",
			channelClient: "客户端",
			channelCli: "CLI / 终端",
			channelEngine: "引擎 OAuth",
			channelWeb: "网页",
			channelEnv: "环境变量",
			channelTerminal: "终端工具",
			channelKey: "API key",
			channelLoggedIn: "已登录",
			channelAvailable: "可用",
			channelAbsent: "未检测到",
			// ---- one-button local detection & one-click web auth ----
			detectMachine: "检测本机",
			detectingMachine: "正在检测本机…",
			detectFound: "发现可导入",
			detectFoundHint: "只显示尚未接入的检测结果；已经接入过的已隐藏。",
			detectNothing: "本机没有发现新的可接入凭据",
			importOne: "导入",
			webAuthAll: "一键网页授权",
			webAuthAllBusy: "正在拉起登录…",
			webAuthAllHint: "对支持网页授权的厂商逐一拉起登录页；已登录或已接入的不会再拉。",
			webAuthRiskConfirm: "仍要开始授权",
			webAuthNone: "支持网页授权的厂商都已登录或已接入，没有需要拉起的。",
			webAuthTitle: "一键网页授权",
			webAuthWaiting: "等待授权",
			webAuthDone: "已授权",
			webAuthFailed: "失败",
			webAuthCancelled: "已取消",
			webAuthOpen: "打开授权页",
			webAuthCode: "设备码",
			webAuthCallbackHint: "登录后把浏览器地址栏里的完整回调链接粘贴到这里",
			webAuthCallbackPlaceholder: "https://…",
			webAuthSubmitCallback: "提交回调",
			webAuthCancelAll: "全部取消",
			webAuthClose: "关闭",
			// ---- connect modal ----
			connectTitle: "接入",
			connectClose: "关闭",
			connectLocalTitle: "本机登录状态",
			connectLocalNone: "本机未检测到该厂商登录",
			connectRefreshLocal: "重新检测",
			connectKeyTitle: "填写 API key",
			connectKeyHint: "在厂商控制台创建 key 后粘贴到这里。",
			connectOpenKeyPage: "打开获取 key 页面",
			connectStartAuth: "开始授权",
			connectBrowserComputer: "在浏览器里打开下面的链接并授权（浏览器要在这台电脑上）。",
			connectBrowserAny: "在浏览器里打开下面的链接并授权（这台服务器不需要浏览器，用你自己的电脑或手机都行）。",
			connectSubscriptionRisk: "订阅 OAuth 模型由内置引擎按官方客户端的请求方式发出，但 IP、TLS 指纹、请求频率与使用行为仍可能与官方客户端不同；通过第三方工具使用订阅凭据可能违反服务条款，导致限流、账号受限或封号风险，本插件无法保证账号安全。",
			connectOpenAuthPage: "打开授权页",
			connectCopyLink: "复制链接",
			connectCopied: "已复制",
			connectCopyFailed: "复制失败，请手动选中链接复制",
			connectWaiting: "等待授权中…",
			connectAuthDone: "授权完成",
			connectAuthError: "授权失败",
			connectDeviceCode: "设备码",
			connectCallbackHint: "如果授权后停在打不开的回调地址：把浏览器地址栏里的完整链接粘贴到这里。",
			connectCallbackPlaceholder: "粘贴回调链接",
			connectSubmitCallback: "提交回调",
			connectCancel: "取消授权",
			connectLocalOnly: "这个来源没有可用的网页授权或 API key，请先登录对应的桌面客户端 / CLI，再点「重新检测」。",
			connectWorkbuddyHint: "WorkBuddy 需要在本机 WorkBuddy 客户端登录；登录后点「重新检测」。",
			connectLocalEmpty: "该来源暂无本机检测项。",
			connectSave: "保存并接入",
			connectSaving: "保存中…",
			connectNote: "提示",
			connectSourceNote: "说明",
			connectLocalLoginTitle: "本机已登录，可直接使用",
			// ---- settings moved out ----
			signinMovedHint: "网页授权已移到「厂商」页：点某个厂商的「接入」，在接入弹窗里完成授权。",
			checkinMovedHint: "签到、账号与自定义签到服务已移到「签到」标签页。",
			// ---- check-in tab ----
			tabCheckin: "签到",
			ckTitle: "每日签到",
			ckHint: "参照 dsh-checkin-all：内置服务 + 多账号 + 自定义服务。本机已登录的会自动签，没有客户端时也可以手动配凭据。",
			ckAuto: "自动签到",
			ckRun: "全部签到",
			ckRefresh: "刷新结果",
			ckEmpty: "还没有签到结果。点「全部签到」开始。",
			ckStreak: "连续",
			ckDays: "天",
			ckTotal: "累计",
			ckAccountsTitle: "账号与凭据",
			ckAccountsHint: "多账号：同一个服务可配多个账号，逐个签到、分别汇报；本机登录与手动账号会一起参与。",
			ckManualTitle: "手动凭据",
			ckManualNone: "这些服务目前没有手动凭据（本机 App 登录仍会自动参与）。",
			ckQoderTitle: "Qoder 账号",
			ckQoderHint: "Windows / Linux 需要个人访问令牌（PAT）：在 Qoder 集成页面创建后粘贴。",
			ckQoderPat: "个人访问令牌（PAT）",
			ckQoderRegion: "区域",
			ckRegionCn: "国内版",
			ckRegionIntl: "国际版",
			ckDoubaoTitle: "豆包账号",
			ckDoubaoHint: "粘贴豆包网页版登录后的 Cookie（含 sessionid）；也可以直接从本机豆包电脑版 / 浏览器读取。",
			ckDoubaoCookie: "豆包 Cookie",
			ckDoubaoName: "备注名",
			ckScanBrowser: "从本机浏览器读取",
			ckScanning: "读取中…",
			ckOfficeTitle: "OfficeAce（华为云）",
			ckOfficeHint: "用华为云账号在浏览器里登录一次即可；每登录一次加一个账号。",
			ckOfficeLogin: "浏览器登录",
			ckOfficeOpened: "在浏览器里打开下面的链接，用华为云账号登录：",
			ckOfficeWaiting: "等待浏览器登录完成…",
			ckOfficeDone: "已添加 OfficeAce 账号",
			ckOfficeCancel: "取消登录",
			ckCustomTitle: "自定义签到服务",
			ckCustomHint: "没有内置的签到站点可以 DIY：把提示词交给 AI 查接口，或直接贴一份 JSON 定义。",
			ckCustomPromptLabel: "给 AI 的提示词",
			ckCopyPrompt: "复制提示词",
			ckPromptCopied: "已复制提示词",
			ckCustomPaste: "粘贴签到服务定义（JSON）",
			ckCustomImport: "导入自定义服务",
			ckCustomList: "已导入的自定义服务",
			ckCustomNone: "还没有自定义签到服务",
			ckCustomDelete: "删除",
			ckAdd: "添加",
			ckAccountName: "备注名",
			ckNameOptional: "备注名（可选）",
			ckNamePlaceholder: "如：主号 / 小号",
			ckAdded: "已添加",
			ckRemoved: "已删除",
			ckStateSigned: "已签到",
			ckStateAlready: "今日已签",
			ckStateWaiting: "等开放",
			ckStateFailed: "失败",
			ckStateNone: "无此活动",
			ckStatePending: "未签到",
			ckAdvice: "建议",
			ckCredits: "积分",
			ckAccountsCount: "账号",
			ckNoAccounts: "还没有账号",
			ckRemove: "删除",
			ckAccountList: "已配置账号"
		};

		const en = {
			title: "Connect All",
			navPanel: "Connect All",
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
			disabledHint: "The Connect All model provider is off: its models will not appear in DSH's model picker. Turning it on starts the local bridge automatically.",
			bulkTitle: "AI bulk import",
			bulkHint: "Paste keys and endpoints for many vendors at once (a FreeLLMAPI JSON export, .env, CSV or a chat log all work). Structure is detected first; when it is not, a model you already have parses it. Confirm to import everything in one go.",
			bulkPlaceholder: 'e.g.\n[{"platform":"deepseek","key":"sk-…"}]\nor\nDEEPSEEK_API_KEY=sk-…\nGROQ_API_KEY=gsk_…',
			bulkParse: "Parse",
			connectedProviders: "Connected providers",
			noProvidersYet: "No providers connected yet. Pick one from the preset list below to start.",
			presetTitle: "Preset providers",
			presetHint: "Press “Add provider” to pick a vendor, then paste a key or finish web authorisation; vendors already signed in on this computer are marked automatically, and “Detect this computer” scans them all.",
			addVendor: "Add provider",
			pickVendorTitle: "Add a provider",
			pickVendorHint: "Pick a provider to connect, then paste a key or finish web authorisation.",
			pickVendorEmpty: "No matching providers",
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
			modelsListTitle: "Upstream models",
			modelsHint: "Checked = visible in DSH; unchecked = hidden. auto / auto:<chain> / fusion are models too.",
			finalModelsTitle: "Finally exposed models",
			finalHint: "What DSH's model picker actually offers (upstream + extra providers + groups, minus hidden).",
			langCode: "en",
			modelsMetricsHint: "Speed/intelligence come from the public model catalogue (0–100 percentile); score = stability 50% + speed 25% + intelligence 25%; activity = calls in the last 7 days; multiplier = credit cost multiplier (0 when free, averaged across sources).",
			metaSpeed: "Speed",
			metaIntel: "Intelligence",
			metaScore: "Score",
			metaActivity: "Active",
			metaFree: "Free",
			metaCredits: "Multiplier",
			metaCatalogue: "Public model catalogue",
			metaCatalogueShort: "catalogue",
			metaNoCatalogue: "The public model catalogue is not available (offline or not refreshed yet): speed/intelligence are missing, but activity and free filters still work.",
			metaNoCatalogueShort: "Catalogue not loaded",
			metaReliability: "Stability",
			metaLatency: "Avg latency",
			metaLastUsed: "Last used",
			metaFormulaHint: "Score = stability 50% + speed 25% + intelligence 25% (stability counts as 50 until calls are recorded)",
			filterFreeAll: "All",
			filterFreeOnly: "Free only",
			filterFreePaid: "Non-free only",
			sortDefault: "Default order",
			sortSpeed: "Speed (high → low)",
			sortIntel: "Intelligence (high → low)",
			sortScore: "Score (high → low)",
			sortActivity: "Activity (high → low)",
			sortCredits: "Credit multiplier (low → high)",
			sortName: "Name",
			filterTopAll: "All",
			filterTopN: "Top",
			minSpeed: "Speed ≥",
			minIntel: "Intelligence ≥",
			minScore: "Score ≥",
			minActivity: "Active ≥",
			maxCredits: "Multiplier ≤",
			metricLabel: "Metric",
			metricUnlimited: "No filter",
			helpTipLabel: "Help",
			quickTitle: "Quick pick",
			quickSpeedTop: "Speed Top",
			quickIntelTop: "Intelligence Top",
			quickScoreTop: "Score Top",
			quickActivityTop: "Active Top",
			quickAutoBest: "Auto best",
			quickSpeedBest: "Fastest",
			quickIntelBest: "Smartest",
			quickReset: "Reset filters",
			bulkFreeOnly: "Tick all free",
			bulkPaidOff: "Untick all paid",
			bulkHint: "\"Tick all free\" checks every model proven free (unhides it); \"Untick all paid\" unchecks every non-free model (models not proven free count as non-free). Model groups and the free pool are untouched.",
			metricsEmpty: "No model matches the current filters.",
			thinkLabel: "Thinking",
			thinkHint: "Thinking is the Effort row in DSH's model picker. A chosen level is sent as reasoning_effort when DSH names none; \"Not offered\" hides the Effort row. Base levels = Off/Low/Medium/High; extended adds Minimal/XHigh/Max. Whether an upstream accepts a level is up to the upstream — pick Off or another level if it is rejected.",
			thinkNone: "Not offered",
			thinkAuto: "Follow members",
			thinkCustom: "Custom",
			thinkBase: "base",
			thinkFull: "extended",
			thinkOptional: "optional",
			thinkChip: "Thinking",
			thinkBulkOn: "Enable thinking for all (base)",
			thinkBulkOff: "Disable thinking for all",
			thinkGroupHint: "Follow members = advertise only levels every member supports (default Off); Not offered = send no thinking parameter for this group; or pick levels and a default for this group alone.",
			thinkLvOff: "Off",
			thinkLvMinimal: "Minimal",
			thinkLvLow: "Low",
			thinkLvMedium: "Medium",
			thinkLvHigh: "High",
			thinkLvXhigh: "XHigh",
			thinkLvMax: "Max",
			ckServicesTitle: "Signed-in check-in services",
			ckServicesHint: "Only check-in-capable accounts that are signed in or configured are shown; browser, client and terminal sign-ins detected on this computer join automatically. Click “Detect local sign-in” to refresh.",
			ckDetect: "Detect local sign-in",
			ckDetecting: "Detecting local sign-in…",
			ckEmptyLoggedIn: "No signed-in check-in accounts yet. Click “Detect local sign-in” to read browser / client / terminal sign-ins, or click “Add check-in” to pick a check-in-capable vendor.",
			ckAddButton: "Add check-in",
			ckAddTitle: "Add check-in",
			ckAddHint: "Only check-in-capable vendors are listed; after picking one, detect the local sign-in or enter credentials as prompted.",
			ckSearchVendors: "Search check-in vendors",
			ckPickerEmpty: "No matching check-in vendors",
			ckVendorLoginTitle: "Local sign-in state",
			ckOtherResults: "Other check-in results",
			ckSvcLocal: "signed in locally",
			ckSvcAccounts: "accounts configured",
			ckSvcNotReady: "no local sign-in / no account",
			ckSvcCustom: "custom",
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
			judgeHint: "Used by synthesize and best_of; auto lets the plugin choose.",
			// ---- AI-generated model group ----
			aiGroupButton: "AI-generate group",
			aiGroupTitle: "AI-generate a model group",
			aiGroupHint: "Uses the models already configured and available, picks members for the purpose and ticks them; the result lands in the edit form below for you to adjust and save.",
			aiGroupPurpose: "Purpose / description",
			aiGroupPurposePlaceholder: "e.g. coding: long context and stability; or chat: fast and free first",
			aiGroupName: "Group name (optional)",
			aiGroupNamePlaceholder: "Leave empty and let the AI name it",
			aiGroupStrategy: "Strategy",
			aiGroupLimit: "Max members",
			aiGroupGenerate: "Generate and tick models",
			aiGroupGenerating: "AI is choosing…",
			aiGroupAvailable: "Available models",
			aiGroupNoModels: "No available models yet. Connect a vendor or refresh models first.",
			synthPrompt: "Merge / judge prompt (optional)",
			synthPromptPlaceholder: "Leave empty to use the built-in prompt.",
			settingsTitle: "Connection settings",
			enabledLabel: "Enable the Connect All model provider in DSH (serve models to DSH)",
			enabledHint: "When on, the models this plugin aggregates appear in DSH's model picker (the provider id stays freellmapi, so existing sessions keep working). The local loopback bridge starts with the plugin; if it is not running yet, switching this on starts the bridge and the local engine.",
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
			required: "required",
			// ---- overview (simple summary) ----
			ovSummaryTitle: "Overview",
			ovSummaryConnected: "Connected vendors",
			ovSummaryConnectedHint: "Model vendors connected to this plugin (comma-separated preview)",
			ovSummaryCheckedIn: "Checked-in vendors",
			ovSummaryCheckedInHint: "Vendors claimed today (partial preview)",
			ovSummaryModels: "Total models",
			ovSummaryModelsHint: "All models visible in DSH (engine, direct, groups, free pool)",
			ovSummaryFreeModels: "Free models",
			ovSummaryFreeHint: "Free-pool models + models from free / limited-free vendors + names containing free",
			ovSummaryTokens: "Available tokens (estimate)",
			ovSummaryTokensHint: "Sum of the context windows of the currently visible models (only one is used at a time)",
			ovSummaryNamesMore: "({n} total)",
			// ---- overview (vendor perspective) ----
			ovHeadTitle: "Signed-in / connected vendors",
			ovHeadHint: "Click Details to re-authorise or inspect the connection. Locally signed-in clients, CLIs and terminal tools are listed too.",
			ovNoVendors: "Nothing connected or signed in yet. Add one on the Providers tab, or detect local sign-ins first.",
			ovDetail: "Details",
			ovConnected: "connected",
			ovLoggedIn: "signed in",
			ovCheckedIn: "checked in today",
			ovCheckinPending: "not checked in today",
			ovCheckinFailed: "check-in failed",
			ovRuntimeTitle: "Runtime",
			ovRuntimeEngine: "Local engine",
			ovRuntimeModels: "Models",
			ovRuntimeBridge: "Chat bridge",
			ovRuntimeRunning: "running",
			ovRuntimeStopped: "stopped",
			ovRuntimeReady: "ready",
			ovRuntimeNotReady: "not ready",
			ovGoProviders: "Go to Providers",
			ovRefreshLocal: "Detect local sign-ins",
			ovCheckinRun: "Check in now",
			ovSignedCount: "signed in",
			// ---- local detection & batch ----
			batchDetect: "Detect selected",
			batchAll: "Select all",
			batchClear: "Clear selection",
			batchSelectHint: "Tick a batch of vendors, then detect browser sign-in, CLI sign-in, desktop client sign-in, terminal tools, etc. in one click.",
			batchNone: "Select vendors to detect first",
			localToolsTitle: "Locally signed-in sources",
			localToolsHint: "Desktop clients, CLI / terminal tools and the built-in engine's sign-ins all show up here.",
			detectLocalNow: "Detect local sign-ins",
			detectingLocal: "Detecting local sign-ins…",
			channelClient: "Client",
			channelCli: "CLI / terminal",
			channelEngine: "Engine OAuth",
			channelWeb: "Web",
			channelEnv: "Env",
			channelTerminal: "Terminal tool",
			channelKey: "API key",
			channelLoggedIn: "signed in",
			channelAvailable: "available",
			channelAbsent: "not detected",
			// ---- one-button local detection & one-click web auth ----
			detectMachine: "Detect this computer",
			detectingMachine: "Detecting this computer…",
			detectFound: "Found importable",
			detectFoundHint: "Only results not connected yet are shown; already-connected ones are hidden.",
			detectNothing: "No new importable credentials found on this computer",
			importOne: "Import",
			webAuthAll: "One-click web sign-in",
			webAuthAllBusy: "Launching sign-ins…",
			webAuthAllHint: "Opens the sign-in page for every vendor that supports web authorisation; ones already signed in or connected are skipped.",
			webAuthRiskConfirm: "Continue anyway",
			webAuthNone: "All web-authorisation vendors are already signed in or connected; nothing to launch.",
			webAuthTitle: "One-click web sign-in",
			webAuthWaiting: "Waiting for authorisation",
			webAuthDone: "Authorised",
			webAuthFailed: "Failed",
			webAuthCancelled: "Cancelled",
			webAuthOpen: "Open sign-in page",
			webAuthCode: "Device code",
			webAuthCallbackHint: "After signing in, paste the full callback URL from the browser address bar here",
			webAuthCallbackPlaceholder: "https://…",
			webAuthSubmitCallback: "Submit callback",
			webAuthCancelAll: "Cancel all",
			webAuthClose: "Close",
			// ---- connect modal ----
			connectTitle: "Connect",
			connectClose: "Close",
			connectLocalTitle: "Local sign-in state",
			connectLocalNone: "No local sign-in detected for this vendor",
			connectRefreshLocal: "Detect again",
			connectKeyTitle: "Enter an API key",
			connectKeyHint: "Create a key in the vendor console, then paste it here.",
			connectOpenKeyPage: "Open key page",
			connectStartAuth: "Start authorisation",
			connectBrowserComputer: "Open the link below in a browser and authorise (the browser must be on this computer).",
			connectBrowserAny: "Open the link below in a browser and authorise (the server needs no browser; use your own computer or phone).",
			connectSubscriptionRisk: "Subscription OAuth models are relayed by the bundled engine using official-client-style requests, but IP/TLS fingerprints, request cadence and usage behaviour can still differ from an official client. Using subscription credentials through a third-party tool may violate the terms and lead to rate limits, account restrictions or a ban; this plugin cannot guarantee account safety.",
			connectOpenAuthPage: "Open auth page",
			connectCopyLink: "Copy link",
			connectCopied: "Copied",
			connectCopyFailed: "Copy failed — select and copy the link by hand",
			connectWaiting: "Waiting for authorisation…",
			connectAuthDone: "Authorised",
			connectAuthError: "Authorisation failed",
			connectDeviceCode: "Device code",
			connectCallbackHint: "If authorisation ends on a callback page that does not load: paste the full URL from the browser address bar here.",
			connectCallbackPlaceholder: "Paste the callback URL",
			connectSubmitCallback: "Submit callback",
			connectCancel: "Cancel authorisation",
			connectLocalOnly: "This source has no browser sign-in or API key: sign in with its desktop client / CLI, then click Detect again.",
			connectWorkbuddyHint: "WorkBuddy must be signed in in the WorkBuddy desktop client on this computer; then click Detect again.",
			connectLocalEmpty: "No local probe for this source yet.",
			connectSave: "Save and connect",
			connectSaving: "Saving…",
			connectNote: "Note",
			connectSourceNote: "About",
			connectLocalLoginTitle: "Already signed in locally",
			// ---- settings moved out ----
			signinMovedHint: "Browser sign-in moved to the Providers tab: click Connect on a vendor and authorise in the dialog.",
			checkinMovedHint: "Check-in, accounts and DIY services moved to the Check-in tab.",
			// ---- check-in tab ----
			tabCheckin: "Check-in",
			ckTitle: "Daily check-in",
			ckHint: "Modelled on dsh-checkin-all: built-in services + multiple accounts + DIY services. Local sign-ins check in automatically; you can also add credentials by hand.",
			ckAuto: "Auto check-in",
			ckRun: "Check in everywhere",
			ckRefresh: "Refresh results",
			ckEmpty: "No check-in results yet. Click “Check in everywhere” to start.",
			ckStreak: "streak",
			ckDays: "days",
			ckTotal: "total",
			ckAccountsTitle: "Accounts & credentials",
			ckAccountsHint: "Multiple accounts per service: each is checked in and reported separately; local sign-ins and manual accounts both participate.",
			ckManualTitle: "Manual credentials",
			ckManualNone: "No manual credentials for these services yet (local app sign-ins still participate).",
			ckQoderTitle: "Qoder accounts",
			ckQoderHint: "Windows / Linux need a personal access token (PAT), created on Qoder's integrations page.",
			ckQoderPat: "Personal access token (PAT)",
			ckQoderRegion: "Region",
			ckRegionCn: "China",
			ckRegionIntl: "International",
			ckDoubaoTitle: "Doubao accounts",
			ckDoubaoHint: "Paste the Cookie from a signed-in doubao.com browser (must contain sessionid), or read it from the local Doubao app / browser.",
			ckDoubaoCookie: "Doubao Cookie",
			ckDoubaoName: "Label",
			ckScanBrowser: "Read from this computer",
			ckScanning: "Reading…",
			ckOfficeTitle: "OfficeAce (Huawei Cloud)",
			ckOfficeHint: "Sign in once with your Huawei Cloud account in the browser; each login adds an account.",
			ckOfficeLogin: "Browser sign-in",
			ckOfficeOpened: "Open the link below in a browser and sign in with your Huawei Cloud account:",
			ckOfficeWaiting: "Waiting for the browser sign-in…",
			ckOfficeDone: "OfficeAce account added",
			ckOfficeCancel: "Cancel sign-in",
			ckCustomTitle: "DIY check-in services",
			ckCustomHint: "For sites without a built-in provider: hand the prompt to the AI to find the endpoints, or paste a JSON definition.",
			ckCustomPromptLabel: "Prompt for the AI",
			ckCopyPrompt: "Copy prompt",
			ckPromptCopied: "Prompt copied",
			ckCustomPaste: "Paste a service definition (JSON)",
			ckCustomImport: "Import DIY service",
			ckCustomList: "Imported DIY services",
			ckCustomNone: "No DIY check-in services yet",
			ckCustomDelete: "Delete",
			ckAdd: "Add",
			ckAccountName: "Label",
			ckNameOptional: "Label (optional)",
			ckNamePlaceholder: "e.g. main / alt",
			ckAdded: "Added",
			ckRemoved: "Removed",
			ckStateSigned: "Claimed",
			ckStateAlready: "Already claimed",
			ckStateWaiting: "Not open yet",
			ckStateFailed: "Failed",
			ckStateNone: "No such activity",
			ckStatePending: "Not checked in",
			ckAdvice: "Advice",
			ckCredits: "credits",
			ckAccountsCount: "accounts",
			ckNoAccounts: "No accounts yet",
			ckRemove: "Remove",
			ckAccountList: "Configured accounts"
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

		// -------------------------------------------------------------- thinking effort

		const THINK_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
		const THINK_BASE_LEVELS = ["off", "low", "medium", "high"];
		const THINK_FULL_LEVELS = [...THINK_LEVELS];
		const THINK_LEVEL_KEYS = {
			off: "thinkLvOff", minimal: "thinkLvMinimal", low: "thinkLvLow", medium: "thinkLvMedium",
			high: "thinkLvHigh", xhigh: "thinkLvXhigh", max: "thinkLvMax"
		};
		const thinkLevelLabel = (t, level) => t(THINK_LEVEL_KEYS[level] ?? "thinkLvOff");
		const sameThinkingLevels = (levels, expected) => levels.length === expected.length && expected.every((level) => levels.includes(level));
		/** Select value for one config: "", "none", a preset key, or "custom". */
		const thinkValue = (config) => {
			if (config === null || typeof config !== "object" || !Array.isArray(config.levels)) return "";
			const levels = config.levels.filter((level) => THINK_LEVELS.includes(level));
			if (!levels.some((level) => level !== "off")) return "none";
			const base = sameThinkingLevels(levels, THINK_BASE_LEVELS);
			const full = sameThinkingLevels(levels, THINK_FULL_LEVELS);
			if (!base && !full) return "custom";
			const def = typeof config.default === "string" ? config.default : "off";
			if (base) {
				if (def === "off") return "base";
				if (def === "low" || def === "medium" || def === "high") return def;
				return "custom";
			}
			if (def === "off") return "full";
			if (def === "minimal" || def === "xhigh" || def === "max") return def;
			return "custom";
		};
		/** Config for one select value; null = not offered. */
		const thinkConfigFor = (value) => {
			if (value === "base") return { levels: [...THINK_BASE_LEVELS] };
			if (value === "full") return { levels: [...THINK_FULL_LEVELS] };
			if (value === "low" || value === "medium" || value === "high") return { levels: [...THINK_BASE_LEVELS], default: value };
			if (value === "minimal" || value === "xhigh" || value === "max") return { levels: [...THINK_FULL_LEVELS], default: value };
			if (value === "none") return { levels: [] };
			return null;
		};
		const thinkOptionNodes = (t, current, group) => {
			const options = [];
			if (group) {
				options.push(h("option", { key: "auto", value: "auto" }, t("thinkAuto")));
				options.push(h("option", { key: "none", value: "none" }, t("thinkNone")));
			} else {
				options.push(h("option", { key: "none", value: "" }, t("thinkNone")));
			}
			const pick = (value, level, kind) => h("option", { key: value, value }, `${thinkLevelLabel(t, level)} · ${t(kind)}`);
			options.push(pick("base", "off", "thinkBase"), pick("low", "low", "thinkBase"), pick("medium", "medium", "thinkBase"), pick("high", "high", "thinkBase"));
			options.push(pick("full", "off", "thinkFull"), pick("minimal", "minimal", "thinkFull"), pick("xhigh", "xhigh", "thinkFull"), pick("max", "max", "thinkFull"));
			if (current === "custom") options.push(h("option", { key: "custom", value: "custom" }, t("thinkCustom")));
			return options;
		};
		const thinkChipText = (t, config) => {
			if (config === null || typeof config !== "object" || !Array.isArray(config.levels) || !config.levels.some((level) => level !== "off")) return "";
			const def = typeof config.default === "string" && config.default !== "off" ? config.default : "";
			return def.length > 0 ? `${t("thinkChip")} ${thinkLevelLabel(t, def)}` : `${t("thinkChip")} ${t("thinkOptional")}`;
		};

		function badge(text, ok) {
			return h("span", { className: `lb-badge${ok ? " lb-badge-ok" : ""}` }, text);
		}

		/** Small circled "?" that reveals an explanatory popover on click. */
		function HelpTip({ t, text, label }) {
			const [open, setOpen] = React.useState(false);
			const [pos, setPos] = React.useState(null);
			React.useEffect(() => {
				if (!open || typeof window === "undefined") return undefined;
				const close = () => setOpen(false);
				window.addEventListener("scroll", close, true);
				window.addEventListener("resize", close);
				return () => {
					window.removeEventListener("scroll", close, true);
					window.removeEventListener("resize", close);
				};
			}, [open]);
			if (typeof text !== "string" || text.length === 0) return null;
			const name = label ?? t("helpTipLabel");
			return h("span", { className: "lb-help" },
				h("button", {
					type: "button", className: "lb-help-btn", "aria-label": name, title: name,
					"aria-expanded": open ? "true" : "false",
					onClick: (ev) => {
						if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
						const next = !open;
						if (next) {
							const rect = ev?.currentTarget?.getBoundingClientRect?.();
							const viewport = typeof window !== "undefined" ? window.innerWidth : 0;
							const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 0;
							if (rect && viewport > 0) {
								const width = Math.min(360, Math.max(240, viewport * 0.72));
								const left = Math.max(8, Math.min(rect.left, Math.max(8, viewport - width - 8)));
								const top = viewportHeight > 0 ? Math.min(rect.bottom + 6, Math.max(8, viewportHeight - 320)) : rect.bottom + 6;
								setPos({ top: Math.round(top), left: Math.round(left) });
							} else {
								setPos(null);
							}
						}
						setOpen(next);
					}
				}, "?"),
				open ? h("div", {
					className: `lb-help-pop${pos ? " lb-help-pop-fixed" : ""}`,
					role: "tooltip",
					style: pos ? { top: `${pos.top}px`, left: `${pos.left}px` } : undefined
				}, text) : null
			);
		}

		function ActionBanner({ t, state }) {
			const a = state.actionState;
			if (!a) return null;
			if (a.phase === "pending") return h("div", { className: "lb-banner", role: "status", "aria-live": "polite" }, `${t("working")}…`);
			return h("div", { className: `lb-banner${a.phase === "failed" ? " lb-banner-error" : ""}`, role: a.phase === "failed" ? "alert" : "status", "aria-live": "polite" }, a.message ?? (a.phase === "ok" ? t("done") : t("failed")));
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

		/** Human label for a detection channel id. */
		function channelLabel(t, channel) {
			const key = `channel${String(channel ?? "").charAt(0).toUpperCase()}${String(channel ?? "").slice(1)}`;
			const label = t(key);
			return label === key ? String(channel ?? "") : label;
		}

		function channelStateText(t, state) {
			if (state === "logged-in") return t("channelLoggedIn");
			if (state === "available") return t("channelAvailable");
			return t("channelAbsent");
		}

		function localEntryFor(local, id) {
			return (local ?? []).find((entry) => entry.id === id);
		}

		// ------------------------------------------------------------ OverviewTab

		/** Comma-separated names preview, truncated with a total when long. */
		function namePreview(names, t) {
			const list = (names ?? []).filter((name) => typeof name === "string" && name.length > 0);
			if (list.length === 0) return "";
			const shown = list.slice(0, 10).join("，");
			return list.length > 10 ? `${shown}${t("ovSummaryNamesMore").replace("{n}", String(list.length))}` : shown;
		}

		/** Compact token count: 128K / 1.2M / 3.4B. */
		function formatTokenCount(value) {
			if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "0";
			if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
			if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
			if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
			return String(value);
		}

		function OverviewTab({ t, state, openVendor }) {
			const s = state.status;
			const [testing, setTesting] = React.useState(false);
			const [testModel, setTestModel] = React.useState("");
			const [testResult, setTestResult] = React.useState(null);
			if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
			const extras = s.settings?.extraProviders ?? [];
			const local = s.local ?? [];
			const visible = s.catalogVisible ?? [];
			const presets = s.presets ?? [];
			const chosen = testModel || (visible[0]?.wire ?? "");
			const presetById = new Map(presets.map((p) => [p.id, p]));
			const connectedNames = extras.map((p) => p.name || presetById.get(p.id)?.name || p.id);
			const loggedNames = local.filter((e) => e.loggedIn === true).map((e) => presetById.get(e.id)?.name ?? e.name);
			const loggedInCount = loggedNames.length;
			const checkedInNames = [];
			const seenCheckin = new Set();
			const checkinOkCount = new Set();
			for (const r of s.checkin?.results ?? []) {
				const base = String(r.id ?? "").split(":")[0];
				if (r.state !== "signed" && r.state !== "already") continue;
				checkinOkCount.add(base);
				if (seenCheckin.has(base)) continue;
				seenCheckin.add(base);
				checkedInNames.push(presetById.get(base)?.name ?? r.label ?? base);
			}
			const tierById = new Map(presets.map((p) => [p.id, p.tier]));
			const freeModels = visible.filter((e) => e.kind === "freepool" || tierById.get(e.ownedBy) === "free" || tierById.get(e.ownedBy) === "limited" || /(?:^|[\/:_-])free(?:$|[\/:_-])/i.test(String(e.wire ?? ""))).length;
			const tokenEstimate = visible.reduce((sum, e) => sum + (Number(e.contextWindow) > 0 ? Number(e.contextWindow) : 128_000), 0);
			const runTest = async () => {
				setTesting(true);
				setTestResult(null);
				const out = await act(ACTIONS.testModel, { model: chosen });
				setTesting(false);
				setTestResult(out.payload ?? { ok: false, error: out.error ? String(out.error) : t("failed") });
			};
			const open = (id) => { if (typeof openVendor === "function") openVendor(id); };
			const summaryRow = (label, value, preview, hint) => h("div", { className: "lb-row", key: label },
				h("span", { className: "lb-row-label", title: hint ?? "" }, label),
				h("span", { className: "lb-row-value", title: preview || hint || "" },
					h("span", { className: "lb-num", style: { fontSize: "13px", marginRight: "6px" } }, String(value)),
					preview ? h("span", { className: "lb-item-sub" }, preview) : null
				)
			);
			return h("div", { className: "lb-panel" },
				h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, t("ovSummaryTitle")),
					summaryRow(t("ovSummaryConnected"), connectedNames.length, namePreview(connectedNames, t), t("ovSummaryConnectedHint")),
					summaryRow(t("ovSummaryCheckedIn"), checkedInNames.length, namePreview(checkedInNames, t), t("ovSummaryCheckedInHint")),
					summaryRow(t("ovSummaryModels"), visible.length, null, t("ovSummaryModelsHint")),
					summaryRow(t("ovSummaryFreeModels"), freeModels, null, t("ovSummaryFreeHint")),
					summaryRow(t("ovSummaryTokens"), formatTokenCount(tokenEstimate), null, t("ovSummaryTokensHint"))
				),
				h("div", { className: "lb-grid" },
					statCard(t("ovLoggedIn"), loggedInCount),
					statCard(t("ovConnected"), extras.length),
					statCard(t("ovCheckedIn"), checkinOkCount.size),
					statCard(t("tabModels"), visible.length)
				),
				h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, t("ovRuntimeTitle")),
					h("div", { className: "lb-inline" },
						h("span", { className: "lb-row-label" }, t("ovRuntimeEngine")),
						h("span", { className: "lb-row-value" }, h("span", { className: `lb-dot ${s.engine?.running ? "" : "lb-dot-off"}` }), s.engine?.running ? t("ovRuntimeRunning") : t("ovRuntimeStopped"))
					),
					h("div", { className: "lb-inline" },
						h("span", { className: "lb-row-label" }, t("ovRuntimeBridge")),
						h("span", { className: "lb-row-value" }, s.bridgeReady ? t("ovRuntimeReady") : t("ovRuntimeNotReady"))
					),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.runCheckin, {}) }, t("checkinRun")),
						h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshModels, {}) }, t("refreshModels")),
						h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => open(null) }, t("ovGoProviders"))
					),
					h("div", { className: "lb-inline" },
						h("span", { className: "lb-row-label" }, t("selfTestModel")),
						h("select", { className: "lb-input lb-select lb-grow", value: chosen, onChange: (e) => setTestModel(e.target.value) },
							visible.map((entry) => h("option", { key: entry.wire, value: entry.wire }, entry.wire))
						)
					),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", disabled: testing || chosen.length === 0, onClick: () => void runTest() }, testing ? t("testing") : t("selfTest"))
					),
					testResult ? h("div", { className: `lb-banner${testResult.ok ? "" : " lb-banner-error"}` },
						testResult.ok ? `${t("selfTestOk")}：${testResult.reply ?? ""}（${testResult.elapsedMs ?? 0}ms）` : `${t("selfTestFail")}：${testResult.error ?? "unknown"}`) : null
				)
			);
		}

		// ----------------------------------------------------------- ConnectModal

		/** A synthetic preset for locally detected sources that are not in the catalogue. */
		function localPreset(entry) {
			return {
				id: entry.id,
				name: entry.name,
				url: "",
				note: entry.note ?? "",
				keyless: true,
				login: "none",
				kind: "local",
				localOnly: true,
				webAuth: false,
				risky: false
			};
		}

		/** Pick the preset note matching the active locale without needing a locale service. */
		function presetNoteText(t, preset) {
			const english = t("tabOverview") === "Overview";
			return (english ? preset?.noteEn : preset?.note) || preset?.note || "";
		}

		/**
		 * Connect dialog: local sign-in state, the right authorisation method for the
		 * source (browser OAuth through the engine, API key, or local client), and
		 * the steps for each (open auth page / copy link / waiting / device code /
		 * callback link / key page).
		 */
		function ConnectModal({ t, preset, state, onClose }) {
			const s = state.status;
			const [keyInput, setKeyInput] = React.useState("");
			const [baseInput, setBaseInput] = React.useState((state.status?.vendors ?? []).find((v) => v.id === preset.id)?.baseUrl ?? "");
			const [busy, setBusy] = React.useState(false);
			const [error, setError] = React.useState("");
			const [authId, setAuthId] = React.useState(null);
			const [authUrl, setAuthUrl] = React.useState("");
			const [authFlow, setAuthFlow] = React.useState("callback");
			const [authCode, setAuthCode] = React.useState("");
			const [authDone, setAuthDone] = React.useState(false);
			const [authBusy, setAuthBusy] = React.useState(false);
			const [authError, setAuthError] = React.useState("");
			const [callbackInput, setCallbackInput] = React.useState("");
			const [copied, setCopied] = React.useState(false);
			// Poll the pending authorisation. Engine sessions report readiness through
			// the same poll action; the Host finishes both kinds with finish-signin.
			React.useEffect(() => {
				if (authId === null) return undefined;
				let cancelled = false;
				const tick = async () => {
					const out = await act(ACTIONS.pollSignin, { id: authId });
					if (cancelled) return;
					const payload = out.payload ?? {};
					if (out.ok === false) { setAuthError(payload.error ?? out.message ?? t("connectAuthError")); return; }
					if (payload.ready === true) {
						const done = await act(ACTIONS.finishSignin, { id: authId });
						if (cancelled) return;
						if (done.ok) {
							setAuthDone(true);
							setAuthId(null);
							setAuthBusy(false);
						} else {
							setAuthError(done.payload?.error ?? done.message ?? t("connectAuthError"));
						}
					}
				};
				const timer = setInterval(() => void tick(), 1_500);
				void tick();
				return () => { cancelled = true; clearInterval(timer); };
			}, [authId]);
			if (!s) return null;
			const entry = localEntryFor(s.local, preset.id);
			const supportsWebAuth = preset.webAuth === true && (preset.kind === "engine" || (typeof preset.url === "string" && preset.url.length > 0));
			const needsKey = preset.login === "key" || preset.keyless === true;
			const canSave = preset.localOnly !== true;
			const showKey = canSave && (needsKey || (!supportsWebAuth && preset.kind !== "workbuddy"));

			const copyLink = async () => {
				try {
					const nav = globalThis.navigator;
					if (nav?.clipboard?.writeText === undefined) throw new Error("clipboard unavailable");
					await nav.clipboard.writeText(authUrl);
					setCopied(true);
				} catch {
					setError(t("connectCopyFailed"));
				}
			};
			const startAuth = async () => {
				setAuthBusy(true);
				setAuthError("");
				setAuthDone(false);
				const out = await act(ACTIONS.startSignin, { vendor: preset.id });
				setAuthBusy(false);
				const payload = out.payload ?? {};
				if (out.ok === true && typeof payload.id === "string") {
					setAuthId(payload.id);
					setAuthUrl(payload.authorizeUrl ?? "");
					setAuthFlow(payload.flow === "device" ? "device" : "callback");
					setAuthCode(payload.userCode ?? "");
					setCallbackInput("");
					setCopied(false);
				} else {
					setAuthError(payload.error ?? out.message ?? t("connectAuthError"));
				}
			};
			const sendCallback = async () => {
				if (authId === null || callbackInput.trim().length === 0) return;
				const out = await act(ACTIONS.engineCallback, { id: authId, redirectUrl: callbackInput.trim() });
				if (out.ok !== true) setAuthError(out.payload?.error ?? out.message ?? t("connectAuthError"));
			};
			const cancelAuth = async () => {
				if (authId !== null) await act(ACTIONS.cancelSignin, { id: authId });
				setAuthId(null);
				setAuthUrl("");
				setAuthCode("");
				setAuthError("");
			};
			const submit = async () => {
				if (preset.localOnly === true) return;
				setBusy(true);
				setError("");
				const out = await act(ACTIONS.addProvider, {
					preset: preset.id,
					apiKey: keyInput.trim(),
					baseUrl: baseInput.trim()
				});
				setBusy(false);
				if (out.ok === true) { onClose(); return; }
				setError(out.payload?.error ?? out.message ?? t("failed"));
			};

			return h("div", { className: "lb-modal-backdrop", onClick: (e) => { if (e && e.target === e.currentTarget && typeof onClose === "function") onClose(); } },
				h("div", { className: "lb-modal", role: "dialog", "aria-modal": "true" },
					h("div", { className: "lb-modal-head" },
						h("div", { className: "lb-modal-title" }, `${t("connectTitle")}：${preset.name}`),
						h("button", { type: "button", className: "lb-btn", onClick: onClose }, t("connectClose"))
					),
					presetNoteText(t, preset) ? h("div", { className: "lb-muted" }, presetNoteText(t, preset)) : null,
					h("div", { className: "lb-card" },
						h("div", { className: "lb-card-title" }, t("connectLocalTitle")),
						entry === undefined
							? h("div", { className: "lb-muted" }, t("connectLocalEmpty"))
							: h("div", { className: "lb-form" },
								h("div", { className: "lb-inline" },
									h("span", { className: "lb-item-title" }, entry.name),
									badge(entry.loggedIn ? t("ovLoggedIn") : t("channelAbsent"), entry.loggedIn === true)
								),
								(entry.channels ?? []).length > 0
									? h("div", { className: "lb-local-ch" }, entry.channels.map((c, i) => h("div", { key: `${c.channel}-${i}`, className: "lb-inline" },
										badge(channelLabel(t, c.channel), c.state === "logged-in"),
										h("span", { className: "lb-item-sub lb-grow" }, `${c.label}${c.detail ? ` · ${c.detail}` : ""}`)
									)))
									: h("div", { className: "lb-muted" }, entry.detail ?? t("connectLocalNone")),
								entry.note ? h("div", { className: "lb-muted" }, `${t("connectNote")}：${entry.note}`) : null
							)
					),
					error ? h("div", { className: "lb-banner lb-banner-error" }, error) : null,
					preset.kind === "engine" ? h("div", { className: "lb-banner", role: "note" }, t("connectSubscriptionRisk")) : null,
					supportsWebAuth ? h("div", { className: "lb-card" },
						h("div", { className: "lb-card-title" }, t("connectStartAuth")),
						h("div", { className: "lb-muted" }, preset.kind === "engine" ? t("connectBrowserAny") : t("connectBrowserComputer")),
						authDone ? h("div", { className: "lb-banner" }, t("connectAuthDone")) : null,
						authId === null
							? h("div", { className: "lb-btn-row" },
								h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: authBusy, onClick: () => void startAuth() }, authBusy ? t("working") : t("connectStartAuth"))
							)
							: h("div", { className: "lb-form" },
								authFlow === "device" && authCode.length > 0
									? h("div", { className: "lb-inline" },
										h("span", { className: "lb-row-label" }, t("connectDeviceCode")),
										h("span", { className: "lb-code" }, authCode)
									)
									: null,
								h("div", { className: "lb-link-text" }, authUrl),
								h("div", { className: "lb-btn-row" },
									h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => void act(ACTIONS.openDashboard, { url: authUrl }) }, t("connectOpenAuthPage")),
									h("button", { type: "button", className: "lb-btn", onClick: () => void copyLink() }, copied ? t("connectCopied") : t("connectCopyLink")),
									h("button", { type: "button", className: "lb-btn", onClick: () => void cancelAuth() }, t("connectCancel"))
								),
								authFlow === "device"
									? null
									: h("div", { className: "lb-form" },
										h("div", { className: "lb-muted" }, t("connectCallbackHint")),
										h("input", {
											className: "lb-input", value: callbackInput,
											placeholder: t("connectCallbackPlaceholder"),
											onChange: (e) => setCallbackInput(e.target.value)
										}),
										h("div", { className: "lb-btn-row" },
											h("button", {
												type: "button", className: "lb-btn",
												disabled: callbackInput.trim().length === 0,
												onClick: () => void sendCallback()
											}, t("connectSubmitCallback"))
										)
									),
								authDone ? null : h("div", { className: "lb-banner" }, t("connectWaiting"))
							),
						authError ? h("div", { className: "lb-banner lb-banner-error" }, authError) : null
					) : null,
					preset.webAuth === true && !supportsWebAuth
						? h("div", { className: "lb-card" },
							h("div", { className: "lb-muted" }, preset.kind === "workbuddy" ? t("connectWorkbuddyHint") : t("connectLocalOnly"))
						)
						: null,
					showKey ? h("div", { className: "lb-card" },
						h("div", { className: "lb-card-title" }, t("connectKeyTitle")),
						h("div", { className: "lb-muted" }, t("connectKeyHint")),
						field(t("providerKey"), h("input", {
							className: "lb-input", type: "password", value: keyInput,
							placeholder: preset.keyless ? t("keylessHint") : t("pasteKey"),
							onChange: (e) => setKeyInput(e.target.value)
						})),
						field(t("providerBaseUrl"), h("input", {
							className: "lb-input", value: baseInput,
							placeholder: "https://…/v1",
							onChange: (e) => setBaseInput(e.target.value)
						})),
						h("div", { className: "lb-btn-row" },
							h("button", {
								type: "button", className: "lb-btn lb-btn-primary",
								disabled: busy || (!preset.keyless && keyInput.trim().length === 0),
								onClick: () => void submit()
							}, busy ? t("connectSaving") : t("connectSave")),
							preset.url ? h("button", {
								type: "button", className: "lb-btn",
								onClick: () => void act(ACTIONS.openDashboard, { url: preset.url })
							}, t("connectOpenKeyPage")) : null
						),
						h("div", { className: "lb-muted" }, t("addProviderHint"))
					) : null
				)
			);
		}

		/** Searchable provider picker modal (FreeLLMAPI-style list). */
		function PresetPickerModal({ t, state, query, setQuery, onPick, onClose }) {
			const s = state.status;
			if (!s) return null;
			const presets = s.presets ?? [];
			const local = s.local ?? [];
			const extras = s.settings?.extraProviders ?? [];
			const connected = new Set(extras.map((p) => p.id));
			const localById = new Map(local.map((entry) => [entry.id, entry]));
			const q = query.trim().toLowerCase();
			const offered = presets.filter((preset) => {
				if (q.length === 0) return true;
			return preset.id.includes(q) || preset.name.toLowerCase().includes(q) || (preset.note ?? "").toLowerCase().includes(q) || (preset.noteEn ?? "").toLowerCase().includes(q);
			});
			return h("div", {
				className: "lb-modal-backdrop",
				onClick: (e) => { if (e && e.target === e.currentTarget && typeof onClose === "function") onClose(); }
			},
				h("div", { className: "lb-modal lb-picker-modal", role: "dialog", "aria-modal": "true", "aria-label": t("pickVendorTitle") },
					h("div", { className: "lb-modal-head" },
						h("div", { className: "lb-picker-head" },
							h("div", { className: "lb-modal-title" }, t("pickVendorTitle")),
							h("div", { className: "lb-muted" }, t("pickVendorHint"))
						),
						h("button", {
							type: "button", className: "lb-btn lb-modal-x",
							title: t("connectClose"), "aria-label": t("connectClose"), onClick: onClose
						}, "×")
					),
					h("div", { className: "lb-picker-search" },
						h("input", {
							className: "lb-input", placeholder: t("searchProviders"), value: query,
							onChange: (e) => setQuery(e.target.value)
						}),
						h("span", { className: "lb-muted" }, `${offered.length}/${presets.length}`)
					),
					offered.length === 0
						? h("div", { className: "lb-muted lb-picker-empty" }, t("pickVendorEmpty"))
						: h("ul", { className: "lb-list lb-picker-list" }, offered.map((preset) => {
							const presence = localById.get(preset.id);
							const activeChannels = (presence?.channels ?? []).filter((c) => c.state === "logged-in");
							const initial = String(preset.name ?? preset.id ?? "?").trim().slice(0, 1).toUpperCase() || "?";
							return h("li", { key: preset.id, className: "lb-picker-row" },
								h("span", { className: "lb-picker-avatar", "aria-hidden": "true" }, initial),
								h("div", { className: "lb-item-main" },
									h("span", { className: "lb-item-title" }, preset.name,
										connected.has(preset.id) ? badge(t("alreadySaved")) : null,
										presence ? badge(presence.loggedIn ? t("ovLoggedIn") : t("channelAbsent"), presence.loggedIn === true) : null,
										preset.keyless ? badge(t("keyless")) : null
									),
					presetNoteText(t, preset) ? h("span", { className: "lb-item-sub" }, presetNoteText(t, preset)) : null,
									activeChannels.length > 0
										? h("span", { className: "lb-picker-chips" }, activeChannels.map((c) => h("span", { key: c.channel, className: "lb-chip" }, channelLabel(t, c.channel))))
										: null
								),
								h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => onPick(preset) }, t("connect"))
							);
						})),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", onClick: onClose }, t("connectClose"))
					)
				)
			);
		}

		// ----------------------------------------------------------- ProvidersTab

		function ProvidersTab({ t, state, focusPreset, onFocusHandled }) {
			const s = state.status;
			/** Open modal: the preset currently being connected. */
			const [adding, setAdding] = React.useState(null);
			const [pickerOpen, setPickerOpen] = React.useState(false);
			const [query, setQuery] = React.useState("");
			/** The single local-detection button. */
			const [busy, setBusy] = React.useState(false);
			const [detectResult, setDetectResult] = React.useState(null);
			/** One-click web authorisation across every eligible vendor. */
			const [webAuth, setWebAuth] = React.useState(null);
			// Bulk import: one pasted blob → parsed providers, confirmed once.
			const [importText, setImportText] = React.useState("");
			const [importing, setImporting] = React.useState(false);
			const [importResult, setImportResult] = React.useState(null);
			React.useEffect(() => {
				if (focusPreset === null || focusPreset === undefined) return;
				const presets = state.status?.presets ?? [];
				let preset = presets.find((p) => p.id === focusPreset);
				if (preset === undefined) {
					const entry = localEntryFor(state.status?.local, focusPreset);
					if (entry !== undefined) preset = localPreset(entry);
				}
				if (preset !== undefined) setAdding(preset);
				if (typeof onFocusHandled === "function") onFocusHandled();
			}, [focusPreset]);
			// Poll every pending batch authorisation; finish as soon as the engine
			// reports it ready.
			React.useEffect(() => {
				if (webAuth === null) return undefined;
				const pending = (webAuth.items ?? []).filter((item) => typeof item.id === "string" && item.status === "pending");
				if (pending.length === 0) return undefined;
				let cancelled = false;
				const patch = (id, next) => setWebAuth((prev) => {
					if (prev === null) return prev;
					const items = (prev.items ?? []).map((item) => item.id === id ? { ...item, ...next } : item);
					return { ...prev, items };
				});
				const tick = async () => {
					for (const item of pending) {
						const out = await act(ACTIONS.pollSignin, { id: item.id });
						if (cancelled) return;
						const payload = out.payload ?? {};
						if (out.ok === false) { patch(item.id, { status: "failed", error: payload.error ?? out.message ?? t("failed") }); continue; }
						if (payload.ready === true) {
							const done = await act(ACTIONS.finishSignin, { id: item.id });
							if (cancelled) return;
							if (done.ok) patch(item.id, { status: "done" });
							else patch(item.id, { status: "failed", error: done.payload?.error ?? done.message ?? t("failed") });
						}
					}
				};
				const timer = setInterval(() => void tick(), 2_000);
				void tick();
				return () => { cancelled = true; clearInterval(timer); };
			}, [webAuth === null ? "" : (webAuth.items ?? []).map((item) => `${item.id}:${item.status}`).join(",")]);
			if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));

			const extras = s.settings?.extraProviders ?? [];
			const presets = s.presets ?? [];
			const local = s.local ?? [];
			const localById = new Map(local.map((entry) => [entry.id, entry]));
			const presetById = new Map(presets.map((preset) => [preset.id, preset]));
			const extraById = new Map(extras.map((p) => [p.id, p]));
			const connected = new Set(extras.map((p) => p.id));
			// One unified list in the overview style: locally signed-in sources, connected
			// providers and check-in-only vendors.
			const checkinById = new Map();
			const checkinStreaks = s.checkin?.streaks ?? {};
			for (const r of s.checkin?.results ?? []) {
				const base = String(r.id ?? "").split(":")[0];
				const ok = r.state === "signed" || r.state === "already";
				const prev = checkinById.get(base);
				if (prev === undefined || ok) checkinById.set(base, { ok, state: r.state, label: r.label, message: r.message, streak: checkinStreaks[base] ?? 0 });
			}
			const rows = [];
			const seen = new Set();
			for (const e of local) {
				const isConnected = connected.has(e.id);
				const checkin = checkinById.get(e.id);
				if (!e.loggedIn && !isConnected && checkin === undefined) continue;
				seen.add(e.id);
				rows.push({ id: e.id, name: presetById.get(e.id)?.name ?? e.name, detail: e.detail ?? "", connected: isConnected, loggedIn: e.loggedIn === true, checkin });
			}
			for (const p of extras) {
				if (seen.has(p.id)) continue;
				seen.add(p.id);
				rows.push({
					id: p.id, name: p.name,
					detail: `${p.baseUrl ?? ""} · ${p.hasApiKey ? p.apiKeyMasked : t("noKeyNeeded")}`,
					connected: true, loggedIn: false, checkin: checkinById.get(p.id)
				});
			}
			for (const [id, checkin] of checkinById) {
				if (seen.has(id)) continue;
				seen.add(id);
				rows.push({ id, name: presetById.get(id)?.name ?? checkin.label ?? id, detail: checkin.message ?? "", connected: false, loggedIn: false, checkin });
			}

			const saveExtras = (list) => act(ACTIONS.saveProviders, { providers: list });
			const startAdd = (preset) => {
				setAdding(preset);
				setPickerOpen(false);
				setQuery("");
			};
			/** Open the connect dialog for a row (preset, local source or custom extra). */
			const openRow = (row) => {
				const preset = presetById.get(row.id);
				if (preset !== undefined) { setAdding(preset); return; }
				const entry = localById.get(row.id);
				if (entry !== undefined) { setAdding(localPreset(entry)); return; }
				const extra = extraById.get(row.id);
				if (extra !== undefined) {
					setAdding({
						id: extra.id, name: extra.name, url: "",
						note: `${extra.baseUrl ?? ""} · ${extra.hasApiKey ? extra.apiKeyMasked : t("noKeyNeeded")}`,
						keyless: true, login: "none", kind: "local", localOnly: true, webAuth: false, risky: false
					});
				}
			};
			/** One button: refresh local sign-in detection and scan importable credentials. */
			const runDetect = async () => {
				setBusy(true);
				const [localOut, sessionOut] = await Promise.all([act(ACTIONS.detectLocal, {}), act(ACTIONS.detectSessions, {})]);
				setBusy(false);
				const sessions = (sessionOut.payload?.providers ?? []).filter((p) => p.alreadySaved !== true && !connected.has(p.id));
				const localList = (localOut.payload?.local ?? localOut.payload?.all ?? []).filter((e) => e.loggedIn === true && !connected.has(e.id));
				setDetectResult({ at: Date.now(), local: localList, sessions });
			};
			const importOne = async (id) => {
				const out = await act(ACTIONS.importSession, { ids: [id] });
				if (out.ok) setDetectResult((prev) => prev === null ? prev : { ...prev, sessions: (prev.sessions ?? []).filter((p) => p.id !== id) });
			};
			/** Launch sign-in pages for every web-authorisation vendor not signed in yet. */
			const runWebAuth = async (confirmed = false) => {
				const eligible = presets.filter((preset) => preset.webAuth === true && !connected.has(preset.id) && localById.get(preset.id)?.loggedIn !== true);
				if (eligible.length === 0) { setWebAuth({ busy: false, items: [], message: t("webAuthNone") }); return; }
				const engineEligible = eligible.filter((preset) => preset.kind === "engine");
				if (engineEligible.length > 0 && confirmed !== true) {
					setWebAuth({ busy: false, items: [], confirm: true, engineNames: engineEligible.map((preset) => preset.name) });
					return;
				}
				setWebAuth({ busy: true, items: [], engineNames: engineEligible.map((preset) => preset.name) });
				const items = [];
				for (const preset of eligible) {
					const out = await act(ACTIONS.startSignin, { vendor: preset.id });
					const payload = out.payload ?? {};
					if (out.ok === true && typeof payload.id === "string") {
						items.push({
							vendor: preset.id, name: preset.name, id: payload.id,
							url: payload.authorizeUrl ?? "", flow: payload.flow === "device" ? "device" : "callback",
							userCode: payload.userCode ?? "", status: "pending", error: "", callback: ""
						});
						await act(ACTIONS.openDashboard, { url: payload.authorizeUrl });
					} else {
						items.push({
							vendor: preset.id, name: preset.name, id: null, url: "", flow: "callback", userCode: "",
							status: "failed", error: payload.error ?? out.message ?? t("failed"), callback: ""
						});
					}
				}
				setWebAuth({ busy: false, items, engineNames: engineEligible.map((preset) => preset.name) });
			};
			const patchWebAuthItem = (id, next) => setWebAuth((prev) => {
				if (prev === null) return prev;
				return { ...prev, items: (prev.items ?? []).map((item) => item.id === id ? { ...item, ...next } : item) };
			});
			const submitWebAuthCallback = async (item) => {
				const redirectUrl = String(item.callback ?? "").trim();
				if (typeof item.id !== "string" || redirectUrl.length === 0) return;
				const out = await act(ACTIONS.engineCallback, { id: item.id, redirectUrl });
				if (out.ok !== true) patchWebAuthItem(item.id, { error: out.payload?.error ?? out.message ?? t("failed") });
			};
			const cancelWebAuth = async () => {
				for (const item of webAuth?.items ?? []) {
					if (item.status === "pending" && typeof item.id === "string") await act(ACTIONS.cancelSignin, { id: item.id });
				}
				setWebAuth(null);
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
				h("div", { className: "lb-muted" }, t("presetHint")),

				// -------------------------------------- top actions: connect / detect / web auth / quota
				h("div", { className: "lb-card" },
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => { setQuery(""); setPickerOpen(true); } }, t("addVendor")),
						h("button", { type: "button", className: "lb-btn", disabled: busy, onClick: () => void runDetect() }, busy ? t("detectingMachine") : t("detectMachine")),
						h("button", { type: "button", className: "lb-btn", onClick: () => void runWebAuth() }, t("webAuthAll")),
						h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshQuotas, {}) }, t("quotaRefresh"))
					),
					detectResult !== null ? h("div", { className: "lb-form" },
						h("div", { className: "lb-muted" }, t("detectFoundHint")),
						h("div", { className: "lb-card-title" }, `${t("detectFound")}（${(detectResult.sessions ?? []).length}）`),
						(detectResult.sessions ?? []).length === 0
							? h("div", { className: "lb-muted" }, t("detectNothing"))
							: h("ul", { className: "lb-list" }, detectResult.sessions.map((p) => h("li", { key: p.id, className: "lb-item" },
								h("div", { className: "lb-item-main" },
									h("span", { className: "lb-item-title" }, p.name || p.id, badge(p.source ?? p.id)),
									h("span", { className: "lb-item-sub" }, `${p.baseUrl || t("noBaseUrl")} · ${p.keyHint || t("noKeyNeeded")}${p.detail ? ` · ${p.detail}` : ""}`)
								),
								h("button", { type: "button", className: "lb-btn", onClick: () => void importOne(p.id) }, t("importOne"))
							)))
					) : null
				),

				// -------------------------------------------- one-click web auth panel
				webAuth !== null ? h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, t("webAuthTitle")),
					h("div", { className: "lb-muted" }, t("webAuthAllHint")),
					webAuth.confirm === true
						? h("div", { className: "lb-form" },
							h("div", { className: "lb-banner", role: "note" }, t("connectSubscriptionRisk")),
							h("div", { className: "lb-btn-row" },
								h("button", { type: "button", className: "lb-btn", onClick: () => setWebAuth(null) }, t("cancel")),
								h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => void runWebAuth(true) }, t("webAuthRiskConfirm"))
							)
						)
						: h("div", { className: "lb-form" },
							(webAuth.engineNames ?? []).length > 0 ? h("div", { className: "lb-banner", role: "note" }, t("connectSubscriptionRisk")) : null,
					(webAuth.items ?? []).length === 0
						? h("div", { className: "lb-muted" }, webAuth.busy === true ? t("webAuthAllBusy") : (webAuth.message ?? t("webAuthNone")))
						: h("ul", { className: "lb-list" }, (webAuth.items ?? []).map((item) => h("li", { key: `${item.vendor}-${item.id ?? "x"}`, className: "lb-item" },
							h("div", { className: "lb-item-main" },
								h("span", { className: "lb-item-title" }, item.name,
									badge(item.status === "pending" ? t("webAuthWaiting") : item.status === "done" ? t("webAuthDone") : t("webAuthFailed"), item.status === "done")
								),
								item.flow === "device" && item.userCode ? h("span", { className: "lb-item-sub" }, `${t("webAuthCode")}：${item.userCode}`) : null,
								item.url ? h("div", { className: "lb-link-text" }, item.url) : null,
								item.status === "pending" && item.flow !== "device"
									? h("div", { className: "lb-form" },
										h("div", { className: "lb-muted" }, t("webAuthCallbackHint")),
										h("input", {
											className: "lb-input", value: item.callback ?? "",
											placeholder: t("webAuthCallbackPlaceholder"),
											onChange: (e) => patchWebAuthItem(item.id, { callback: e.target.value })
										}),
										h("div", { className: "lb-btn-row" },
											h("button", {
												type: "button", className: "lb-btn",
												disabled: String(item.callback ?? "").trim().length === 0,
												onClick: () => void submitWebAuthCallback(item)
											}, t("webAuthSubmitCallback"))
										)
									) : null,
								item.error ? h("div", { className: "lb-banner lb-banner-error" }, item.error) : null
							),
							item.status === "pending" && item.url
								? h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.openDashboard, { url: item.url }) }, t("webAuthOpen"))
								: null
						))),
					webAuth.busy !== true && webAuth.confirm !== true ? h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", onClick: () => void cancelWebAuth() }, (webAuth.items ?? []).some((it) => it.status === "pending") ? t("webAuthCancelAll") : t("webAuthClose"))
					) : null
					)
				) : null,

				// ----------------------------------------- signed-in / connected vendors
				h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, `${t("ovHeadTitle")}（${rows.length}）`),
					h("div", { className: "lb-muted" }, t("ovHeadHint")),
					rows.length === 0
						? h("div", { className: "lb-muted" }, t("ovNoVendors"))
						: h("div", { className: "lb-overview-list" }, rows.map((row) => {
							const extra = extraById.get(row.id);
							return h("div", { key: row.id, className: "lb-item lb-row-click", onClick: () => openRow(row) },
								extra !== undefined ? h("input", {
									type: "checkbox", checked: extra.enabled !== false, title: t("groupEnabled"),
									onClick: (e) => { if (e && typeof e.stopPropagation === "function") e.stopPropagation(); },
									onChange: (e) => void saveExtras(extras.map((x) => x.id === extra.id ? { ...x, enabled: e.target.checked } : x))
								}) : null,
								h("div", { className: "lb-item-main" },
									h("span", { className: "lb-item-title" }, row.name,
										row.connected ? badge(t("ovConnected"), true) : null,
										row.loggedIn ? badge(t("ovLoggedIn"), true) : null,
										row.checkin !== undefined ? badge(row.checkin.ok ? t("ovCheckedIn") : (row.checkin.state === "failed" ? t("ovCheckinFailed") : t("ovCheckinPending")), row.checkin.ok === true) : null,
										row.checkin !== undefined && row.checkin.streak > 0 ? badge(`${t("ckStreak")} ${row.checkin.streak} ${t("ckDays")}`) : null,
										extra?.canQuota ? badge(t("quotaBadge")) : null,
										extra?.canCheckin ? badge(t("checkinBadge")) : null,
										extra?.quota ? badge(`${extra.quota.label ?? ""} ${extra.quota.available ?? ""} ${extra.quota.currency ?? ""}`.trim()) : null
									),
									h("span", { className: "lb-item-sub" }, row.detail)
								),
								h("div", { className: "lb-btn-row" },
									extra !== undefined ? h("button", {
										type: "button", className: "lb-btn",
										onClick: (e) => { if (e && typeof e.stopPropagation === "function") e.stopPropagation(); void saveExtras(extras.filter((x) => x.id !== extra.id)); }
									}, t("delete")) : null,
									h("button", {
										type: "button", className: "lb-btn",
										onClick: (e) => { if (e && typeof e.stopPropagation === "function") e.stopPropagation(); openRow(row); }
									}, t("ovDetail"))
								)
							);
						}))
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
				),

				pickerOpen
					? h(PresetPickerModal, { t, state, query, setQuery, onPick: (preset) => startAdd(preset), onClose: () => setPickerOpen(false) })
					: null,

				adding !== null
					? h(ConnectModal, { key: adding.id, t, preset: adding, state, onClose: () => setAdding(null) })
					: null
			);
		}

		// -------------------------------------------------------------- ModelsTab

		function ModelsTab({ t, state }) {
			const s = state.status;
			const [sub, setSub] = React.useState("upstream");
			const [query, setQuery] = React.useState("");
			const [freeFilter, setFreeFilter] = React.useState("all");
			const [metricMode, setMetricMode] = React.useState("none");
			const [metricRange, setMetricRange] = React.useState({ min: 0, max: 100 });
			const [sortBy, setSortBy] = React.useState("default");
			const [topN, setTopN] = React.useState(10);
			if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
			const hidden = new Set(s.hiddenModelIds ?? []);
			const toggle = (wire, visible) => {
				const next = visible ? (s.hiddenModelIds ?? []).filter((x) => x !== wire) : [...(s.hiddenModelIds ?? []), wire];
				void act(ACTIONS.updateSettings, { hiddenModelIds: next });
			};
			const upstream = (s.catalog ?? []).filter((e) => e.kind !== "group");
			const visible = s.catalogVisible ?? [];
			const source = sub === "upstream" ? upstream : visible;
			const q = query.trim().toLowerCase();
			const METRICS = {
				speed: { label: t("metaSpeed"), min: 0, max: 100, step: 1, value: (m) => m.speed },
				intel: { label: t("metaIntel"), min: 0, max: 100, step: 1, value: (m) => m.intel },
				score: { label: t("metaScore"), min: 0, max: 100, step: 1, value: (m) => m.score },
				activity: { label: t("metaActivity"), min: 0, max: 100, step: 1, value: (m) => m.calls7 ?? 0 },
				credits: { label: t("metaCredits"), min: 0, max: 10, step: 0.01, value: (m) => m.credits }
			};
			const TOP_MODES = {
				speedTop: { metric: "speed", label: t("quickSpeedTop") },
				intelTop: { metric: "intel", label: t("quickIntelTop") },
				scoreTop: { metric: "score", label: t("quickScoreTop") },
				activityTop: { metric: "activity", label: t("quickActivityTop") }
			};
			const BEST_MODES = {
				speedBest: { metric: "speed", label: t("quickSpeedBest") },
				intelBest: { metric: "intel", label: t("quickIntelBest") }
			};
			const bestMode = BEST_MODES[metricMode] ?? null;
			const metricDef = bestMode ? METRICS[bestMode.metric] : (METRICS[metricMode] ?? null);
			const topMode = TOP_MODES[metricMode] ?? null;
			const match = (e) => {
				if (q.length > 0 && !(e.wire.toLowerCase().includes(q) || (e.displayName ?? "").toLowerCase().includes(q))) return false;
				const m = e.metrics ?? {};
				if (freeFilter === "free" && m.free !== true) return false;
				if (freeFilter === "paid" && m.free === true) return false;
				if (metricDef) {
					const value = metricDef.value(m);
					if (typeof value !== "number" || Number.isNaN(value)) return false;
					if (value < metricRange.min || value > metricRange.max) return false;
				}
				return true;
			};
			const sortValue = (e) => {
				const m = e.metrics ?? {};
				const key = topMode ? topMode.metric : sortBy;
				if (key === "speed") return m.speed;
				if (key === "intel") return m.intel;
				if (key === "score") return m.score;
				if (key === "activity") return m.calls7 ?? 0;
				if (key === "credits") return m.credits;
				return null;
			};
			const filtered = source.filter(match);
			const ordered = filtered.map((entry, index) => ({ entry, index }));
			const effectiveSort = topMode ? topMode.metric : sortBy;
			if (effectiveSort === "name") {
				ordered.sort((a, b) => String(a.entry.displayName ?? a.entry.wire).localeCompare(String(b.entry.displayName ?? b.entry.wire)) || a.index - b.index);
			} else if (effectiveSort !== "default") {
				const ascending = effectiveSort === "credits";
				ordered.sort((x, y) => {
					const a = sortValue(x.entry);
					const b = sortValue(y.entry);
					const aMissing = a === undefined || a === null || Number.isNaN(a);
					const bMissing = b === undefined || b === null || Number.isNaN(b);
					if (aMissing && bMissing) return x.index - y.index;
					if (aMissing) return 1;
					if (bMissing) return -1;
					if (a !== b) return ascending ? a - b : b - a;
					return x.index - y.index;
				});
			}
			const sorted = ordered.map((item) => item.entry);
			const shown = topMode ? sorted.slice(0, topN) : sorted;
			const allModels = (s.catalog ?? []).filter((e) => e.kind !== "group" && e.kind !== "freepool");
			const thinkingModels = (s.catalog ?? []).filter((e) => e.kind !== "group");
			const bulk = (mode) => {
				const next = new Set(s.hiddenModelIds ?? []);
				for (const entry of allModels) {
					if (mode === "free") {
						if (entry.metrics?.free === true) next.delete(entry.wire);
					} else if (entry.metrics?.free !== true) {
						next.add(entry.wire);
					}
				}
				void act(ACTIONS.updateSettings, { hiddenModelIds: [...next] });
			};
			const setThinking = (wire, value) => {
				const next = { ...(s.settings?.thinking ?? {}) };
				const config = thinkConfigFor(value);
				if (config === null) delete next[wire];
				else next[wire] = config;
				void act(ACTIONS.updateSettings, { thinking: next });
			};
			const bulkThinking = (mode) => {
				const next = { ...(s.settings?.thinking ?? {}) };
				for (const entry of thinkingModels) {
					if (mode === "on") {
						next[entry.wire] = { levels: [...THINK_BASE_LEVELS] };
					} else {
						delete next[entry.wire];
					}
				}
				void act(ACTIONS.updateSettings, { thinking: next });
			};
			const resetFilters = () => {
				setQuery("");
				setFreeFilter("all");
				setMetricMode("none");
				setMetricRange({ min: 0, max: 100 });
				setTopN(10);
				setSortBy("default");
			};
			const chooseMetric = (mode) => {
				setMetricMode(mode);
				if (TOP_MODES[mode]) {
					setSortBy(TOP_MODES[mode].metric);
					setTopN((n) => (n > 0 ? n : 10));
				} else if (BEST_MODES[mode]) {
					const def = METRICS[BEST_MODES[mode].metric];
					setMetricRange({ min: Math.max(def.min, 80), max: def.max });
					setSortBy(BEST_MODES[mode].metric);
				} else if (METRICS[mode]) {
					const def = METRICS[mode];
					setMetricRange({ min: def.min, max: def.max });
				}
			};
			const autoBest = () => {
				setMetricMode("scoreTop");
				setSortBy("score");
				setTopN(10);
			};
			const formatMetric = (value, step) => {
				const n = Number(value);
				if (!Number.isFinite(n)) return String(value);
				const digits = (step ?? 1) < 1 ? 2 : 0;
				return String(Number(n.toFixed(digits)));
			};
			const setMetricMin = (value) => {
				const n = Number(value);
				if (!Number.isFinite(n)) return;
				setMetricRange((r) => ({ ...r, min: Math.min(n, r.max) }));
			};
			const setMetricMax = (value) => {
				const n = Number(value);
				if (!Number.isFinite(n)) return;
				setMetricRange((r) => ({ ...r, max: Math.max(n, r.min) }));
			};
			const lang = t("langCode") === "en" ? "en" : "zh";
			const metaInfo = s.modelMeta ?? {};
			const kindLabel = (kind) => ({
				auto: t("kindAuto"), chain: t("kindChain"), fusion: t("kindFusion"),
				model: t("kindModel"), extra: t("kindExtra"), group: t("kindGroup")
			}[kind] ?? kind);
			const metricOptions = () => [
				h("option", { key: "none", value: "none" }, t("metricUnlimited")),
				...Object.entries(METRICS).map(([id, def]) => h("option", { key: id, value: id }, def.label)),
				...Object.entries(TOP_MODES).map(([id, def]) => h("option", { key: id, value: id }, def.label)),
				...Object.entries(BEST_MODES).map(([id, def]) => h("option", { key: id, value: id }, def.label))
			];
			const metricSelect = () => h("select", {
				className: "lb-input lb-select lb-metric-select", "aria-label": t("metricLabel"),
				value: metricMode, onChange: (e) => chooseMetric(e.target.value)
			}, metricOptions());
			const metricControl = () => {
				const resetBtn = h("button", { type: "button", className: "lb-btn", onClick: resetFilters }, t("quickReset"));
				if (topMode) {
					return h("div", { className: "lb-metric-row" },
						metricSelect(),
						h("div", { className: "lb-range" },
							h("div", { className: "lb-range-head" },
								h("span", { className: "lb-range-value" }, `${t("filterTopN")} ${topN}`),
								h("span", null, topMode.label)
							),
							h("div", { className: "lb-range-track lb-range-single" },
								h("input", {
									type: "range", min: 1, max: 100, step: 1, value: topN,
									"aria-label": `${topMode.label} ${t("filterTopN")}`,
									onChange: (e) => setTopN(Number(e.target.value))
								})
							),
							h("div", { className: "lb-range-scale" }, h("span", null, "1"), h("span", null, "100"))
						),
						resetBtn
					);
				}
				if (metricDef) {
					return h("div", { className: "lb-metric-row" },
						metricSelect(),
						h("div", { className: "lb-range" },
							h("div", { className: "lb-range-head" },
								h("span", { className: "lb-range-value" }, `${formatMetric(metricRange.min, metricDef.step)} – ${formatMetric(metricRange.max, metricDef.step)}`),
								h("span", null, bestMode ? bestMode.label : metricDef.label)
							),
							h("div", { className: "lb-range-track" },
								h("input", {
									type: "range", className: "lb-range-min", min: metricDef.min, max: metricDef.max,
									step: metricDef.step, value: metricRange.min, "aria-label": `${metricDef.label} min`,
									onChange: (e) => setMetricMin(e.target.value)
								}),
								h("input", {
									type: "range", className: "lb-range-max", min: metricDef.min, max: metricDef.max,
									step: metricDef.step, value: metricRange.max, "aria-label": `${metricDef.label} max`,
									onChange: (e) => setMetricMax(e.target.value)
								})
							),
							h("div", { className: "lb-range-scale" },
								h("span", null, formatMetric(metricDef.min, metricDef.step)),
								h("span", null, formatMetric(metricDef.max, metricDef.step))
							)
						),
						resetBtn
					);
				}
				return h("div", { className: "lb-metric-row" }, metricSelect(), resetBtn);
			};
			const metricsLine = (e) => {
				const m = e.metrics;
				if (!m) return null;
				const parts = [];
				if (m.free === true) parts.push(h("span", { key: "free", className: "lb-chip lb-chip-ok" }, t("metaFree")));
				if (typeof m.credits === "number") parts.push(h("span", { key: "credits", className: "lb-chip" }, `${t("metaCredits")} ×${m.credits}`));
				if (typeof m.speed === "number") parts.push(h("span", { key: "speed", className: "lb-chip" }, `${t("metaSpeed")} ${m.speed}`));
				if (typeof m.intel === "number") parts.push(h("span", { key: "intel", className: "lb-chip" }, `${t("metaIntel")} ${m.intel}`));
				if (typeof m.score === "number") parts.push(h("span", { key: "score", className: "lb-chip", title: t("metaFormulaHint") }, `${t("metaScore")} ${m.score}`));
				parts.push(h("span", { key: "activity", className: "lb-chip" }, `${t("metaActivity")} ${m.calls7 ?? 0}`));
				const details = [t("metaFormulaHint")];
				if (m.metaMatches) details.push(`${t("metaCatalogueShort")} ×${m.metaMatches}${m.sizeLabel ? ` · ${m.sizeLabel}` : ""}`);
				if (typeof m.reliability === "number") details.push(`${t("metaReliability")} ${m.reliability}%`);
				if (typeof m.avgMs === "number") details.push(`${t("metaLatency")} ${m.avgMs}ms`);
				if (m.lastAt) details.push(`${t("metaLastUsed")} ${new Date(m.lastAt).toLocaleString()}`);
				return h("div", { className: "lb-chips", title: details.join(" · ") }, parts);
			};
			const modelRow = (e) => {
				const rawThink = thinkValue(e.thinking);
				const think = rawThink === "none" ? "" : rawThink;
				const chip = thinkChipText(t, e.thinking);
				const thinkingControl = e.kind === "group"
					? (chip.length > 0 ? h("span", { className: "lb-chip", title: t("thinkHint") }, chip) : null)
					: h("select", {
						className: "lb-input lb-select lb-thinking", title: t("thinkHint"), value: think,
						onChange: (ev) => setThinking(e.wire, ev.target.value)
					}, thinkOptionNodes(t, think, false));
				return h("li", { key: e.wire, className: "lb-model" },
					h("input", { type: "checkbox", checked: !hidden.has(e.wire), title: t("visibleToggle"), onChange: (ev) => toggle(e.wire, ev.target.checked) }),
					h("div", { className: "lb-model-main" },
						h("div", { className: "lb-model-name" }, e.displayName ?? e.wire, badge(kindLabel(e.kind), e.kind === "auto" || e.kind === "chain" || e.kind === "group"), h("span", { className: "lb-model-id" }, e.wire)),
						h("div", { className: "lb-model-meta" }, [e.strategy ? `${t("strategyLabel")} ${e.strategy}` : "", e.ownedBy, fmtContext(e.contextWindow)].filter(Boolean).join(" · ")),
						metricsLine(e)
					),
					thinkingControl
				);
			};
			const topActions = () => h("div", { className: "lb-btn-row" },
				h("button", { type: "button", className: "lb-btn", onClick: autoBest }, t("quickAutoBest")),
				h("button", { type: "button", className: "lb-btn", onClick: () => bulk("free") }, t("bulkFreeOnly")),
				h("button", { type: "button", className: "lb-btn", onClick: () => bulk("paid") }, t("bulkPaidOff")),
				h(HelpTip, { t, text: t("bulkHint") }),
				h(HelpTip, { t, text: t("thinkHint") }),
				h("button", { type: "button", className: "lb-btn", onClick: () => bulkThinking("on") }, t("thinkBulkOn")),
				h("button", { type: "button", className: "lb-btn", onClick: () => bulkThinking("off") }, t("thinkBulkOff"))
			);
			const subBtn = (label, id) => h("button", {
				type: "button", className: "lb-tab", role: "tab", "aria-selected": sub === id ? "true" : "false",
				style: { flex: "none" }, onClick: () => setSub(id)
			}, label);
			const listTitle = sub === "upstream" ? t("modelsListTitle") : t("finalModelsTitle");
			const listHint = sub === "upstream" ? t("modelsHint") : t("finalHint");
			const metaText = metaInfo.models > 0
				? `${t("metaCatalogue")} · ${metaInfo.models}${metaInfo.fetchedAt ? ` · ${new Date(metaInfo.fetchedAt).toLocaleDateString()}` : ""}`
				: t("metaNoCatalogueShort");
			const metricsHelp = metaInfo.models > 0
				? t("modelsMetricsHint")
				: `${t("modelsMetricsHint")} ${t("metaNoCatalogue")}`;
			return h("div", { className: "lb-panel" },
				h("div", { className: "lb-tabs", role: "tablist" }, subBtn(t("subUpstream"), "upstream"), subBtn(t("subFinal"), "final")),
				h("div", { className: "lb-card" },
					h("div", { className: "lb-title-row" },
						h("div", { className: "lb-card-title" }, `${listTitle}（${shown.length}/${source.length}）`),
						h(HelpTip, { t, text: listHint })
					),
					topActions(),
					h("div", { className: "lb-inline" },
						h("input", { className: "lb-input lb-grow", placeholder: t("searchModels"), value: query, onChange: (e) => setQuery(e.target.value) }),
						h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.refreshModels, {}) }, t("refresh"))
					),
					h("div", { className: "lb-inline" },
						h("span", { className: "lb-chip" }, metaText),
						h(HelpTip, { t, text: metricsHelp })
					),
					h("div", { className: "lb-inline" },
						h("select", { className: "lb-input lb-select", value: freeFilter, onChange: (e) => setFreeFilter(e.target.value) },
							h("option", { value: "all" }, t("filterFreeAll")),
							h("option", { value: "free" }, t("filterFreeOnly")),
							h("option", { value: "paid" }, t("filterFreePaid"))
						),
						h("select", {
							className: "lb-input lb-select", value: topMode ? topMode.metric : sortBy,
							disabled: topMode !== null, onChange: (e) => setSortBy(e.target.value)
						},
							h("option", { value: "default" }, t("sortDefault")),
							h("option", { value: "speed" }, t("sortSpeed")),
							h("option", { value: "intel" }, t("sortIntel")),
							h("option", { value: "score" }, t("sortScore")),
							h("option", { value: "activity" }, t("sortActivity")),
							h("option", { value: "credits" }, t("sortCredits")),
							h("option", { value: "name" }, t("sortName"))
						)
					),
					metricControl(),
					shown.length === 0
						? h("div", { className: "lb-muted" }, t("metricsEmpty"))
						: h("ul", { className: "lb-list" }, shown.map(modelRow))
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
			const [form, setForm] = React.useState({ name: "", description: "", strategy: "random", models: [], enabled: true, thinking: "auto", thinkingCustom: null });
			const [formError, setFormError] = React.useState("");
			// AI-generated group: config page first, then the filled edit form.
			const [aiOpen, setAiOpen] = React.useState(false);
			const [aiForm, setAiForm] = React.useState({ purpose: "", name: "", strategy: "random", limit: 4 });
			const [aiBusy, setAiBusy] = React.useState(false);
			const [aiError, setAiError] = React.useState("");
			const [aiMessage, setAiMessage] = React.useState("");
			if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
			const groups = s.groups ?? [];
			const candidates = (s.catalog ?? []).filter((e) => e.kind !== "group");
			const availableCount = (s.catalogVisible ?? []).filter((e) => e.kind !== "group").length;
			const startNew = () => { setEditing("__new__"); setForm({ name: "", description: "", strategy: "random", models: [], enabled: true, thinking: "auto", thinkingCustom: null }); setFormError(""); setAiMessage(""); };
			const startEdit = (g) => { setEditing(g.name); setForm({ name: g.name, description: g.description ?? "", strategy: g.strategy ?? "random", models: [...(g.models ?? [])], enabled: g.enabled !== false, thinking: g.thinking === undefined ? "auto" : thinkValue(g.thinking), thinkingCustom: g.thinking ?? null }); setFormError(""); setAiMessage(""); };
			const saveGroup = async () => {
				const thinking = form.thinking === "auto" ? null : form.thinking === "custom" ? form.thinkingCustom : thinkConfigFor(form.thinking);
				const entry = {
					name: form.name.trim(), description: form.description.trim(), strategy: form.strategy, models: form.models, enabled: form.enabled,
					...(thinking === null || thinking === undefined ? {} : { thinking })
				};
				if (entry.name.length === 0 || !/^[A-Za-z0-9._-]+$/.test(entry.name)) { setFormError(t("groupBadName")); return; }
				if (entry.models.length === 0) { setFormError(t("groupNoMembers")); return; }
				const next = editing === "__new__" ? [...groups.filter((g) => g.name !== entry.name), entry] : groups.map((g) => g.name === editing ? entry : g);
				const out = await act(ACTIONS.saveGroups, { groups: next });
				if (out.ok) { setEditing(null); setFormError(""); setAiMessage(""); }
			};
			const runAiGroup = async () => {
				setAiBusy(true);
				setAiError("");
				setAiMessage("");
				const out = await act(ACTIONS.aiGenerateGroup, {
					name: aiForm.name.trim(),
					purpose: aiForm.purpose.trim(),
					strategy: aiForm.strategy,
					limit: Number(aiForm.limit) > 0 ? Number(aiForm.limit) : 4
				});
				setAiBusy(false);
				const group = out.payload?.group;
				if (out.ok === true && group !== undefined && Array.isArray(group.models) && group.models.length > 0) {
					setEditing("__new__");
					setForm({
						name: group.name ?? "",
						description: group.description ?? "",
						strategy: group.strategy ?? aiForm.strategy,
						models: [...group.models],
						enabled: true,
						thinking: "auto",
						thinkingCustom: null
					});
					setFormError("");
					setAiOpen(false);
					setAiMessage(out.message ?? "");
				} else {
					setAiError(out.payload?.error ?? out.message ?? t("failed"));
				}
			};
			const toggleEnabled = (g, checked) => void act(ACTIONS.saveGroups, { groups: groups.map((x) => x.name === g.name ? { ...x, enabled: checked } : x) });
			const remove = (g) => void act(ACTIONS.saveGroups, { groups: groups.filter((x) => x.name !== g.name) });
			const toggleMember = (wire, checked) => setForm((f) => ({ ...f, models: checked ? [...new Set([...f.models, wire])] : f.models.filter((m) => m !== wire) }));
			const strategyLabel = (strategy) => ({ random: t("strategyRandom"), synthesize: t("strategySynthesize"), best_of: t("strategyBestOf") }[strategy] ?? strategy);
			const effectiveThinking = (name) => (s.catalog ?? []).find((entry) => entry.wire === name)?.thinking;

			return h("div", { className: "lb-panel" },
				h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, `${t("groupsTitle")}（${groups.length}）`),
					h("div", { className: "lb-muted" }, t("groupsHint")),
					groups.length === 0 ? h("div", { className: "lb-muted" }, t("noGroups")) : h("ul", { className: "lb-list" }, groups.map((g) => h("li", { key: g.name, className: "lb-item" },
						h("label", { className: "lb-check", style: { alignItems: "flex-start" } },
							h("input", { type: "checkbox", checked: g.enabled !== false, title: t("groupEnabled"), onChange: (e) => void toggleEnabled(g, e.target.checked) }),
							h("span", { className: "lb-item-main" },
								h("span", { className: "lb-item-title" }, g.name, badge(strategyLabel(g.strategy)), thinkChipText(t, effectiveThinking(g.name)).length > 0 ? badge(thinkChipText(t, effectiveThinking(g.name))) : null),
								h("span", { className: "lb-item-sub" }, `${g.models.join(" · ")}${g.description ? ` — ${g.description}` : ""}`)
							)
						),
						h("div", { className: "lb-btn-row" },
							h("button", { type: "button", className: "lb-btn", onClick: () => startEdit(g) }, t("groupEdit")),
							h("button", { type: "button", className: "lb-btn", onClick: () => void remove(g) }, t("groupDelete"))
						)
					))),
					editing === null ? h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: startNew }, t("newGroup")),
						h("button", { type: "button", className: "lb-btn", onClick: () => { setAiOpen(true); setAiError(""); setAiMessage(""); } }, t("aiGroupButton"))
					) : null
				),
				aiOpen ? h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, t("aiGroupTitle")),
					h("div", { className: "lb-muted" }, t("aiGroupHint")),
					h("div", { className: "lb-muted" }, `${t("aiGroupAvailable")}：${availableCount}`),
					field(t("aiGroupPurpose"), h("textarea", {
						className: "lb-input lb-textarea", value: aiForm.purpose,
						placeholder: t("aiGroupPurposePlaceholder"),
						onChange: (e) => setAiForm({ ...aiForm, purpose: e.target.value })
					})),
					field(t("aiGroupName"), h("input", {
						className: "lb-input", value: aiForm.name, placeholder: t("aiGroupNamePlaceholder"),
						onChange: (e) => setAiForm({ ...aiForm, name: e.target.value })
					})),
					field(t("aiGroupStrategy"), h("select", {
						className: "lb-input lb-select", value: aiForm.strategy,
						onChange: (e) => setAiForm({ ...aiForm, strategy: e.target.value })
					},
						h("option", { value: "random" }, t("strategyRandom")),
						h("option", { value: "synthesize" }, t("strategySynthesize")),
						h("option", { value: "best_of" }, t("strategyBestOf"))
					)),
					field(t("aiGroupLimit"), h("input", {
						className: "lb-input", type: "number", min: 1, max: 12,
						value: String(aiForm.limit),
						onChange: (e) => setAiForm({ ...aiForm, limit: e.target.value })
					})),
					aiError.length > 0 ? h("div", { className: "lb-banner lb-banner-error" }, aiError) : null,
					h("div", { className: "lb-btn-row" },
						h("button", {
							type: "button", className: "lb-btn lb-btn-primary",
							disabled: aiBusy || availableCount === 0,
							onClick: () => void runAiGroup()
						}, aiBusy ? t("aiGroupGenerating") : t("aiGroupGenerate")),
						h("button", { type: "button", className: "lb-btn", onClick: () => { setAiOpen(false); setAiError(""); } }, t("cancel"))
					)
				) : null,
				aiMessage.length > 0 ? h("div", { className: "lb-banner" }, aiMessage) : null,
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
						field(t("thinkLabel"), h("select", {
							className: "lb-input lb-select", value: form.thinking,
							onChange: (e) => setForm({ ...form, thinking: e.target.value })
						}, thinkOptionNodes(t, form.thinking, true)), t("thinkGroupHint")),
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

		// ------------------------------------------------------------- CheckinTab

		function checkinStateLabel(t, state) {
			if (state === "signed") return t("ckStateSigned");
			if (state === "already") return t("ckStateAlready");
			if (state === "waiting") return t("ckStateWaiting");
			if (state === "failed") return t("ckStateFailed");
			if (state === "none" || state === "inactive") return t("ckStateNone");
			return t("ckStatePending");
		}

		/** One manually configured check-in service (multiple accounts). */
		function ManualKindCard({ t, kind }) {
			const [fields, setFields] = React.useState({});
			const [name, setName] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const [message, setMessage] = React.useState("");
			const add = async () => {
				setBusy(true);
				setMessage("");
				const out = await act(ACTIONS.checkinAddManual, { kind: kind.id, fields, name });
				setBusy(false);
				if (out.ok) { setFields({}); setName(""); setMessage(t("ckAdded")); }
				else setMessage(out.message ?? out.payload?.error ?? t("failed"));
			};
			const remove = async (id) => { await act(ACTIONS.checkinRemoveManual, { kind: kind.id, id }); };
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, kind.label),
				kind.how ? h("div", { className: "lb-muted" }, kind.how) : null,
				(kind.accounts ?? []).length > 0
					? h("ul", { className: "lb-list" }, (kind.accounts ?? []).map((acct) => h("li", { key: acct.id, className: "lb-item" },
						h("span", { className: "lb-item-sub" }, acct.name || `#${acct.id}`),
						h("button", { type: "button", className: "lb-btn", onClick: () => void remove(acct.id) }, t("ckRemove"))
					)))
					: h("div", { className: "lb-muted" }, t("ckNoAccounts")),
				h("div", { className: "lb-form" },
					...(kind.fields ?? []).map((f) => field(f.label, h("input", {
						className: "lb-input",
						type: /token|secret|sid|cookie/i.test(f.key) ? "password" : "text",
						value: fields[f.key] ?? "",
						placeholder: f.label,
						onChange: (e) => setFields({ ...fields, [f.key]: e.target.value })
					}))),
					field(t("ckNameOptional"), h("input", {
						className: "lb-input", value: name, placeholder: t("ckNamePlaceholder"),
						onChange: (e) => setName(e.target.value)
					})),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: busy, onClick: () => void add() }, busy ? t("working") : t("ckAdd")),
						message ? h("span", { className: "lb-muted" }, message) : null
					)
				)
			);
		}

		/** Qoder personal access tokens. */
		function QoderCard({ t, state }) {
			const [pat, setPat] = React.useState("");
			const [region, setRegion] = React.useState("cn");
			const [name, setName] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const [message, setMessage] = React.useState("");
			const qoders = state.status?.checkin?.qoders ?? [];
			const add = async () => {
				setBusy(true);
				setMessage("");
				const out = await act(ACTIONS.checkinAddQoder, { pat: pat.trim(), region, name });
				setBusy(false);
				if (out.ok) { setPat(""); setName(""); setMessage(t("ckAdded")); }
				else setMessage(out.message ?? out.payload?.error ?? t("failed"));
			};
			const remove = async (id) => { await act(ACTIONS.checkinRemoveQoder, { id }); };
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("ckQoderTitle")),
				h("div", { className: "lb-muted" }, t("ckQoderHint")),
				qoders.length > 0
					? h("ul", { className: "lb-list" }, qoders.map((q) => h("li", { key: q.id, className: "lb-item" },
						h("span", { className: "lb-item-sub" }, `${q.name || `#${q.id}`} · ${q.region === "intl" ? t("ckRegionIntl") : t("ckRegionCn")}`),
						h("button", { type: "button", className: "lb-btn", onClick: () => void remove(q.id) }, t("ckRemove"))
					)))
					: h("div", { className: "lb-muted" }, t("ckNoAccounts")),
				h("div", { className: "lb-form" },
					field(t("ckQoderPat"), h("input", { className: "lb-input", type: "password", value: pat, placeholder: "pat-…", onChange: (e) => setPat(e.target.value) })),
					field(t("ckQoderRegion"), h("select", { className: "lb-input lb-select", value: region, onChange: (e) => setRegion(e.target.value) },
						h("option", { value: "cn" }, t("ckRegionCn")),
						h("option", { value: "intl" }, t("ckRegionIntl"))
					)),
					field(t("ckNameOptional"), h("input", { className: "lb-input", value: name, placeholder: t("ckNamePlaceholder"), onChange: (e) => setName(e.target.value) })),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: busy || pat.trim().length < 20, onClick: () => void add() }, busy ? t("working") : t("ckAdd")),
						message ? h("span", { className: "lb-muted" }, message) : null
					)
				)
			);
		}

		/** Doubao cookies (paste, or read from the local Doubao app / browser). */
		function DoubaoCard({ t, state }) {
			const [cookie, setCookie] = React.useState("");
			const [name, setName] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const [scanning, setScanning] = React.useState(false);
			const [message, setMessage] = React.useState("");
			const doubaos = state.status?.checkin?.doubaos ?? [];
			const add = async () => {
				setBusy(true);
				setMessage("");
				const out = await act(ACTIONS.checkinAddDoubao, { cookie, name });
				setBusy(false);
				if (out.ok) { setCookie(""); setName(""); setMessage(t("ckAdded")); }
				else setMessage(out.message ?? out.payload?.error ?? t("failed"));
			};
			const scan = async () => {
				setScanning(true);
				setMessage("");
				const out = await act(ACTIONS.checkinScanDoubao, {});
				setScanning(false);
				setMessage(out.message ?? "");
			};
			const remove = async (id) => { await act(ACTIONS.checkinRemoveDoubao, { id }); };
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("ckDoubaoTitle")),
				h("div", { className: "lb-muted" }, t("ckDoubaoHint")),
				doubaos.length > 0
					? h("ul", { className: "lb-list" }, doubaos.map((d) => h("li", { key: d.id, className: "lb-item" },
						h("span", { className: "lb-item-sub" }, d.name || `#${d.id}`),
						h("button", { type: "button", className: "lb-btn", onClick: () => void remove(d.id) }, t("ckRemove"))
					)))
					: h("div", { className: "lb-muted" }, t("ckNoAccounts")),
				h("div", { className: "lb-form" },
					field(t("ckDoubaoCookie"), h("textarea", {
						className: "lb-input lb-textarea", value: cookie,
						placeholder: "sessionid=…; uid_tt=…",
						onChange: (e) => setCookie(e.target.value)
					})),
					field(t("ckDoubaoName"), h("input", {
						className: "lb-input", value: name, placeholder: t("ckNamePlaceholder"),
						onChange: (e) => setName(e.target.value)
					})),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: busy || cookie.trim().length < 8, onClick: () => void add() }, busy ? t("working") : t("ckAdd")),
						h("button", { type: "button", className: "lb-btn", disabled: scanning, onClick: () => void scan() }, scanning ? t("ckScanning") : t("ckScanBrowser"))
					),
					message ? h("div", { className: "lb-muted" }, message) : null
				)
			);
		}

		/** DIY check-in services: AI prompt + JSON import + list. */
		function CustomCheckinCard({ t, state }) {
			const [text, setText] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const [message, setMessage] = React.useState("");
			const [copied, setCopied] = React.useState(false);
			const custom = state.status?.checkin?.custom ?? [];
			const prompt = state.status?.checkin?.prompt ?? "";
			const copyPrompt = async () => {
				try {
					const nav = globalThis.navigator;
					if (nav?.clipboard?.writeText === undefined) throw new Error("clipboard unavailable");
					await nav.clipboard.writeText(prompt);
					setCopied(true);
				} catch { setMessage(t("connectCopyFailed")); }
			};
			const importDef = async () => {
				setBusy(true);
				setMessage("");
				const out = await act(ACTIONS.checkinImportCustom, { text });
				setBusy(false);
				if (out.ok) { setText(""); setMessage(out.message ?? t("ckAdded")); }
				else setMessage(out.message ?? out.payload?.error ?? t("failed"));
			};
			const remove = async (id) => { await act(ACTIONS.checkinDeleteCustom, { id }); };
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("ckCustomTitle")),
				h("div", { className: "lb-muted" }, t("ckCustomHint")),
				field(t("ckCustomPromptLabel"), h("textarea", {
					className: "lb-input lb-textarea", value: prompt, readOnly: true,
					style: { minHeight: "90px" }
				})),
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn", onClick: () => void copyPrompt() }, copied ? t("ckPromptCopied") : t("ckCopyPrompt"))
				),
				field(t("ckCustomPaste"), h("textarea", {
					className: "lb-input lb-textarea", value: text,
					placeholder: '{ "id": "…", "name": "…", "checkin": { … } }',
					onChange: (e) => setText(e.target.value)
				})),
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: busy || text.trim().length === 0, onClick: () => void importDef() }, busy ? t("working") : t("ckCustomImport")),
					message ? h("span", { className: "lb-muted" }, message) : null
				),
				custom.length > 0
					? h("div", { className: "lb-form" },
						h("div", { className: "lb-muted" }, t("ckCustomList")),
						h("ul", { className: "lb-list" }, custom.map((svc) => h("li", { key: svc.id, className: "lb-item" },
							h("span", { className: "lb-item-sub" }, `${svc.label ?? svc.id}（${svc.id}）${(svc.targets ?? []).length > 0 ? ` · ${(svc.targets ?? []).join("、")}` : ""}`),
							h("button", { type: "button", className: "lb-btn", onClick: () => void remove(svc.id) }, t("ckCustomDelete"))
						)))
					)
					: h("div", { className: "lb-muted" }, t("ckCustomNone"))
			);
		}

		/** OfficeAce (Huawei Cloud) browser sign-in. */
		function OfficeAceCard({ t, state }) {
			const [office, setOffice] = React.useState(null);
			const [officeBusy, setOfficeBusy] = React.useState(false);
			const [officeError, setOfficeError] = React.useState("");
			const [officeDone, setOfficeDone] = React.useState(false);
			React.useEffect(() => {
				if (office === null) return undefined;
				let cancelled = false;
				const tick = async () => {
					const out = await act(ACTIONS.officeacePoll, { id: office.id });
					if (cancelled) return;
					const payload = out.payload ?? {};
					if (out.ok === false) { setOfficeError(payload.error ?? out.message ?? t("failed")); return; }
					if (payload.ready === true) {
						setOfficeDone(true);
						setOffice(null);
						setOfficeBusy(false);
					}
				};
				const timer = setInterval(() => void tick(), 2_000);
				void tick();
				return () => { cancelled = true; clearInterval(timer); };
			}, [office]);
			const ck = state.status?.checkin ?? {};
			const startOffice = async () => {
				setOfficeBusy(true);
				setOfficeError("");
				setOfficeDone(false);
				const out = await act(ACTIONS.officeaceStart, {});
				setOfficeBusy(false);
				const payload = out.payload ?? {};
				if (out.ok === true && typeof payload.id === "string") setOffice({ id: payload.id, url: payload.authorizeUrl ?? "" });
				else setOfficeError(payload.error ?? out.message ?? t("failed"));
			};
			const cancelOffice = async () => {
				if (office !== null) await act(ACTIONS.officeaceCancel, { id: office.id });
				setOffice(null);
			};
			const copyOfficeLink = async () => {
				if (office === null) return;
				try {
					const nav = globalThis.navigator;
					if (nav?.clipboard?.writeText === undefined) throw new Error("clipboard unavailable");
					await nav.clipboard.writeText(office.url);
				} catch { setOfficeError(t("connectCopyFailed")); }
			};
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("ckOfficeTitle")),
				h("div", { className: "lb-muted" }, t("ckOfficeHint")),
				(ck.officeaces ?? []).length > 0
					? h("ul", { className: "lb-list" }, (ck.officeaces ?? []).map((o) => h("li", { key: o.id, className: "lb-item" },
						h("span", { className: "lb-item-sub" }, o.name || `#${o.id}`),
						h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.checkinRemoveOfficeAce, { id: o.id }) }, t("ckRemove"))
					)))
					: h("div", { className: "lb-muted" }, t("ckNoAccounts")),
				officeDone ? h("div", { className: "lb-banner" }, t("ckOfficeDone")) : null,
				office === null
					? h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: officeBusy, onClick: () => void startOffice() }, officeBusy ? t("working") : t("ckOfficeLogin"))
					)
					: h("div", { className: "lb-form" },
						h("div", { className: "lb-muted" }, t("ckOfficeOpened")),
						h("div", { className: "lb-link-text" }, office.url),
						h("div", { className: "lb-btn-row" },
							h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => void act(ACTIONS.openDashboard, { url: office.url }) }, t("connectOpenAuthPage")),
							h("button", { type: "button", className: "lb-btn", onClick: () => void copyOfficeLink() }, t("connectCopyLink")),
							h("button", { type: "button", className: "lb-btn", onClick: () => void cancelOffice() }, t("ckOfficeCancel"))
						),
						h("div", { className: "lb-banner" }, t("ckOfficeWaiting"))
					),
				officeError ? h("div", { className: "lb-banner lb-banner-error" }, officeError) : null
			);
		}

		/** Localized label + hint for one check-in service from the host payload. */
		function checkinServiceInfo(t, svc) {
			const en = t("langCode") === "en";
			return {
				name: en ? (svc?.labelEn || svc?.labelZh || svc?.id || "") : (svc?.labelZh || svc?.labelEn || svc?.id || ""),
				hint: en ? (svc?.hintEn || svc?.hintZh || "") : (svc?.hintZh || svc?.hintEn || "")
			};
		}

		/** Number of accounts this service can check in right now. */
		function checkinServiceAccountCount(svc) {
			return Math.max(Number(svc?.accounts) || 0, Number(svc?.readyAccounts) || 0);
		}

		/** Bilingual account-count label. */
		function checkinAccountCountText(t, count) {
			const n = Number(count) || 0;
			if (t("langCode") === "en") return `${n} ${n === 1 ? "account" : "accounts"}`;
			return `${n} 个账号`;
		}

		/** Whether this service has a real local sign-in or saved account (as opposed to only being connected as a provider). */
		function checkinServiceSession(svc, localById) {
			if (svc?.local === true) return true;
			if (checkinServiceAccountCount(svc) > 0) return true;
			if (localById instanceof Map && localById.get(svc?.id)?.loggedIn === true) return true;
			if (svc?.id === "minimax" && localById instanceof Map && localById.get("minimaxcode")?.loggedIn === true) return true;
			return false;
		}

		/** A check-in service belongs in the page list once it has a local sign-in or saved account. */
		function checkinServiceLoggedIn(svc, localById) {
			return svc?.loggedIn === true || checkinServiceSession(svc, localById);
		}

		/** "Add check-in" vendor picker: same modal shell and rows as the provider picker, limited to check-in-capable vendors. */
		function CheckinPickerModal({ t, state, query, setQuery, onPick, onClose }) {
			const s = state.status;
			if (!s) return null;
			const services = s.checkin?.services ?? [];
			const localById = new Map((s.local ?? []).map((entry) => [entry.id, entry]));
			const q = query.trim().toLowerCase();
			const offered = services.filter((svc) => {
				if (q.length === 0) return true;
				const { name, hint } = checkinServiceInfo(t, svc);
				return String(svc.id).toLowerCase().includes(q) || name.toLowerCase().includes(q) || hint.toLowerCase().includes(q);
			});
			return h("div", {
				className: "lb-modal-backdrop",
				onClick: (e) => { if (e && e.target === e.currentTarget && typeof onClose === "function") onClose(); }
			},
				h("div", { className: "lb-modal lb-picker-modal", role: "dialog", "aria-modal": "true", "aria-label": t("ckAddTitle") },
					h("div", { className: "lb-modal-head" },
						h("div", { className: "lb-picker-head" },
							h("div", { className: "lb-modal-title" }, t("ckAddTitle")),
							h("div", { className: "lb-muted" }, t("ckAddHint"))
						),
						h("button", {
							type: "button", className: "lb-btn lb-modal-x",
							title: t("connectClose"), "aria-label": t("connectClose"), onClick: onClose
						}, "×")
					),
					h("div", { className: "lb-picker-search" },
						h("input", {
							className: "lb-input", placeholder: t("ckSearchVendors"), value: query,
							onChange: (e) => setQuery(e.target.value)
						}),
						h("span", { className: "lb-muted" }, `${offered.length}/${services.length}`)
					),
					offered.length === 0
						? h("div", { className: "lb-muted lb-picker-empty" }, t("ckPickerEmpty"))
						: h("ul", { className: "lb-list lb-picker-list" }, offered.map((svc) => {
							const { name, hint } = checkinServiceInfo(t, svc);
							const loggedIn = checkinServiceSession(svc, localById);
							const accounts = checkinServiceAccountCount(svc);
							const localEntry = localById.get(svc.id === "minimax" ? "minimaxcode" : svc.id);
							const activeChannels = (localEntry?.channels ?? []).filter((c) => c.state === "logged-in");
							const initial = String(name ?? svc.id ?? "?").trim().slice(0, 1).toUpperCase() || "?";
							return h("li", { key: svc.id, className: "lb-picker-row" },
								h("span", { className: "lb-picker-avatar", "aria-hidden": "true" }, initial),
								h("div", { className: "lb-item-main" },
									h("span", { className: "lb-item-title" }, name,
										loggedIn ? badge(t("ovLoggedIn"), true) : null,
										accounts > 0 ? badge(checkinAccountCountText(t, accounts)) : null,
										svc.custom === true || svc.how === "custom" ? badge(t("ckSvcCustom")) : null
									),
									hint.length > 0 ? h("span", { className: "lb-item-sub" }, hint) : null,
									activeChannels.length > 0
										? h("span", { className: "lb-picker-chips" }, activeChannels.map((c, i) => h("span", { key: `${c.channel}-${i}`, className: "lb-chip" }, channelLabel(t, c.channel))))
										: null
								),
								h("button", { type: "button", className: "lb-btn lb-btn-primary", onClick: () => onPick(svc) }, t("connect"))
							);
						})),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", onClick: onClose }, t("connectClose"))
					)
				)
			);
		}

		/** Per-vendor check-in setup: credential form for manual services, or local sign-in state for detected ones. */
		function CheckinVendorModal({ t, state, svc, onClose }) {
			const [detecting, setDetecting] = React.useState(false);
			const [detectMessage, setDetectMessage] = React.useState("");
			const s = state.status;
			const ck = s?.checkin ?? {};
			const { name, hint } = checkinServiceInfo(t, svc);
			const localById = new Map((s?.local ?? []).map((entry) => [entry.id, entry]));
			const manualKind = (ck.manual ?? []).find((kind) => kind.id === svc.id);
			const localId = svc.id === "minimax" ? "minimaxcode" : svc.id;
			const localEntry = localById.get(localId);
			const channels = (localEntry?.channels ?? []).filter((c) => c.state === "logged-in" || c.state === "available");
			const session = checkinServiceSession(svc, localById);
			// These ids have a local-detection probe; the rest are detected through their
			// check-in provider, so run the full local detection for them.
			const probed = ["trae", "qoder", "doubao", "workbuddy", "minimax", "lobsterai", "chatglm", "quwork"].includes(svc.id);
			const detect = async () => {
				setDetecting(true);
				setDetectMessage("");
				const out = await act(ACTIONS.detectLocal, probed ? { ids: [localId] } : {});
				setDetectMessage(out.message ?? out.payload?.message ?? out.payload?.error ?? "");
				setDetecting(false);
			};
			let editor = null;
			if (manualKind !== undefined) {
				editor = h(ManualKindCard, { t, kind: manualKind });
			} else if (svc.id === "qoder") {
				editor = h(QoderCard, { t, state });
			} else if (svc.id === "doubao") {
				editor = h(DoubaoCard, { t, state });
			} else if (svc.id === "officeace") {
				editor = h(OfficeAceCard, { t, state });
			}
			const localCard = h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("ckVendorLoginTitle"), " ", session ? badge(t("ovLoggedIn"), true) : null),
				channels.length > 0
					? h("ul", { className: "lb-list" }, channels.map((c, i) => h("li", { key: `${c.channel}-${i}`, className: "lb-item" },
						h("div", { className: "lb-item-main" },
							h("span", { className: "lb-item-title" }, `${channelLabel(t, c.channel)} `, badge(channelStateText(t, c.state), c.state === "logged-in")),
							c.detail ? h("span", { className: "lb-item-sub" }, c.detail) : null
						)
					)))
					: h("div", { className: "lb-muted" }, localEntry?.detail || (session ? t("ckSvcLocal") : t("connectLocalNone"))),
				h("div", { className: "lb-btn-row" },
					h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: detecting, onClick: () => void detect() }, detecting ? t("ckDetecting") : t("ckDetect"))
				),
				detectMessage ? h("div", { className: "lb-muted" }, detectMessage) : null
			);
			return h("div", {
				className: "lb-modal-backdrop",
				onClick: (e) => { if (e && e.target === e.currentTarget && typeof onClose === "function") onClose(); }
			},
				h("div", { className: "lb-modal", role: "dialog", "aria-modal": "true", "aria-label": `${t("ckAddTitle")}：${name}` },
					h("div", { className: "lb-modal-head" },
						h("div", { className: "lb-modal-title" }, `${t("ckAddTitle")}：${name}`),
						h("button", { type: "button", className: "lb-btn", onClick: onClose }, t("connectClose"))
					),
					hint.length > 0 ? h("div", { className: "lb-muted" }, hint) : null,
					h("div", { className: "lb-inline" },
						session ? badge(t("ovLoggedIn"), true) : null,
						checkinServiceAccountCount(svc) > 0 ? badge(checkinAccountCountText(t, checkinServiceAccountCount(svc))) : null
					),
					localCard,
					editor,
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn", onClick: onClose }, t("connectClose"))
					)
				)
			);
		}

		/** Check-in tab: accounts that are signed in / configured, plus DIY services. */
		function CheckinTab({ t, state }) {
			const s = state.status;
			const [busy, setBusy] = React.useState(false);
			const [detecting, setDetecting] = React.useState(false);
			const [detectMessage, setDetectMessage] = React.useState("");
			const [pickerOpen, setPickerOpen] = React.useState(false);
			const [query, setQuery] = React.useState("");
			const [picked, setPicked] = React.useState(null);
			if (!s) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
			const ck = s.checkin ?? {};
			const results = ck.results ?? [];
			const services = ck.services ?? [];
			const streaks = ck.streaks ?? {};
			const totals = ck.totals ?? {};
			const localById = new Map((s.local ?? []).map((entry) => [entry.id, entry]));
			const shown = services.filter((svc) => checkinServiceLoggedIn(svc, localById));
			const shownIds = new Set(shown.map((svc) => svc.id));
			const runAll = async () => {
				setBusy(true);
				await act(ACTIONS.runCheckin, { force: true });
				setBusy(false);
			};
			const detectLocal = async () => {
				setDetecting(true);
				setDetectMessage("");
				const out = await act(ACTIONS.detectLocal, {});
				setDetectMessage(out.message ?? out.payload?.message ?? out.payload?.error ?? "");
				setDetecting(false);
			};
			const setAuto = async (on) => { await act(ACTIONS.checkinSetAuto, { on }); };
			const kindOf = (r) => String(r.id ?? "").split(":")[0];
			const resultsFor = (id) => results.filter((r) => kindOf(r) === id);
			const otherResults = results.filter((r) => !shownIds.has(kindOf(r)));
			const resultLine = (r) => {
				const kind = kindOf(r);
				const ok = r.state === "signed" || r.state === "already";
				const failed = r.state === "failed";
				const meta = [
					r.credit !== undefined ? `+${r.credit} ${t("ckCredits")}` : "",
					(streaks[kind] ?? 0) > 0 ? `${t("ckStreak")} ${streaks[kind]} ${t("ckDays")}` : "",
					(totals[kind] ?? 0) > 0 ? `${t("ckTotal")} ${totals[kind]}` : "",
					r.message ?? ""
				].filter((x) => x.length > 0).join(" · ");
				return h("div", { key: r.id, className: "lb-svc-result" },
					h("div", { className: "lb-svc-result-title" }, r.label ?? r.id, badge(checkinStateLabel(t, r.state), ok)),
					meta.length > 0 ? h("div", { className: "lb-item-sub" }, meta) : null,
					failed && r.advice ? h("div", { className: "lb-item-sub" }, `${t("ckAdvice")}：${r.advice}`) : null
				);
			};
			const pickedSvc = picked === null ? undefined : services.find((svc) => svc.id === picked);
			return h("div", { className: "lb-panel" },
				h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, `${t("ckServicesTitle")}（${shown.length}）`),
					h("div", { className: "lb-muted" }, t("ckServicesHint")),
					h("label", { className: "lb-check" },
						h("input", { type: "checkbox", checked: ck.auto !== false, onChange: (e) => void setAuto(e.target.checked) }),
						t("ckAuto")
					),
					h("div", { className: "lb-btn-row" },
						h("button", { type: "button", className: "lb-btn lb-btn-primary", disabled: busy, onClick: () => void runAll() }, busy ? t("working") : t("ckRun")),
						h("button", { type: "button", className: "lb-btn", disabled: detecting, onClick: () => void detectLocal() }, detecting ? t("ckDetecting") : t("ckDetect")),
						h("button", { type: "button", className: "lb-btn", onClick: () => void act(ACTIONS.checkinState, {}) }, t("ckRefresh")),
						h("button", { type: "button", className: "lb-btn", onClick: () => { setQuery(""); setPickerOpen(true); setPicked(null); } }, t("ckAddButton"))
					),
					detectMessage ? h("div", { className: "lb-muted" }, detectMessage) : null,
					shown.length === 0
						? h("div", { className: "lb-muted" }, t("ckEmptyLoggedIn"))
						: h("ul", { className: "lb-list lb-checkin-services" }, shown.map((svc) => {
							const { name, hint } = checkinServiceInfo(t, svc);
							const stateName = svc.state ?? null;
							const ok = stateName === "signed" || stateName === "already";
							const accounts = Number(svc.accounts) || 0;
							const total = checkinServiceAccountCount(svc);
							const localSigned = svc.local === true || (accounts === 0 && total > 0);
							const notes = [];
							if (localSigned) notes.push(t("ckSvcLocal"));
							if (total > 0) notes.push(checkinAccountCountText(t, total));
							if (svc.custom === true || svc.how === "custom") notes.push(t("ckSvcCustom"));
							const localEntry = localById.get(svc.id === "minimax" ? "minimaxcode" : svc.id);
							const channels = (localEntry?.channels ?? []).filter((c) => c.state === "logged-in");
							const svcResults = resultsFor(svc.id);
							return h("li", { key: svc.id, className: "lb-item", style: { alignItems: "flex-start" } },
								h("div", { className: "lb-model-main" },
									h("div", { className: "lb-model-name" }, name, " ", badge(checkinStateLabel(t, stateName ?? "pending"), ok)),
									notes.length > 0 ? h("div", { className: "lb-model-meta" }, notes.join(" · ")) : null,
									channels.length > 0 ? h("div", { className: "lb-picker-chips" }, channels.map((c, i) => h("span", { key: `${c.channel}-${i}`, className: "lb-chip" }, `${channelLabel(t, c.channel)}${c.detail ? ` · ${c.detail}` : ""}`))) : null,
									hint.length > 0 ? h("div", { className: "lb-muted" }, hint) : null,
									...svcResults.map(resultLine)
								)
							);
						})),
					otherResults.length > 0
						? h("div", { className: "lb-form" },
							h("div", { className: "lb-muted" }, t("ckOtherResults")),
							otherResults.map(resultLine)
						)
						: null
				),
				h(CustomCheckinCard, { t, state }),
				pickerOpen ? h(CheckinPickerModal, { t, state, query, setQuery, onPick: (svc) => { setPickerOpen(false); setQuery(""); setPicked(svc.id); }, onClose: () => setPickerOpen(false) }) : null,
				pickedSvc !== undefined ? h(CheckinVendorModal, { key: pickedSvc.id, t, state, svc: pickedSvc, onClose: () => setPicked(null) }) : null
			);
		}

		// ------------------------------------------------------------ SettingsTab

		function SettingsTab({ t, state }) {
			const s = state.status;
			const [form, setForm] = React.useState(null);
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
			if (!s || form === null) return h("div", { className: "lb-panel" }, h("div", { className: "lb-muted" }, t("loading")));
			const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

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
					h("div", { className: "lb-muted" }, t("enabledHint")),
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
			const [focusPreset, setFocusPreset] = React.useState(null);
			const [state] = useStatus();
			const tabs = [
				["overview", t("tabOverview")],
				["providers", t("tabProviders")],
				["models", t("tabModels")],
				["free", t("tabFree")],
				["groups", t("tabGroups")],
				["checkin", t("tabCheckin")],
				["settings", t("tabSettings")]
			];
			const openVendor = (id) => {
				setFocusPreset(id ?? null);
				setTab("providers");
			};
			let body;
			if (tab === "overview") body = h(OverviewTab, { t, state, openVendor });
			else if (tab === "providers") body = h(ProvidersTab, { t, state, focusPreset, onFocusHandled: () => setFocusPreset(null) });
			else if (tab === "models") body = h(ModelsTab, { t, state });
			else if (tab === "free") body = h(FreePoolTab, { t, state });
			else if (tab === "groups") body = h(GroupsTab, { t, state });
			else if (tab === "checkin") body = h(CheckinTab, { t, state });
			else body = h(SettingsTab, { t, state });

			return h("div", { className: "lb-root lb-page" },
				h("div", { className: "lb-head" },
					h("div", { className: "lb-head-text" },
						h("div", { className: "lb-title" }, t("title")),
						h(ActionBanner, { t, state })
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
				}, "dsh-connect-all locale");
				const t = context.locale.bind(NAMESPACE);

				try {
					context.slots.inject("settings.section", () =>
						context.slots.register(
							{ name: "settings.section", id: SETTINGS_SECTION_ID, order: 45, label: () => t("navPanel"), locale: NAMESPACE, inject: () => ({ t }) },
							SettingsPanel
						)
					);
				} catch (error) {
					console.error("[dsh-connect-all] settings section failed to register:", error);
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
					console.error("[dsh-connect-all] settings icon failed to register:", error);
				}

				try {
					context.slots.inject("plugins.bundle.config", () =>
						context.slots.register(
							{ name: "plugins.bundle.config", id: `${SETTINGS_SECTION_ID}-page`, key: NAMESPACE, locale: NAMESPACE, inject: () => ({ t }) },
							PluginPage
						)
					);
				} catch (error) {
					console.error("[dsh-connect-all] plugin page failed to register:", error);
				}
			}
		};
	}
})();
