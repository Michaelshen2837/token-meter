# Token Analytics 2.1 · Codex Token 用量

从 Codex 侧栏或对话的内容面板打开「Token 用量」。面板通过本机 MCP 服务工作，支持侧栏和全屏。首次打开后，点右上角刷新图标即可更新。只有 Codex 已写入用量事件的请求才会出现在统计中。

## Codex 额度

概览下方的「剩余额度」默认折叠，展开后显示本机日志最近记录的 5 小时和每周剩余额度，不受下方筛选影响。实色代表剩余额度，斜纹代表已用比例，实线代表当前周期剩余时间占比，周额度虚线按重置时分标出下一次到达该时刻的位置。悬停或用方向键查看日期、时间和周期剩余百分比。每条进度条下显示本地重置日期、时分和倒计时，悬停或键盘聚焦可查看记录时间。倒计时自动更新，点刷新读取最新额度。到期后等待新记录，不推算重置后的余额。

## 查看一次用量变化

1. 在顶部选择时间、对话和模型。三个菜单都可以搜索。同名对话附最近活动时间，仍重复时加序号。自定义结束时间包含所选分钟。
2. 展开总 Token、估算费用或缓存命中率，查看精确数字、缓存写入、推理用量、节省估算和费用变化来源。
3. 在「消耗趋势」切换分时或累计，选择 Token 或费用。宽屏可点「双图」并排查看两项指标。点击分时图中的某个时段即可查看贡献最大的对话和模型。
4. 点「对比」查看同期差额、输入和输出构成、模型贡献。选择「今天」时，虚线画出昨日全天，概览和差额只比较昨日同期。关闭对比时恢复进入前的筛选和图表设置。
5. 从对话排行、模型分布或热力格进入单项分析，用「返回原筛选」回到原范围。热力图默认跟随顶部，也可以独立选择时间。跨度超过 112 天时按日期分页。
6. 切换对话明细和模型明细。点名称筛选全局，点行首箭头查看记录。对话记录默认最近发生在前，先显示 5 笔，每次可追加 20 笔。

键盘可用方向键浏览菜单、趋势图与热力格，Enter 选择，Esc 关闭。图表支持 Home 和 End。日期选择器可定位整天，也可以直接输入本地时间。

## 数据与金额

读取当前 Codex 目录的 sessions、archived_sessions（含 Zstandard 压缩日志）、session_index.jsonl 和只读线程数据库。面板显示本机保留的用量事件。名称优先使用重命名记录，缺少标题时使用首条用户消息摘要。统计采用累计计数差值，初次观测采用最近一次请求的用量，避免把继承的历史总量归到新对话。推理 Token 已包含在输出中。

费用按美元估算，采用标准短上下文 API 费率和 30 分钟缓存写入价格。1.0.4 起，`codex-auto-review`（含历史记录）按 [GPT-5.6 Luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna) 估价，每百万 Token 的普通输入、缓存命中、缓存写入和输出分别为 $0.20、$0.02、$0.25 和 $1.20。该估算不代表实际审核账单。1.0.3 新增 `gpt-6-luna`，每百万 Token 的普通输入、缓存命中、缓存写入和输出分别为 $0.10、$0.01、$0.125 和 $0.50。1.0.2 新增 `gpt-6.3-astra`，每百万 Token 的普通输入、缓存命中、缓存写入和输出分别为 $8、$0.40、$10 和 $40（2026-12-12 核对）。其他模型沿用 2026-11-29 的费率。缺少单价的模型仍计入 Token，界面标明未定价部分。插件只在本机运行，无充值、付款或重置操作。[OpenAI API 价格](https://developers.openai.com/api/docs/pricing)

## 安装

需要支持本地 MCP Apps 的 Codex 桌面端，以及 Node.js 24 或更高版本。发布目录已包含运行产物。在项目根目录首次安装时运行以下命令。已注册本地 marketplace 的用户只需执行第二条。

```sh
codex plugin marketplace add ./marketplace
codex plugin add token-meter@local-usage-tools
```

若桌面端找到入口却提示 unknown MCP server，可从项目根目录运行 `codex mcp add token-meter -- /bin/sh "$PWD/marketplace/plugins/token-meter/launch.sh"` 注册服务，再打开侧边栏入口。卸载命令为 `codex plugin remove token-meter@local-usage-tools`。

## 统计口径与导出

总量为输入加输出。缓存命中率为命中输入合计除以全部输入合计，零输入显示「—」。先按原始会话去重归档副本，再把有明确父会话的 Guardian 审核归入发起对话，保留实际时间和模型。父链缺失、冲突或循环的记录仍独立保留。

已知零费用显示 `$0.00`，全部缺价显示「待定价」，部分缺价时只加总已定价费用。部分文件不可读或有异常行时面板会给出提示。刷新失败保留上次成功的数据和时间，可点击重试。

「导出 CSV」使用顶部三个筛选器命中的全部事件，局部搜索、明细分页和临时选中的分时范围均不缩小导出范围。每行包含 UTC 时间、对话名称、模型、分类计数、总 Token 和未舍入的估算 USD。未知费用留空，免费记录为 0。宿主限制下载时展开「复制 CSV 内容」。全局范围改变或刷新成功后会清除旧文本。

聊天可通过 `get_daily_usage`、`get_session_usage`、`get_model_usage` 和 `get_cache_rate` 查询。面板使用 `open_meter` 和仅向应用开放的 `read_usage`。聊天查询和面板均限于本机 Codex 日志。

## 界面热更新

面板可见时每 15 秒检查界面文件的构建标识，回到面板时也会检查。检测到新版后自动替换界面并保留现有筛选和用量快照。版本检查只检查界面文件。切换筛选、指标、排序或展开详情均使用内存中的统计数据。

## 开发与验证

服务使用 Node.js、TypeScript 和 MCP SDK。界面使用 React 和 SVG。修改 [src](src) 下的源文件，布局与交互要求见 [设计规范](DESIGN.md)。构建会核对面板、服务和两份插件清单中的正式版本号。

```sh
npm ci
npm test
npm run test:browser
```

浏览器测试通过 Playwright 启动本机 Chrome，可用 `CHROME_PATH` 指定可执行文件。测试默认构建临时副本，用固定模拟数据运行布局、交互、异常、无障碍与性能检查。截图与统计报告写到 `outputs/browser/`。要验证指定产物，可使用下面的流程。

```sh
work="$(mktemp -d)"
cp -R marketplace/plugins/token-meter "$work/plugin"
node build.mjs "$work/plugin"
METER_PLUGIN="$work/plugin" node --test tests/*.mjs
METER_PLUGIN="$work/plugin" SCALE=2 npm run test:browser -- outputs/browser
```

验证通过后，把该副本的 `dashboard.html` 和 `server.cjs` 同步至项目插件目录。核对清单和资源一致，再通过本地 marketplace 安装。最后核对 `codex plugin list --marketplace local-usage-tools --json` 返回的版本和安装目录内容，并在真实宿主中检查入口与全屏切换。
