# dsh-weather

DeepSeek Harness 教学与研究用天气插件：可在**中国天气网**（weather.com.cn）与 **Open-Meteo** 之间切换，获取今日及未来 15 天天气。

## 功能

- **`/weather` 命令**：返回一个完整的小组件式代码块（当前天气、今日、未来 15 天逐日预报），直接以等宽卡片形式显示在对话中。
- **左下角常驻天气组件**：占用侧边栏底部动作位（内置「DSH 控制台」按钮上方）。默认收起为一行，显示地点、天气、今日最低 ~ 最高（括号内为当前温度）以及带颜色的空气质量等级；点击该行展开完整详情组件（当前天气、湿度 / 风力 / AQI、今日与未来三天），再次点击地点或收起按钮回到单行。不遮挡会话列表，随设置页配置实时更新，可开关。
- **`weather` 工具**：对话中自然语言提问时自动调用，返回结构化报告并在对话里渲染天气卡片。
- **设置页「天气」**：切换中国天气网 / Open-Meteo，选择摄氏度 / 华氏度，搜索城市并设置默认位置，开关左下角组件，调整刷新间隔。
- **共享缓存与并发去重**：定位缓存 30 分钟，天气报告按刷新间隔缓存（默认 10 分钟），过期后最多保留 6 小时作为上游故障时的兜底。
- **上游访问防护**：所有外部请求经过共享调度器，限制并发、请求间隔与排队长度；遇 429 / 503 熔断并按 `Retry-After` 冷却，冷却后单探测恢复。详见「上游访问防护」。
- **版权与免责声明**：插件仅供教学、学习与研究使用，不构成法定天气预报或预警；界面、`/weather` 与报告均含声明，全文见 [NOTICE.md](NOTICE.md)。

## 安装

在 DSH 中通过 **设置 → 插件 → 添加插件** 选择本目录，或使用插件管理器：

```text
plugin_manager install_bundle  target: <本地路径>/dsh-weather
```

也可以发布到 npm 后安装：`dsh plugin --profile <profile> add dsh-weather`。

### 从 GitHub 安装

仓库地址：<https://github.com/mikexu29/dsh-weather>

```text
dsh plugin --profile <profile> add github:mikexu29/dsh-weather
```

也可以克隆仓库后按上面的本地目录方式安装：

```text
git clone https://github.com/mikexu29/dsh-weather.git
```

修改本地源码后，需要重新安装（或让 profile 重新同步该包）并刷新页面（客户端 bundle 变化由 Client HMR 推送）。

## 使用

### 1. `/weather` 命令

```text
/weather
/weather 上海
/weather 杭州
```

输出为一个带边框的小组件代码块：

```text
╭────────────────────────────────────────────────────────╮
│ 📍 北京                               更新 12-27 18:50 │
├────────────────────────────────────────────────────────┤
│ 现在  🌙 晴                                     -2.8°C │
│ 湿度 43% · 西风 1级 · AQI 42                           │
│ 今日  ☀️ 晴 · -5° ~ 3° · 北风 3-4级                    │
├────────────────────────────────────────────────────────┤
│ 未来 15 天                                             │
│     明天 · 12-28  │  后天 · 12-29  │  周三 · 12-30     │
│          ☀️       │       ☀️       │       ⛅          │
│       -6° ~ 3°    │    -6° ~ 5°    │    -4° ~ 2°       │
│          晴       │       晴       │    多云转阴       │
├────────────────────────────────────────────────────────┤
│ 其余 12 天 · 逐日预报                                  │
│ 日期  星期 天气           最低 ~ 最高  风力            │
│ 12-31 周四 ☀️ 晴          -10° ~ 0°    <3级            │
│ ...                                                    │
├────────────────────────────────────────────────────────┤
│ 数据来源：中国天气网 · weather.com.cn                  │
│ 仅供教学与研究使用，不构成法定天气预报或预警           │
╰────────────────────────────────────────────────────────╯
```

前 3 天与左下角组件一样使用三列小卡片；其余 12 天保留逐日表格，因此仍完整覆盖今日 + 未来 15 天。Open-Meteo 数据源的同一代码块会显示 `数据来源：Open-Meteo（CC BY 4.0） · open-meteo.com`。

### 2. 左下角常驻天气组件

展开侧边栏时，左下角（「DSH 控制台」按钮上方）显示一个天气组件。它通过 `sidebar.footer.action` 插槽进入侧栏底部的正常排版流程，而不是浮层覆盖会话列表。

**默认状态：单行摘要**（点击整行展开详情）：

```text
📍 北京    🌙 晴    -5 ~ 3℃ (-2.7℃)    优  ▾
```

地点、天气现象、今日最低 / 最高气温（括号内为当前气温）与空气质量等级位于同一行；过长地点会省略显示。空气质量按以下规则着色：

| AQI | 等级 | 颜色 |
| --- | --- | --- |
| 0–50 | 优 | 绿色 |
| 51–100 | 良 | 绿色 |
| 101–150 | 轻度污染 | 黄色 |
| 151–200 | 中度污染 | 黄色 |
| 201–300 | 重度污染 | 红色 |
| > 300 | 严重污染 | 红色 |

Open-Meteo 数据源不返回 AQI 时，该位置显示中性色的 `—`。点击单行后展开以下详情：

- 当前位置（自动定位或设置页默认城市）
- 当前天气、温度、今日温度区间、湿度 / 风力 / AQI
- 未来三天：明天、后天、第三天（日期、图标、温度区间、天气现象）
- 底部一行显示数据更新时间和数据来源

侧边栏收起为图标栏、或窗口宽度小于 760px 时自动隐藏；展开后恢复。设置页可关闭。

展开状态提供收起入口（地点按钮或右上角 ▴），刷新按钮 ↻ 只刷新数据，不会改变展开状态。加载中同样使用单行占位，避免页面闪动。

### 3. 对话中问模型

> 北京今天和未来两周天气怎么样？

模型调用 `weather` 工具，对话中显示天气卡片（当前天气 + 16 天逐日小卡片）。

### 4. 设置页「天气」

- **默认位置**：`自动定位（按公网 IP）`，或用「搜索城市…」输入城市名（中文 / 英文 / 拼音）。中国天气网使用其城市搜索接口，Open-Meteo 使用 Open-Meteo 地理编码；点选候选设为默认。
- **天气数据源**：`中国天气网（weather.com.cn）` 或 `Open-Meteo（全球，CC BY 4.0）`。切换后 `/weather`、`weather` 工具、左下角组件与 HTTP 接口统一使用所选来源。
- **温度单位**：`摄氏度（℃）` 或 `华氏度（℉）`。仅影响显示：上游数据仍以摄氏度缓存，切换单位不会重新请求上游；`/weather`、`weather` 工具、对话卡片与左下角组件同步更新。
- **左下角天气组件**：开关常驻天气组件。
- **自动刷新间隔**：5 / 10 / 15 / 30 / 60 分钟。

设置保存在当前 profile 的插件配置中，保存后立即生效。

中国天气网数据源的候选位置保存为 9 位城市代码；Open-Meteo 数据源的候选位置保存为城市名，也支持 `纬度,经度`。若切换到 Open-Meteo 时当前位置仍是 9 位代码，设置页会先尝试用已解析的城市名迁移位置；无法解析时会提示先重新选择城市。

## 配置

在 profile 的 `cordis.patch.yml` 中可覆盖：

```yaml
- id: dsh-weather
  name: dsh-weather
  config:
    location: auto      # auto 按公网 IP；也可以写城市名或 9 位城市代码
    provider: china-weather  # china-weather 或 open-meteo
    temperatureUnit: celsius # celsius 摄氏度（℃）或 fahrenheit 华氏度（℉）
    showWidget: true
    refreshMinutes: 10
```

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `location` | `auto` | 默认位置：`auto`、城市名、9 位中国天气网城市代码，或 `纬度,经度` |
| `provider` | `china-weather` | 天气数据源：`china-weather`（中国天气网）或 `open-meteo`（Open-Meteo，CC BY 4.0） |
| `temperatureUnit` | `celsius` | 温度显示单位：`celsius`（℃）或 `fahrenheit`（℉） |
| `showWidget` | `true` | 是否显示左下角常驻天气组件 |
| `refreshMinutes` | `10` | 天气数据缓存 / 组件自动刷新间隔（分钟，1–120） |

## 数据来源

插件支持两个数据源，不会把两个来源的数据混合成同一份报告：

### 中国天气网（`provider: china-weather`）

来自中国天气网（中国气象局公共气象服务中心）的公开页面与数据脚本：

| 数据 | 地址 |
| --- | --- |
| 7 天预报（今天起 7 天） | `https://www.weather.com.cn/weather/{code}.shtml` |
| 第 8–15 天预报 | `https://www.weather.com.cn/weather15d/{code}.shtml` |
| 今日 24 小时页（今日高低温、更新时间兜底） | `https://www.weather.com.cn/weather1d/{code}.shtml` |
| 实时天气 | `https://d1.weather.com.cn/sk_2d/{code}.html` |
| 40 天日历（第 16 天温度与逐日兜底） | `https://d1.weather.com.cn/calendar_new/{yyyy}/{code}_{yyyymm}.html` |
| 城市搜索 | `https://toy1.weather.com.cn/search?cityname=...` |

说明：

- **16 天 = 今天 + 未来 15 天**：7 天页提供第 1–7 天，15 天页提供第 8–15 天，第 16 天来自 40 天日历页的数据脚本（只有最高/最低温度，没有天气现象与风向时显示 `—`）。
- 今日高低温优先取 7 天页；7 天页「今天」只有单侧温度时，用 1 天页 `hidden_title` 与日历数据补齐。
- 中国天气网页面结构可能调整；解析器在 `lib/china-weather/parsers.js`，有固定夹具测试，便于发现问题后快速修复。
- 请遵守中国天气网的使用条款，保留“数据来源：中国天气网”的署名。

### Open-Meteo（`provider: open-meteo`）

| 数据 | 地址 |
| --- | --- |
| 逐日预报与当前天气（16 天） | `https://api.open-meteo.com/v1/forecast` |
| 城市地理编码 | `https://geocoding-api.open-meteo.com/v1/search` |

- Open-Meteo 返回 WMO 天气代码、摄氏温度、km/h 风速与角度风向，插件在 `lib/open-meteo.js` 中归一化为与统一报告一致的中文结构。
- Open-Meteo 报告的天气现象、最高 / 最低温度、风向、风速覆盖 16 天；当前天气含温度、体感温度、湿度、降水、风速与风向；**不提供 AQI**（`aqi: null`）。
- Open-Meteo 数据按 **CC BY 4.0** 许可使用，报告与界面保留 `Open-Meteo（CC BY 4.0）` 署名。请遵守 Open-Meteo 的使用条款与署名要求。
- 自动定位优先使用 IP 经纬度；城市名通过 Open-Meteo 地理编码；9 位中国天气网城市代码会先映射为城市名，再请求 Open-Meteo 地理编码。

## 上游访问防护

面对大量用户、不同城市或频繁刷新时，插件自身可能放大为对公共天气接口的重复请求。`lib/upstream-guard.js` 在每个插件进程内共享一个调度器：

| 机制 | 默认行为 |
| --- | --- |
| 全局并发 | 最多 4 个上游请求同时进行 |
| 单站点并发 | 每个 origin 最多 2 个；不同 origin 独立节流 |
| 请求间隔 | 同一 origin 两次启动至少间隔 200ms |
| 有界队列 | 最多排队 60 个；排队超过 20 秒或队列满时直接拒绝 |
| 429 / 503 | 立即熔断该 origin；尊重 `Retry-After`（上限 10 分钟） |
| 连续 5xx | 连续 5 次失败后熔断 |
| 退避与恢复 | 冷却 30 秒起指数增长，最长 10 分钟；冷却后只放一个探测请求，成功后恢复 |
| 共享缓存 | 同一位置、同一数据源的并发请求只向上游发一次；同一城市关键词的并发搜索也合并为一次；报告缓存默认 10 分钟，定位缓存 30 分钟，城市搜索缓存 1 小时 |
| 过期兜底 | 上游失败或熔断时，报告可在过期后 6 小时内回退缓存并附加警告；定位可回退 12 小时 |
| 内存上限 | 缓存最多保留 1000 条（按最近使用淘汰），避免大量不同城市耗尽内存 |

这些措施的目标是**减少插件造成的上游压力与请求放大**：缓存命中不发请求、并发合并、请求节流、队列拒绝、熔断快速失败。它们**不是网络层 DDoS 防御**，不能抵御针对主机、DSH 服务或公网入口的恶意流量；此类场景仍应使用 edge / 网关限流、身份认证与网络防护。切换数据源后缓存 key 按来源隔离，不会串用另一来源的报告。

## 项目结构

```text
dsh-weather/
├── package.json                # 包清单、dsh.bundle / dsh.client、engines.dsh
├── cordis.patch.yml            # Loader patch，插入 dsh-weather 插件行
├── icon.svg                    # 插件图标
├── locale/en.json, zh.json     # 插件市场展示元数据
├── lib/                        # Host 端（Node）
│   ├── index.js                # 插件入口：工具、命令、HTTP 路由、设置
│   ├── config.js               # 原生 Schemastery Config（相对导入随包内置版本）
│   ├── vendor/                 # 随包内置的 Schemastery / Cosmokit（MIT）及许可文件
│   ├── weather-service.js      # 双数据源服务：定位、抓取、合并、缓存、stale 兜底
│   ├── open-meteo.js           # Open-Meteo 地理编码、预报与 WMO 归一化
│   ├── upstream-guard.js       # 共享并发/节流/排队/熔断调度器
│   ├── location.js             # 城市名 / 坐标 / IP 自动定位 → 城市代码
│   ├── format.js               # 工具文本报告 + /weather 小组件代码块
│   ├── dates.js                # 中国时区日期工具
│   ├── http.js                 # fetch 封装（超时、取消、重试、接入 guard）
│   ├── icons.js                # 天气现象 → emoji
│   ├── util.js                 # 显示宽度对齐工具
│   └── china-weather/
│       ├── cities.js           # 城市搜索与代码映射
│       └── parsers.js          # 页面 & 数据脚本纯函数解析器
├── client/client.js            # Web 客户端 bundle（懒加载 CJS）
├── test/                       # Node 测试（`node --test`）
│   ├── fixtures/               # 中国天气网页面与 Open-Meteo JSON 固定夹具
│   └── *.test.mjs
├── CHANGELOG.md
├── NOTICE.md
├── LICENSE
└── README.md
```

### 架构要点

- Host 与 Client 通过插件自己的两个同源 HTTP 接口通信：`/dsh-weather/api/widget`（天气数据）和 `/dsh-weather/api/cities`（城市搜索）。接口走 DSH webserver 默认的登录态校验。
- Host 端对 DSH 运行时**零裸包 import、零 peer 依赖**：Schemastery 与 Cosmokit 以 MIT 许可源码随包内置在 `lib/vendor/`，`lib/config.js` 只用相对路径导入。导出的仍是 DSH 原生 Schemastery `Config`（设置页、`configForms` 与 volatile 字段均被宿主识别），同时本地目录插件不会在重启时因找不到 `@deepseek-ai/schemastery` 而失败。工具定义为标准 JSON Schema 普通对象。
- 所有外部 GET 都经同一个 guard；业务层再做共享缓存与 single-flight，两者配合避免“缓存未命中即洪峰”。
- Client 是手工编写的懒加载 CJS bundle（`window.__ModuleLoader__.load`），只 `require('react')`，CSS 全部使用 Host 主题变量（`--dsw-alias-*`）。
- 客户端注册了 5 个 slot：`tool.call.toolview`、`conversation.chat.commandview`、`sidebar.footer.action`、`settings.section`、`settings.section.icon`。

## 测试

```bash
node --test "test/*.test.mjs"
```

覆盖：

- 7 天页 / 15 天页 / 实时脚本 / 日历脚本 / 1 天页解析（固定夹具）
- Open-Meteo 预报 / 地理编码固定夹具、WMO 映射、双来源缓存隔离、过期缓存兜底
- 城市搜索解析、地址后缀归一化、候选挑选
- 16 天合并、日期对齐、第 16 天日历兜底、缓存命中
- 小组件代码块边框对齐（所有行显示宽度一致；前 3 天卡片 + 其余 12 天表格；含来源与免责声明）
- 上游 guard：并发上限、节流间隔、队列满拒绝、排队取消、429 熔断、`Retry-After`、冷却探测恢复、跨站点隔离
- Host 插件工具 / 命令 / HTTP 接口 / 配置 schema
- 客户端 bundle 加载、5 个 slot 注册、工具卡片 / 命令视图 / 组件 / 设置页元素树渲染

## 兼容性

- DSH `^0.4.0-rc.1`（`engines.dsh`，实际运行版本 0.4.0-rc.1 验证）
- Web / Desktop 客户端（使用 `sidebar.footer.action`，并通过 DSH 侧栏底部动作容器的结构选择器让组件独占一行）

## 已知限制

- 中国天气网提供的是 15 天滚动预报（今天 + 14 天）；第 16 天来自 40 天日历数据，只有高低温，没有天气现象和风向。Open-Meteo 的 16 天均有天气现象与风。
- Open-Meteo 数据源不提供 AQI；中国天气网的 AQI 来自其实时脚本，两个来源指标不完全对称。Open-Meteo 的风速以 km/h 显示，中国天气网以风力等级显示。Open-Meteo 城市搜索当前固定返回中文地名（`language=zh`）。
- 城市搜索接口偶尔返回空或缓存旧结果；已做 1 小时缓存与后缀归一化，仍可能对极少数地名找不到。
- IP 自动定位精度到城市级，代理 / 跨区网络会导致偏差；请在设置页手动选择城市。
- 插件需要网络访问 `weather.com.cn`、`d1.weather.com.cn`、`toy1.weather.com.cn`、`api.open-meteo.com`、`geocoding-api.open-meteo.com` 以及 IP 定位 / 逆地理编码服务。
- 防护参数为进程内共享；多实例部署时每个实例各自限流，仍应在所有实例共享缓存 / 网关层做全局配额。默认参数面向单机教学研究场景，生产部署应按流量与上游条款调整。
- 左下角组件依赖 `sidebar.footer.action` 插槽与侧栏底部动作容器的 flex 布局；若未来的 DSH 版本调整该插槽或容器结构，组件位置可能需要微调（组件自带的 `:has(> [data-slot="sidebar.footer.action"])` 换行规则可能失效）。`/weather` 与设置页界面文字目前为中文。

## 许可

本插件原创代码采用 MIT License（见 [LICENSE](LICENSE)）。本插件仅供教学、学习与研究目的使用，不构成法律规定的要素预报、天气预报或气象灾害预警；天气数据、页面、商标及相关权利归中国天气网 / 中央气象台、Open-Meteo 及其上游数据提供方等原权属人所有。完整声明见 [NOTICE.md](NOTICE.md)。
