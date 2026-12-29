# Codex Token 用量

从 Codex 侧边栏打开「Token 用量」，或在对话的内容面板选择同名入口。支持全屏、自定义起止时间、按名称筛选对话，以及点击明细行查看单个对话。打开面板时读取一次本机日志，之后点击顶部刷新图标即可更新，Token 在 Codex 写入统计事件后出现。

## 数据与金额

读取当前 Codex 目录的 sessions、archived_sessions（含 Zstandard 压缩日志）、session_index.jsonl 和只读线程数据库。面板显示本机保留的用量事件。名称优先使用重命名记录，缺少标题时使用首条用户消息摘要。统计采用累计计数差值，初次观测采用最近一次请求的用量，避免把继承的历史总量归到新对话。推理 Token 已包含在输出中。

费用按美元估算，采用标准短上下文 API 费率和 30 分钟缓存写入价格。1.0.4 起，`codex-auto-review`（含历史记录）按 [GPT-5.6 Luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna) 估价，每百万 Token 的普通输入、缓存命中、缓存写入和输出分别为 $0.20、$0.02、$0.25 和 $1.20。该估算不代表实际审核账单。1.0.3 新增 `gpt-6-luna`，每百万 Token 的普通输入、缓存命中、缓存写入和输出分别为 $0.10、$0.01、$0.125 和 $0.50。1.0.2 新增 `gpt-6.3-astra`，每百万 Token 的普通输入、缓存命中、缓存写入和输出分别为 $8、$0.40、$10 和 $40（2026-12-12 核对）。其他模型沿用 2026-11-29 的费率。缺少单价的模型仍计入 Token，界面标明未定价部分。插件只在本机运行，无充值、付款或重置操作。[OpenAI API 价格](https://developers.openai.com/api/docs/pricing)

## 安装

需要支持本地 MCP Apps 的 Codex 桌面端，以及Node.js 24 或更高版本。在项目根目录运行：

```sh
codex plugin marketplace add ./marketplace
codex plugin add token-meter@local-usage-tools
```

若桌面端找到入口却提示 unknown MCP server，可从项目根目录运行 `codex mcp add token-meter -- /bin/sh "$PWD/marketplace/plugins/token-meter/launch.sh"` 注册服务，再打开侧边栏入口。卸载命令为 `codex plugin remove token-meter@local-usage-tools`。

## 模型、缓存与导出

面板可按本月、任意时间段、对话及模型组合筛选。缓存命中率按缓存读取 Token 除以总输入 Token 加权计算。导出的 CSV 每行对应一条用量事件，带 UTC 时间、对话名称、模型、分类计数和估算费用。宿主限制下载时，导出按钮下方也提供可复制的 CSV 内容。

聊天可调用 get_daily_usage、get_session_usage、get_model_usage 和 get_cache_rate。只统计本机 Codex 日志。项目使用 Node.js、TypeScript、MCP SDK、React 和 Recharts，发布目录已包含运行产物。修改 src 后运行 `npm ci` 和 `node build.mjs` 重新构建。

## 界面热更新

从 0.3.7-beta 起，面板可见时每 15 秒检查界面文件的构建标识，回到面板时也会检查。检测到新版后自动替换界面并保留现有筛选和用量快照。版本检查只检查界面文件。用量仍在初次打开和手动刷新时读取。开发时在项目根目录运行 `node build.mjs`，本机 MCP 注册使用项目的稳定 launch.sh 路径。
