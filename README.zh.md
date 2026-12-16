# 模型厂商接入（Provider Hub）

把本机**已经登录过的各家模型厂商**统一接入 DeepSeek Harness 的插件，思路参照 [FreeLLMAPI](https://github.com/zjk648491625/freellmapi)：**不用手填一堆地址和 key**，能自动发现就自动发现，能网页授权就网页授权，然后把所有厂商的模型统一调度起来。

> 它不是某个客户端的适配器。各类 CLI、桌面 App、浏览器助手都只是“本机已经存在的凭据”这一类的来源之一，插件不针对任何具体产品写代码。

## 功能

### 1. 预设厂商清单（添加厂商）
「厂商」页就是一份**完整预设清单**（104 家，对齐 FreeLLMAPI 的 platform 列表）：搜索厂商 → 点「接入」→ 填一个 key（免密钥厂商直接保存）→ 自动拉取模型列表。每家都带「打开厂商 key 页面」直达链接。

### 2. 从本机 session 导入
点「从本机 session 导入」，插件**只读地**扫描这台机器上已经登录过的厂商凭据，直接接入并可用其免费 / 赠送积分模型：

- **环境变量**：各家 `<VENDOR>_API_KEY`；
- **任何本地客户端 / CLI / 浏览器助手留下的凭据文件**：按密钥**特征**识别厂商（`sk-or-v1-…` → OpenRouter、`gsk_…` → Groq、`AIza…` → Gemini……），不看是哪个产品写的文件；
- **本机已在运行的 OpenAI 兼容服务**：Ollama、LM Studio（无需密钥）。

发现过程不联网、不调用厂商接口；导入时才去拉模型列表。

### 3. 网页授权取 token
有些厂商只在网页里发 token。设置页「网页授权」：选厂商 → 发起授权 → 自动打开登录页并监听本机回调 → 浏览器登录完成后点「完成授权」；也可以直接把 token 或回调链接粘进来。

### 4. 积分与免费额度
对声明了配额接口的厂商（DeepSeek、OpenRouter、SiliconFlow、Moonshot 等），实时读取剩余额度并展示。没有配额接口的厂商不显示，也不会伪造数据。

### 5. 每日签到
对支持签到的厂商可一键全部签到，并支持**启动时自动签到**与**按小时重复**。

### 6. 统一模型调度
所有接入的厂商模型统一暴露给 DSH（`freellmapi` provider，本机回环桥）：

- 普通模型 id 直接透传（含流式与工具调用）；
- `厂商/模型` 形式走对应厂商直连；
- **模型组**：`random`（随机 + 故障转移）、`synthesize`（多模型整合）、`best_of`（多模型择优）；
- 也兼容读取 FreeLLMAPI 自己的配置（只读 SQLite：厂商、模型目录、统一 key、它自建的模型组）。

### 7. 配置导入
- **AI 导入**：粘贴一堆 key 和厂商列表（ENV / JSON / CSV / 随手写的文本），规则先解析一遍，再让 FreeLLMAPI 的模型补全厂商与 Base URL；预览确认后导入。明文 key 始终留在 Host 侧，页面只拿到掩码与一次性 token。
- **手动添加**：任意 OpenAI 兼容端点。

## 设置页

| 标签 | 内容 |
| --- | --- |
| 概览 | 连接状态、接口地址、四个计数、刷新模型、打开 FreeLLMAPI 仪表盘、选模型自检 |
| 厂商 | 已接入厂商（启用 / 删除 / 额度 / 签到）、**预设厂商清单（104 家，搜索 + 接入）**、从本机 session 导入、FreeLLMAPI 上游厂商 |
| 模型 | 「上游模型」（搜索、勾选 = 在 DSH 中可见）与「最终提供」 |
| 模型组 | 新建 / 编辑 / 删除 / 启用、策略、成员多选、评审模型与提示词 |
| 设置 | 启用开关、FreeLLMAPI 地址与 key、目录 / 数据库路径、**签到与额度**、**网页授权**、诊断 |

## 工作原理

```
DSH ──▶ freellmapi provider（pi-ai openai-completions）
           │
           ▼
     本机回环桥 127.0.0.1（/v1/models、/v1/chat/completions）
       ├─ 普通模型 id ──────▶ FreeLLMAPI /v1/chat/completions（流式透传）
       ├─ vendor/model ─────▶ 对应厂商直连（OpenAI 兼容）
       └─ 模型组名 ─────────▶ random / synthesize / best_of
```

- 插件状态目录：`~/.dsh/state/dsh-connect-freellmapi/settings.json`（原子写入）。
- 对 FreeLLMAPI 数据库**只读**；`api_keys` 的加密内容不会被读取。
- 设置页与 `/plugins/dsh-connect-freellmapi/status` 中所有 key 一律掩码。

## 安装

```bash
npx dsh plugin --profile desktop add @zjk01/dsh-connect-freellmapi
```

本地源码：

```bash
npx dsh plugin --profile desktop add "file:<你的目录>/dsh-connect-freellmapi"
```

## 要求

1. [FreeLLMAPI](https://github.com/zjk648491625/freellmapi)（默认 `http://127.0.0.1:3001`，可改；直连厂商与模型组可脱离它工作，AI 导入与 `auto` 评审依赖它在线）。
2. Node.js `^24.22.3 || >=26.13.1`，DSH `>=0.2.1-rc.2 <0.4.0-0`。

## 环境变量

- `FREEAPI_DB_PATH`：FreeLLMAPI 数据库路径。
- `FREELLMAPI_HOME`：FreeLLMAPI 源码 / 安装目录（默认 `~/IdeaProjects/freellmapi`）。
- 各厂商的 `<VENDOR>_API_KEY`：会被一键发现直接采纳。

## 说明与限制

- 配额与签到只对**确实提供该接口**的厂商可用；未声明能力的厂商显示为不可用，不做假数据。
- `synthesize` / `best_of` 需要评审模型：默认 FreeLLMAPI 的 `auto`，可在「模型组」改成任意模型 id。成员全部失败时返回 502。
- 组策略对每个成员各发一次**非流式**请求，再以缓冲后的 SSE 返回；工具调用只在普通模型与 `random` 组中透传。
- 导入的 key 会写入插件自己的 `settings.json`（明文 JSON，位于 DSH 状态目录）。发现 / 预览接口只返回掩码。

## 开发与测试

```bash
npm test    # 221 项断言，无交互、无 DSH 进程；依赖桩建在临时目录，不污染插件目录
```

- `test/core.test.mjs`：配置解析、SQLite 读取、回环桥、三种模型组策略、厂商注册表、通用凭据发现、网页授权 token 提取。
- `test/client.test.mjs`：用桩模块加载器 + 桩 React 加载 `lib/client.js`，断言 locale 键、slot 注册与面板渲染。
- `test/host.test.mjs`：把 `lib/index.js` 挂到假 Cordis 上下文，驱动真实的 `status` / `action` HTTP 处理器。


## 对齐 dsh-model 的能力

本插件已按 dsh-model 的能力重建，签到 / 免费池 / 引擎三块直接移植其同源实现（MIT，同作者）：

| 能力 | 状态 |
| --- | --- |
| 45 个预置来源 | ✅ 从 dsh-model 的 `sources.js` 提取（free 4 / limited 22 / paid 19，含登录方式与费用说明） |
| 每日签到 | ✅ 移植 24 文件 271KB：MiniMax Code、WPS 灵犀、百度 DuMate、AStudio、华为 CodeArts、商汤小浣熊、中国电信 TeleAgent、Trae、Qoder、WorkBuddy、豆包、OfficeAce + 自定义签到服务；多账号、北京时间随机延后、失败一小时后重试 |
| 免费池 | ✅ `free/auto`、`free/smart`、`free/fast` 三个聚合模型；按重置周期排序；限流冷却换家；额度目录 36 条随包发布 |
| 中转引擎 | ✅ 复用 CLIProxyAPI 8.0.13（随平台 npm 包分发）；自动启动、强制 key 鉴权、只监听 127.0.0.1 |
| 组合切换 | ✅ `combo/<id>` 按顺序故障转移；限流/额度/过载换下一个，硬错误立即停止 |
| 模型组 | ✅ `random` / `synthesize` / `best_of` |
| 设置页 | ✅ 7 个标签：概览 / 厂商 / 模型 / 免费池 / 模型组 / 引擎 / 设置 |

引擎由本插件管理生命周期：首次加载时生成 `config.yaml`、拉起进程、健康检查；卸载时停止。
## 许可

MIT




