# 主站接口契约与合并清单

本目录的原型以正式模拟器的根状态 `s` 为唯一数据源。**本分支还没有修改根目录 `index.html`；本文是后续合并时的精确接线清单，不代表已经接入。**

## 1. 主站现有字段（已核对）

| 用途 | 正式模拟器字段 / 函数 | 模块处理 |
|---|---|---|
| 现金 | `s.cash` | 直接共用 |
| 多头持仓 | `s.hold[id]` | 直接共用 |
| 空头持仓 | `s.shortHold[id]` | 直接共用 |
| 杠杆债务 | `s.marginHold[id]` | 直接共用 |
| 交易记录 | `s.trades` | 追加同格式记录 |
| 大盘 | `s.index` | 宽基 ETF 跟踪其收益率 |
| 个股池 | `s.stocks` | 行业 ETF 从真实个股篮子计算 |
| 宏观环境 | `s.economy` | 读取政策利率、GDP、通胀、信用利差、银行压力等 |
| 行业资金轮动 | `s.sectorCapitalRotation.flows` | 只读展示，不重复施加价格冲击 |
| 系统性危机 | `s.globalCrisis.active` | 读取危机严重程度，映射到风险溢价 |
| 时间 | `simulationClock()`、`s.day`、`s.dayTicks` | 跟随主站模拟时间 |
| 交易阶段 | `marketSessionInfo()` | 连续交易时段允许即时成交 |
| 手续费 | `fee(amount)` | 使用主站费率 |

主站已有 `bankMacroMarketDriftPerTick()`、`bankMacroSectorDriftPerTick(sector)`、`updateSectorCapitalRotation(day)`。宏观资产模块**不再创建第二个股票宏观冲击引擎**，否则会把利率、增长、通胀或行业轮动重复加到股价上。

## 2. 加载顺序和初始化

将 `macro-market-core.js` 和可复用的 `macro-market-host-ui.js` 放在主站内联模拟器脚本之前加载：

```html
<script src="prototype/macro-market-core.js"></script>
<script src="prototype/macro-market-host-ui.js"></script>
```等 `fee`、`simulationClock`、`marketSessionInfo` 和 `s` 都初始化后，在主站的 `ensureBankSystem();` 和 `updateHistoricalTimeline();` 都完成之后初始化桥接。这样历史启动利率、当月宏观背景和历史 IPO 会先写入主状态，ETF 的第一笔基准价不会误读初始化前的指数，也不会漏掉启动时已加入的历史公司：

```js
let macroMarketBridge = null;
function ensureMacroMarketBridge(){
  if(!macroMarketBridge && window.MacroMarketCore){
    macroMarketBridge = window.MacroMarketCore.createAdapter({
      state:s,
      fee,
      clock:simulationClock,
      marketSession:marketSessionInfo,
      isPriceFrozen:isCompanyPriceFrozen
    });
  }
  if(macroMarketBridge) macroMarketBridge.ensure();
  return macroMarketBridge;
}
ensureMacroMarketBridge();

let macroMarketUI = null;
if(window.MacroMarketUI && $('macroMarketPanel')){
  macroMarketUI = window.MacroMarketUI.mount($('macroMarketPanel'), macroMarketBridge, {
    onChange:()=>{ save(true); render(); }
  });
}
```

主站导航增加一个 `data-page="macro"` 项，并新增 `<section class="tab-page" id="page-macro" data-page-panel="macro"><div id="macroMarketPanel"></div></section>`。在 `switchMainPage()` 的允许列表加入 `macro`，并在进入该页时调用 `macroMarketUI.render()`；主站 `render()` 在 `activeMainPage==='macro'` 时也调用一次 `macroMarketUI.render()`。组件只负责显示与提交订单，不另建状态。

不要复制 `s.economy` 到模块自己的第二份状态。不要再独立设置一个模拟日期。

## 3. 每个正常交易 tick 的同步点

在 `tickRegularSession()` 的个股价格、事件、订单撮合、成交量和保证金处理完成后，也就是现有：

```js
enforceDailyMarketControls();
processPendingOrders();
checkMarginAndLiquidate();
```

更准确的挂接位置是：**在 `processPendingOrders()` 之后、`checkMarginAndLiquidate()` 之前**，插入：

```js
enforceDailyMarketControls();
processPendingOrders();
if(macroMarketBridge) macroMarketBridge.onMarketTick();
checkMarginAndLiquidate();
```

必须先标记本 tick 的 ETF 市值，再计算账户保证金；否则保证金检查会使用上一 tick 的 ETF 价格，产生一拍滞后的净值。

这样宽基 ETF 读取本 tick 最终的 `s.index`，行业 ETF 读取本 tick 最终的全部个股价格。该同步函数具有 tick 幂等键，重复调用同一 tick 不会重复记收益。

不要在 `simulateMarketParticipants(x)` 循环内部调用 `onMarketTick()`，否则会在每只股票的循环中重复扫描全市场。

## 4. 正常交易日收盘

在 `finishRegularSession()` 现有的：

```js
updateSectorCapitalRotation(closedDay);
```

之后加入：

```js
if(macroMarketBridge) macroMarketBridge.onMarketClose(closedDay);
```

收盘归档有按日幂等保护。隔夜与周末的价格跳空由主站开盘后第一次正常交易 tick 体现；核心模块分别记录 overnight gap 和盘中收益，不会把隔夜跳空当成 5 分钟波动去年化。

### 盘前 / 盘后时段

主站的 `tickTradableExtendedSession(phase)` 也会推进 `s.index` 和个股价格，并且执行 `processPendingOrders()` 与 `checkMarginAndLiquidate()`。因此在该函数中，`processPendingOrders()` 之后、`checkMarginAndLiquidate()` 之前也必须加入：

```js
processPendingOrders();
if(macroMarketBridge) macroMarketBridge.onMarketTick();
if(Number(s.sessionTicks)%4===0)rollCommunityPost();
checkMarginAndLiquidate();
```

核心按 `s.sessionTicks` 区分扩展时段 tick，防止因正常交易的 `s.dayTicks` 不变而错误地把整段盘后行情压成一个 tick。盘前/盘后标记跟随底层资产；但 `executeOrder()` 仍要求 `marketSessionInfo().continuous===true`，因此这版宏观面板只接受正常连续交易时段的主动市价单。保证金强平遵循主站逻辑：只要 `session.trading===true`，即使是集合竞价或扩展时段，也可使用当前合成报价；周末、隔夜关闭时则锁定并延期。周末期间不生成新的 ETF 价格，下一可交易时段由主站的隔夜 gap 传导更新。

## 5. 风险反馈的三个接线点

这些是有限幅度的反馈，不是第二套宏观价格引擎。核心的 `riskTransmission()` 是常数时间读取，不扫描全股票池。除盘口、参与者和个股波动外，还可在 `tickRegularSession()` 的宽基指数对数收益表达式中加入 `macroRisk.marketIndexDrift`（每 tick 上限约 -0.00044%），让高 VIX 对大盘风险偏好形成轻微、封顶的负反馈。

### 合成盘口：扩大点差、降低深度

在 `refreshSyntheticOrderBook(x,force)` 中，`makerPressure` 计算后、原有两个 multiplier 之前：

```js
const macroRisk=macroMarketBridge?macroMarketBridge.riskTransmission():null;
const macroSpreadMultiplier=macroRisk?macroRisk.spreadMultiplier:1;
const macroDepthMultiplier=macroRisk?macroRisk.depthMultiplier:1;
const spreadMultiplier=(session.extended?2.35:session.trading?(session.auction?1.35:1):4.5)
 *(1+Math.abs(makerPressure)*.12)*macroSpreadMultiplier;
const depthMultiplier=(session.extended?.24:session.trading?1:.015)*macroDepthMultiplier;
```

保留原来的 spread/depth clamp 和后续盘口五档计算。这样高 VIX 会放大报价差、减少可见深度，玩家大单的冲击会通过主站原有合成订单簿体现。

### 散户、机构和空头行为：复用现有参与者模型

在 `simulateMarketParticipants(x)` 中，`rumorPressure` 之后增加：

```js
const macroRisk=macroMarketBridge?macroMarketBridge.riskTransmission():null;
const macroRiskSignal=macroRisk?macroRisk.riskAppetiteSignal:0;
const macroRiskOff=Math.max(0,-macroRiskSignal);
```

将现有 retail signal 改为：

```js
const retailSignal=financeClamp(dayMove*2.1+(Number(x.marketFlowPressure)||0)*.27+
 valuationSignal*.14+vwapGap*.72+
 Math.max(-.12,Math.min(.12,(relativeVolume-1)*.045))-
 rumorPressure*.56+macroRiskSignal*.12,-1,1);
```

在原有 institutional signal 末尾、随机噪声之前加入 `+macroRiskSignal*.20`，保留原有 clamp：

```js
...-rumorPressure*.28+macroRiskSignal*.20+(Math.random()-.5)*.20,-1,1);
```

将空头开仓率中的原有部分：

```js
...+rumorPressure*.04+(Math.random()*.025)
```

改为：

```js
...+rumorPressure*.04+macroRiskOff*.035+(Math.random()*.025)
```

不要另行增加成交量；这些仍然是原有 tickVolume 中的买卖份额。高 VIX 通过现有 `marketFlowPressure`、`flowDrift`、`liquidityStress` 和价格路径间接反映，避免重复加 volume shock。

### 个股波动率：只放大原有个股随机波动

在 `tickRegularSession()` 的股票 forEach 内，将原有：

```js
const effectiveAnnualVolatility=financeClamp(
 (Number(x.dynamicAnnualVolatility)||Number(x.annualVolatility)||.25)*
 stockMarketPhaseVolatilityMultiplier(behavior.phase),.08,1.12);
```

改为：

```js
const macroRisk=macroMarketBridge?macroMarketBridge.riskTransmission():null;
const effectiveAnnualVolatility=financeClamp(
 (Number(x.dynamicAnnualVolatility)||Number(x.annualVolatility)||.25)*
 stockMarketPhaseVolatilityMultiplier(behavior.phase)*
 (macroRisk?macroRisk.volatilityMultiplier:1),.08,1.12);
```

`macroRisk` 使用上一 tick 的 VIX；本 tick 价格、指数和个股篮子完成后才调用 `onMarketTick()` 更新 VIX，风险反馈天然滞后一拍，避免同一 tick 自我递归。

## 6. 账户汇总 / 保证金 / 利息（必须一起接）

只接交易按钮是不够的。以下聚合函数必须同时扩展，否则账户净值和强平会漏掉指数、ETF 和债券。

### 空头负债与初始保证金

```js
function shortLiabilityTotal(){
  return s.stocks.reduce((sum,x)=>{
    const p=s.shortHold&&s.shortHold[x.id];
    return sum+(p&&p.q>0?p.q*x.price:0);
  },0) + (macroMarketBridge ? macroMarketBridge.shortLiability() : 0);
}
function requiredShortMargin(){
  return s.stocks.reduce((sum,x)=>{
    const p=s.shortHold&&s.shortHold[x.id];
    return sum+(p&&p.q>0?p.q*x.price*.5:0);
  },0) + (macroMarketBridge ? macroMarketBridge.shortMargin() : 0);
}
```

这是当前主站已核对的两个函数体，合并时只追加宏观资产项。

### 账户净值

在 `portfolioSnapshot()` 原有个股循环之后、计算 `marginDebt` 之前：

```js
if(macroMarketBridge){
  const macro = macroMarketBridge.portfolioContributions();
  longValue += macro.longValue;
  shortLiability += macro.shortLiability;
  leveragedLongValue += macro.leveragedLongValue;
}
```

`totalMarginDebt()` 已经按整个 `s.marginHold` 求和，因此宏观资产杠杆借款会自动计入，不应再重复加一次。现有 `maintenance` 根据汇总后的多头杠杆市值与空头负债计算即可。

### 强制平仓

在 `checkMarginAndLiquidate()` 的两个个股强平循环之后、计算 `lockedExposure` 之前：

```js
if(macroMarketBridge){
  closed.push(...macroMarketBridge.liquidateToMaintenance());
}
const lockedExposure=Object.keys(s.marginHold||{}).some(id=>{
  const h=s.hold[id],x=s.stocks.find(v=>String(v.id)===String(id));
  return h&&h.q>0&&isLocked(x);
})||
Object.keys(s.shortHold||{}).some(id=>{
  const h=s.shortHold[id],x=s.stocks.find(v=>String(v.id)===String(id));
  return h&&h.q>0&&isLocked(x);
})||
(macroMarketBridge&&macroMarketBridge.hasLockedExposure());
```

这里要**替换**原有的 `const lockedExposure=...` 声明，不要保留两个同名常量。

模块强平会更新 `s.cash`、`s.hold`、`s.shortHold`、`s.marginHold`，并写入 `s.trades`。主站 `chargeMarginInterest()` 已通过 `totalMarginDebt()` 和 `shortLiabilityTotal()` 计息；只要上面扩展空头负债，宏观空头利息也会计入，不需要第二个利息引擎。

### 持仓页、总浮盈与成交单位

主站 `render()` 当前的 `positions` 行和 `total` 未实现盈亏都只遍历 `s.stocks`。如果只扩展 `portfolioSnapshot()`，宏观资产虽然进入净值，却会漏出持仓表和总浮盈。必须补上：

1. 在 `render()` 的股票 PnL 循环之后，加：

```js
if(macroMarketBridge){
  macroMarketBridge.positionRows().forEach(p=>{ total += p.unrealizedPnl; });
}
```

2. 在 `render()` 生成完个股 `rows` 后、写入 `$('positions').innerHTML` 之前，把宏观多头和空头分别追加到同一张持仓表：

```js
if(macroMarketBridge){
  macroMarketBridge.positionRows().forEach(p=>{
    if(p.longQty>0){
      rows.push('<tr><td>'+p.name+' <span class="event-tag macro">指数 / ETF 多仓</span></td>'+
        '<td>'+p.longQty+' 份</td><td>'+fmt(p.longAvg)+'</td><td>'+fmt(p.price)+'</td>'+
        '<td>'+fmt(p.longValue)+'</td><td class="'+(p.longPnl>=0?'green':'red')+'">'+fmt(p.longPnl)+'</td>'+
        '<td><button class="btn position-sell" onclick="macroPositionAction(\''+p.id+'\',\'sell\')">卖出</button></td></tr>');
    }
    if(p.shortQty>0){
      rows.push('<tr><td>'+p.name+' <span class="event-tag major">指数 / ETF 空头</span></td>'+
        '<td>'+p.shortQty+' 份</td><td>'+fmt(p.shortAvg)+'</td><td>'+fmt(p.price)+'</td>'+
        '<td>'+fmt(p.shortLiability)+'</td><td class="'+(p.shortPnl>=0?'green':'red')+'">'+fmt(p.shortPnl)+'</td>'+
        '<td><button class="btn position-sell" onclick="macroPositionAction(\''+p.id+'\',\'cover\')">回补</button></td></tr>');
    }
  });
}
```

多头行读取 `longQty / longAvg / longValue / longPnl`；空头行读取 `shortQty / shortAvg / shortLiability / shortPnl`。

```js
function macroPositionAction(id,side){
  if(!macroMarketBridge) return;
  const p=macroMarketBridge.positionRows().find(v=>v.id===id);
  if(!p) return;
  const quantity=side==='sell'?p.longQty:p.shortQty;
  if(!(quantity>0)) return;
  const result=macroMarketBridge.executeOrder({instrumentId:id,side,quantity,leverage:1});
  if(!result.ok){ s.marginNotice=result.error; render(); return; }
  s.marginNotice='';
  save(true); render();
}
```

3. 主站成交记录将原来的 `t.q+' 股'` 改成 `t.q+' '+(t.unit||'股')`。宏观资产的订单与强平记录会写 `unit:'份'`，个股旧记录没有该字段时仍显示 `股`。

`macro-market-host-ui.js` 是已经单独实现的可嵌入面板：资产列表、走势图、交易台、宏观指标、收益率曲线、VIX 风险传导、行业轮动和宏观仓位都从同一个 adapter 读取；订单执行通过 `executeOrder()` 进入主站账本。它不依赖独立演示页的临时状态。

## 7. 新闻和事件如何联动

- 历史事件、宏观随机事件、央行决策仍由主站原有事件系统触发。
- 这些事件改变 `s.economy`、`s.index`、`s.stocks` 或 `s.globalCrisis` 后，宏观市场模块自动读取结果。
- 宽基 ETF 跟随 `s.index` 的收益率，不再重复对 ETF 单独抽事件涨跌幅。
- 行业 ETF 从行业内个股市值加权收益生成；主站行业轮动对个股的影响已经通过参与者信号与股价引擎发生，所以行业 ETF 只反映结果，不再额外乘一次轮动因子。
- 债券收益率曲线从现有政策利率、通胀、增长、财政/信用风险计算；债券价格通过久期、凸性和持有收益变动。
- VIX 从指数盘中实际收益、隔夜跳空、信用利差、银行压力、市场信心、供应链压力和危机严重程度得到；VIX 再通过有限反馈影响盘口、市场参与者和个股波动率。
- 能源和供应链事件通过主站现有行业、经营账本和宏观变量传导；能源 ETF 跟随能源股票篮子，不另造一个和股票价格冲突的能源指数。

## 8. 合并前必须通过的测试

核心自测位于 `MacroMarketCore.createAdapter(...).selfTest()`。当前 27 项检查覆盖：
- 主站连续交易 session 状态兼容；
- 宽基跟踪主站指数；
- 行业 ETF 跟踪个股篮子；
- 不反向修改主站股票和指数价格；
- 国债初始化无假跳价、利率变化正确反映到债券；
- 共享现金、持仓、杠杆与空头账本；
- 行业轮动只读；
- VIX 风险反馈有界；
- 宏观资产强平；
- tick/close 幂等；
- 隔夜 gap 与盘中波动分开；
- 盘前/盘后报价跟随底层行情、主动交易仍受连续交易阶段限制、扩展时段保证金强平可执行；
- 被收购、清算或破产重组冻结的证券从行业 ETF 成分篮子中剔除，不制造虚假负收益；空篮子自动停用，新行业自动生成。
- 熔断期间不更新行情；
- 证券池同步只在 universe 变化时扫描一次；新 IPO / 新行业会自动生成对应 ETF，行业代码使用固定映射或哈希后缀以避免 ticker 冲突。

**仍需在接线后的主站完整页面上做浏览器回归测试：** 买卖/做空/回补、账户净值、可用现金、短仓保证金、杠杆债务、强平、休市/盘前/盘后、周末、历史事件和存档恢复。单测通过不等于已证明真实主站集成零 bug。

## 9. 可复核的一次性补丁应用器

`apply-macro-market-patch.js` 接受完整的主站 HTML 字符串，执行所有锚点唯一性校验，返回一个已接线的 HTML 字符串。任一锚点缺失或重复都会抛错，不会返回半成品；已打过补丁的 HTML 会被拒绝，防止重复插入。它不会访问文件系统、自动提交或部署。当前补丁应用器已对本分支起点的正式 `main/index.html`（`main` 最新提交 `7c89e49568e7d077b80afa33c49eaab9f467fc62`，`index.html` blob SHA `cbc700b049ff32770c6c900d6450ff0fcbe4893f`）执行 dry-run，完整输出约 1.72 MB，内联脚本语法解析通过；预览结果没有写回根目录文件。

调用方式（在本地取得完整 `index.html` 文本后）：

```js
const patchedHtml = MacroMarketPatch.apply(indexHtml);
// 先保存为独立测试副本，完成浏览器回归后再决定是否替换主站。
```
