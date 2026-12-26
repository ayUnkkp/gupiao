# 宏观市场模块（主站接口适配原型）

这是与正式模拟器隔离的开发分支。当前工作只新增 `prototype/` 文件，不更改根目录 `index.html`，不改 `main`，不接入生产 Supabase / Render，也不部署。

## 文件

- `macro-market-lab.html`：独立可交互实验室页面。
- `macro-market-demo.js`：本地演示状态与 273 tick 模拟循环。
- `macro-market-host-ui.js`：可嵌入主站的 UI 组件；仅依赖 `MacroMarketCore` adapter，不依赖演示状态。
- `macro-market-core.js`：UMD 核心模块。浏览器全局为 `MacroMarketCore`，Node 测试可通过 `require`。
- `MACRO-MARKET-INTEGRATION.md`：对照正式 `index.html` 核对后的字段契约、挂接位置、账户聚合和测试要求。
- `apply-macro-market-patch.js`：严格校验锚点的主站补丁应用器；只接收并返回 HTML 字符串，不会自行写文件、提交或部署。

## 已对照的正式模拟器接口

正式主站的权威状态保持在 `s`：
- `s.economy`：政策利率、GDP、通胀、失业、信用利差、银行压力、市场信心、能源价格、供应链压力等。
- `s.index`：市场宽基指数的现有权威价格。
- `s.stocks`：所有真实模拟股票及其行业。
- `s.sectorCapitalRotation.flows`：主站已算好的板块资金轮动信号（只读）。
- `s.cash`、`s.hold`、`s.shortHold`、`s.marginHold`、`s.trades`：统一账户、持仓、杠杆/空头及交易记录。
- `simulationClock()` 和 `marketSessionInfo()`：主站自己的时间和交易阶段。

核心适配器通过 `MacroMarketCore.createAdapter({state:s, fee, clock:simulationClock, marketSession:marketSessionInfo, isPriceFrozen:isCompanyPriceFrozen})` 使用这些字段；宏观资产状态只保存在 `s.macroMarket` 命名空间，不复制第二份宏观经济状态或玩家现金。

## 当前联动链

1. **宽基 ETF**：严格跟随 `s.index` 的收益率，不再另抽一份指数涨跌。
2. **行业 ETF**：按行业内个股市值权重计算收益，不对个股再加一次板块冲击。
3. **利率与债券**：读取 `s.economy.policyRate`、通胀、增长、财政/信用风险构造收益率曲线；债券用久期、凸性和持有收益变动；衰退、通胀回落和失业上升会影响远期降息预期，收益率曲线允许倒挂。
4. **VIX**：基于宽基指数实际盘中收益、隔夜 gap、信用利差、银行压力、市场信心、供应链和危机严重程度估计。
5. **风险反馈**：VIX 上升会有限度地提高个股波动系数、扩大报价差、压低盘口深度和风险偏好；股票市场波动反过来更新 VIX。反馈使用边界和单 tick 滞后，避免同一 tick 递归放大。
6. **市场事件**：历史、宏观、行业和全球危机仍然由主站唯一事件引擎驱动；模块只读取事件写入的 canonical state。
7. **账户**：交易 adapter 共用主站现金和持仓 map；杠杆债务进入主站 `s.marginHold`，宏观交易与强平进入 `s.trades`。

## 性能和幂等

- 证券池同步只在股票数量或 `marketUniverseVersion` 改变时运行；正常 tick 不再重复扫描证券池来重建 ETF。
- `riskTransmission()` 是常数时间读取，不在每只个股 tick 中遍历股票池。
- `onMarketTick()` 有模拟日期/交易日/tick 幂等键。
- `onMarketClose(day)` 按交易日幂等。
- 波动率将盘中 5 分钟级回报与隔夜 gap 分开采样。
- 盘前/盘后继续跟随主站指数与个股更新报价；隔夜、周末、交易所假日和熔断休市不伪造价格变动；即时交易只允许连续交易阶段，保证金处置遵循主站可交易阶段。

## 自测

`MacroMarketCore.createAdapter({state: fixture}).selfTest()` 当前包含 27 项自检，覆盖主站 session、universe 缓存、宽基/行业跟踪、债券利率响应、共用账户、保证金、VIX 风险反馈、重复 tick/close、隔夜波动与熔断保护。

## 尚未接入 / 尚不能宣称

- 根目录正式 `index.html` 尚未修改；主站不会显示新资产 UI。自动补丁器已对最新主分支进行 dry-run（main 最新提交 `3b8d3ef5d8a97d8e025a3385b067a8b4c83134a0`），锚点全部唯一、内联脚本语法通过、重复应用会被拒绝。
- 现有旧存档没有历史 `s.index` 收盘序列，因此不能凭空回填 ETF 从 2015 年开始的真实历史走势；旧存档从接入日建立新资产历史。全新从 2015 年开始的模拟则会从第一天逐日累积这些资产历史。
- 本地 demo 仍是独立演示经济状态，不是主站的历史回放。
- 当前不是交易所级订单簿 / ETF 申赎模型，也不是真实 VIX 期货或期权。
- 主站接线之后还必须做浏览器级账户、订单、强平、持久化、历史回放、盘前/盘后/周末和市场熔断回归测试。自测通过不等于主站合并后零 bug。

**本分支只用于审查与验证；没有创建 PR、合并或部署。**
