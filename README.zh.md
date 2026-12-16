# 连接一切（Connect All）

把本机**已经登录过的模型厂商**统一接入 DeepSeek Harness 的插件。它是把几个方向的做法揉在一起的一个「集众长」工具：

- **dsh-model**：订阅 OAuth（内置 CLIProxyAPI 引擎）、免费池、模型组、每日签到框架；
- **dsh-checkin-all**：多账号签到、手动凭据、DIY 自定义签到服务、连续签到与累计积分；
- **FreeLLMAPI**：预设厂商清单、AI 批量导入配置、统一 key 与仪表盘思路。

不是某个客户端的适配器：桌面客户端、CLI、终端工具、浏览器会话、环境变量都只是「本机已有登录态」的来源。

> 包名：`@zjk01/dsh-connect-all`（原 `@zjk01/dsh-connect-freellmapi`）。
> DSH 模型提供器 id 仍是 `freellmapi`（保持已有会话/模型选择兼容）；设置页名称已改为「连接一切」。

## 功能

### 1. 厂商接入（「厂商」页）

- **一张统一列表**：页首「已登录 / 已接入的厂商（N）」把已接入的模型厂商和本机已登录的客户端 / CLI / 终端工具聚合在一起，带「已接入」「已登录」「今日已签到」、连签天数、额度等徽标；点「详情」打开接入弹窗，已接入的可勾选启停或删除。
- **预设清单**（40+ 家，随 dsh-model 来源表）：搜索 → 点「接入」→ 弹窗里完成授权或填 key。
- **本地登录检测**：自动发现本机已登录的接入方，不读取明文：
  - 客户端：WorkBuddy / WorkBuddy AI、Trae、Qoder、豆包 / 豆包工作（DoubaoWork）、MiniMax Code、LobsterAI、智谱清言、QuWork、OpenCode；
  - CLI / 终端：OpenCode、Codex CLI、Claude Code CLI、Gemini CLI、Qwen Code CLI、Kimi CLI、GitHub CLI（`gh`）；
  - 引擎 OAuth 凭据文件、环境变量。
  - 实测可识别 10+ 个已登录来源；过期凭据判为未登录。
- **单按钮检测**：「检测本机」一次完成本机登录检测 + 可导入凭据扫描；检测结果只显示尚未接入的厂商（已接入的隐藏），每个结果可单独「导入」。
- **一键网页授权**：对支持网页授权的厂商（Codex、Claude、Kimi、Grok、Muse、Antigravity、Devin）逐一拉起登录页并轮询授权；已登录或已接入的不会拉。设备流显示设备码，回调式可粘贴回调链接，支持全部取消。
- **接入弹窗**：
  - 引擎 OAuth：显示授权链接，可「打开授权页 / 复制链接 / 等待授权中…」，设备流显示设备码，回调式可提交回调链接；
  - API key 类：填 key + Base URL，带「打开获取 key 页面」；
  - 本机客户端类（如 WorkBuddy）：显示检测到的登录渠道与状态。
- **AI 批量导入**：粘贴 FreeLLMAPI JSON / `.env` / CSV / 散文，解析预览后一次性导入。

### 2. 概览页（简单概览面板）

一个概览框：**已接入厂商**、**已签到厂商**（个数 + 逗号分隔名称预览）、**接入总模型数**、**免费模型数**、**可用 Token（按可见模型的上下文窗口合计估算）**。下方保留四个数据框（已登录 / 已接入 / 今日已签到 / 模型）以及运行状态（引擎、桥接、模型自检）。厂商明细和检测都在「厂商」页。

### 3. 每日签到（「签到」页）

参考 dsh-checkin-all 补齐：

- **内置服务**（dsh-model + dsh-checkin-all 实现）：
  - MiniMax Code、WPS 灵犀、百度 DuMate、AStudio、华为 CodeArts、商汤小浣熊、天翼 TeleAgent、OfficeAce（华为云）、Qoder、Trae、豆包、WorkBuddy（国内版，有每日领取）、DIY 自定义服务。
  - 全部按**北京时间**算「今天」；Qoder 每天 10:00 开新一轮。
- **多账号**：同一个服务可多个账号，逐个签、分别汇报；任一账号签到成功即记为今天已签；本机登录与手动账号一起参与（同一令牌/账号去重）。
  - 手动凭据：灵犀 `wps_sid`、DuMate Cookie、AStudio token、CodeArts AK/SK、小浣熊 `xhx_token`、TeleAgent `x-token` 等；
  - Qoder：个人访问令牌（PAT，国内/国际）；
  - 豆包：粘贴 Cookie，或「从本机浏览器读取」；
  - OfficeAce：浏览器登录一次加一个账号（自动续期并写回）；
  - WorkBuddy：本机 vault 登录 + 手动 token（`secrets.json` 的 `checkin.manual.buddy`）。
- **自定义签到服务**：复制提示词让 AI 查接口 → 粘贴 JSON 定义 → 立即参与签到；支持删除。
- **自动签到**：默认开启；启动后随机延后（5–55 分钟）执行，之后每小时检查：失败的重试、当天还没签的补签；可随时关闭。
- **历史与提示**：记录最近 400 天每天的签到结果，计算每个服务的**连续天数**与**累计积分**；失败结果附带处理建议。
- **一键签到**：全部签到、刷新结果。
- 未做（有意取舍）：Epic 免费游戏（与模型无关，需要独立浏览器 profile）、WorkBuddy 国际版签到（官方无此功能）、每个服务单独定时（需要时再加）。

### 4. 模型与调度

- 所有接入厂商的模型统一通过一个本机回环桥暴露给 DSH；
- **引擎**：内置 CLIProxyAPI 8.0.13，负责订阅类 OAuth 登录与路由；
- **免费池**：`free/auto`、`free/smart`、`free/fast` 三个聚合模型，只用免费额度，限流/用完自动换；
- **模型组**：`random`（随机 + 故障转移）、`synthesize`（多模型整合）、`best_of`（多模型择优）；「AI 生成模型组」先用预设配置页收集用途 / 组名 / 策略 / 最多成员数，再用已配置可用的模型挑选并自动勾选，结果填入编辑表单确认后保存；
- **额度查询**：对声明了配额接口的厂商实时读取余额。

### 5. 标签页结构

概览 · 厂商 · 模型 · 免费池 · 模型组 · 签到 · 设置

- 原「引擎」标签页已移除（引擎状态在概览的运行状态里）；
- 设置页的「网页一键授权」卡片已移除，改为「厂商」页的「一键网页授权」；
- 设置页的「在 DSH 中启用『连接一切』模型提供器（对外提供模型服务）」开关：开启后本插件汇总的模型才出现在 DSH 模型选择器；如果本机桥接或引擎尚未运行，保存时会自动启动（启动失败会给出提示）。

## 安装

```bash
dsh plugin --profile desktop add @zjk01/dsh-connect-all
```

本机开发时从 vendor 目录安装（旧状态目录 `state/dsh-connect-freellmapi` 会在首次加载时自动复制到 `state/dsh-connect-all`，设置、签到历史、引擎注册都保留）。

## 数据位置

`~/.dsh/state/dsh-connect-all/`（可用 `DSH_CONNECT_ALL_HOME` 覆盖）：

- `settings.json` — 插件设置（接入厂商、模型隐藏、模型组、免费池等）
- `secrets.json` — 手动凭据、Qoder/Doubao/OfficeAce/WorkBuddy 账号（0600）
- `checkin.json` — 当日结果与历史（保留 400 天）
- `checkin-custom.json` — 自定义签到服务定义
- `mgmt.json` — 内置引擎管理密钥（只用于本机回环）
- `engine/` — 引擎配置与 OAuth 凭据目录

## 测试

```bash
npm test
```

## 许可证

MIT
