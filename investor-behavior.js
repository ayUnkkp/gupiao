(function (root) {
  'use strict';

  const VERSION = '1.9.0';

  function clamp(value, min, max) {
    const n = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
  }

  // Correlated risk inputs should reinforce one another, but not count as
  // several fully independent shocks. The strongest signal leads; the rest
  // add a smaller marginal contribution. Opposing signed signals still offset.
  function combineRiskSignals(values, secondaryWeight = 0.32) {
    const signals = (Array.isArray(values) ? values : [])
      .map(value => Math.max(0, Number(value) || 0))
      .filter(value => value > 0);
    if (!signals.length) return 0;
    const peak = Math.max(...signals);
    const total = signals.reduce((sum, value) => sum + value, 0);
    return peak + (total - peak) * clamp(secondaryWeight, 0, 1);
  }

  function combineSignedSignals(values, secondaryWeight = 0.40) {
    const signals = (Array.isArray(values) ? values : [])
      .map(value => Number.isFinite(Number(value)) ? Number(value) : 0);
    const positive = signals.filter(value => value > 0);
    const negative = signals.filter(value => value < 0).map(value => -value);
    return combineRiskSignals(positive, secondaryWeight) -
      combineRiskSignals(negative, secondaryWeight);
  }

  function finite(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  // Capital that exits during defaults can re-enter as liquidity and confidence normalize.
  // Rates are per quote; 273 regular-session quotes represent one trading day.
  function evolveRetailCapitalExit(retail, leverageExposure, marginStress, panicTarget, stabilitySignal, recoverySignal, context) {
    const leverage = clamp(leverageExposure, 0.08, 0.38);
    const inputs = context || {};
    // Count new deterioration, not the same elevated margin-stress reading on
    // every quote. Repeating an absolute stress charge made capital keep exiting
    // long after the original liquidation wave had already happened.
    const priorExitStress = clamp(finite(retail.lastCapitalExitMarginStress, marginStress), 0, 1.5);
    const worseningStress = Math.max(0, marginStress - priorExitStress);
    retail.lastCapitalExitMarginStress = marginStress;
    const defaultIncrement = worseningStress * leverage * 0.18;
    retail.capitalExitRatio = clamp(finite(retail.capitalExitRatio, 0) + defaultIncrement, 0, 0.72);

    // In a deep but fundamentally supported drawdown, value-oriented liquidity
    // can return before every panic and margin metric has normalized. The tape
    // must at least stop behaving like an active free-fall.
    const valueRecovery = Number(inputs.drawdown) <= -0.35 &&
      Number(inputs.valuationSignal) >= 0.18 &&
      Number(inputs.qualitySignal) >= -0.10 &&
      Number(inputs.cashFlowSignal) >= -0.25 &&
      Number(inputs.dayMove) > -0.045 &&
      Number(inputs.weekMove) > -0.20 &&
      Number(inputs.liquidityStress) < 1.25 &&
      Number(inputs.macroRiskSignal) > -0.85 &&
      stabilitySignal >= 0.18;
    const stableConditions = marginStress < 0.35 && panicTarget < 0.20 && stabilitySignal >= 0.45;
    const reentrySignal = clamp(Math.max(
      recoverySignal,
      stabilitySignal * 0.70,
      valueRecovery ? 0.30 : 0
    ), 0, 1);
    const reentryEligible = stableConditions || valueRecovery;
    retail.capitalReentryStableTicks = reentryEligible
      ? Math.min(273 * 30, Math.max(0, Math.floor(finite(retail.capitalReentryStableTicks, 0))) + 1)
      : 0;
    const requiredTicks = stableConditions ? 273 * 2 : 273;
    if (reentryEligible && retail.capitalReentryStableTicks >= requiredTicks) {
      const recoveryPace = stableConditions ? 1 : 0.65;
      retail.capitalExitRatio = Math.max(
        0,
        retail.capitalExitRatio - recoveryPace * (0.000009 + reentrySignal * 0.000045)
      );
    }
    retail.capitalReentryMode = stableConditions ? 'stable' : valueRecovery ? 'value-support' : 'none';
    return retail.capitalExitRatio;
  }

  function ensureState(stock) {
    const price = Math.max(0.01, finite(stock.price, 1));
    let state = stock.investorBehavior;
    if (!state || typeof state !== 'object') {
      state = {
        version: VERSION,
        lastDay: Math.max(1, finite(stock.day, 1)),
        retail: {
          sentiment: 0,
          fomo: 0,
          panic: 0,
          herding: 0,
          referencePeak: price,
          leverageExposure: 0.24,
          marginStress: 0,
          capitalExitRatio: 0,
          lastDistressNewsDay: 0
        },
        institutions: {
          trendChasing: 0,
          herding: 0,
          careerRisk: 0,
          fundamentalBelief: 0,
          redemptionPressure: 0
        },
        pricing: { sentimentPremium: 0 }
      };
      stock.investorBehavior = state;
    }
    // Upgrade old saved simulations in place so existing sentiment, leverage
    // and margin-stress history is preserved across this model revision.
    state.version = VERSION;
    const retail = state.retail || (state.retail = {});
    const institutions = state.institutions || (state.institutions = {});
    const pricing = state.pricing || (state.pricing = {});
    [
      ['sentiment', 0], ['fomo', 0], ['panic', 0], ['herding', 0],
      ['referencePeak', price], ['leverageExposure', 0.24], ['marginStress', 0],
      ['capitalExitRatio', 0], ['capitalReentryStableTicks', 0], ['lastDistressNewsDay', 0],
      ['lastCapitalExitMarginStress', finite(retail.marginStress, 0)]
    ].forEach(([key, fallback]) => { retail[key] = finite(retail[key], fallback); });
    [
      ['trendChasing', 0], ['herding', 0], ['careerRisk', 0],
      ['fundamentalBelief', 0], ['redemptionPressure', 0]
    ].forEach(([key, fallback]) => { institutions[key] = finite(institutions[key], fallback); });
    pricing.sentimentPremium = clamp(finite(pricing.sentimentPremium, 0), -0.20, 0.20);
    state.lastDay = Math.max(1, finite(state.lastDay, 1));
    return state;
  }

  function process(stock, input) {
    const o = input || {};
    const state = ensureState(stock);
    const retail = state.retail;
    const institutions = state.institutions;
    const pricing = state.pricing;
    const day = Math.max(1, Math.floor(finite(o.day, state.lastDay)));
    const price = Math.max(0.01, finite(o.price, stock.price));
    const dayMove = clamp(o.dayMove, -0.8, 1.5);
    const weekMove = clamp(o.weekMove, -0.95, 4);
    const relativeVolume = clamp(o.relativeVolume, 0, 12);
    const rumorPressure = clamp(o.rumorPressure, 0, 1);
    const liquidityStress = clamp(o.liquidityStress, 0, 2.2);
    const macroRiskSignal = clamp(o.macroRiskSignal, -1, 1);
    const marketFlowPressure = clamp(o.marketFlowPressure, -1, 1);
    const retailLongShares = Math.max(0, finite(stock.retailLongShares, 0));
    const tickVolume = Math.max(1, finite(o.tickVolume, 1));
    const annualVolatility = clamp(o.annualVolatility, 0.08, 1.2);
    const borrowRate = clamp(o.borrowRate, 0.05, 0.30);
    const valuationSignal = clamp(o.valuationSignal, -1.2, 1.2);
    const qualitySignal = clamp(o.qualitySignal, -1, 1);
    const cashFlowSignal = clamp(o.cashFlowSignal, -0.8, 0.8);
    const institutionalSignal = clamp(o.institutionalSignal, -1, 1);
    const retailSignal = clamp(o.retailSignal, -1, 1);
    const sessionProgress = clamp(o.sessionProgress, 0, 1);

    // Keep a slowly decaying reference high: investors anchor to recent prices,
    // not to a perfectly rational estimate of intrinsic value.
    if (day !== state.lastDay) {
      retail.referencePeak = Math.max(price, retail.referencePeak * 0.992);
      state.lastDay = day;
    }
    retail.referencePeak = Math.max(price, retail.referencePeak);
    const drawdown = clamp(price / Math.max(0.01, retail.referencePeak) - 1, -0.85, 0);
    // A large historical drawdown remains part of investor memory, but it
    // must not be interpreted as fresh panic when the tape has stabilized.
    const stabilitySignal = clamp(
      Math.max(0, 1 - Math.abs(dayMove) / 0.012) * 0.25 +
      Math.max(0, 1 - Math.abs(weekMove) / 0.06) * 0.23 +
      Math.max(0, 1 - Math.abs(marketFlowPressure) / 0.55) * 0.18 +
      Math.max(0, 1 - Math.abs(retailSignal) / 0.65) * 0.14 +
      Math.max(0, 1 - liquidityStress / 1.6) * 0.12 +
      Math.max(0, 1 - relativeVolume / 2.5) * 0.08,
      0, 1
    );
    const recoverySignal = clamp(
      Math.max(
        Math.max(0, dayMove - 0.002) * 8 +
        Math.max(0, weekMove + 0.03) * 1.25 +
        Math.max(0, marketFlowPressure) * 0.30 +
        Math.max(0, retailSignal) * 0.18,
        stabilitySignal * 0.52
      ),
      0, 1
    );
    // Prior losses remain in memory, but stable recent tape must not count as fresh panic.
    const staleDrawdownWeight = 1 - stabilitySignal;

    // Retail: FOMO, panic, social proof and loss aversion are deliberately asymmetric.
    const fomoTarget = clamp(
      Math.max(0, dayMove - 0.004) * 10 +
      Math.max(0, weekMove - 0.025) * 1.45 +
      Math.max(0, relativeVolume - 1) * 0.075 +
      Math.max(0, retailSignal) * 0.24,
      0, 1.5
    );
    const panicTarget = clamp(combineRiskSignals([
      Math.max(0, -dayMove - 0.008) * 15,
      Math.max(0, -weekMove - 0.025) * 1.85,
      Math.max(0, -drawdown - 0.10) * 1.15 * (1 - recoverySignal * 0.55) * staleDrawdownWeight,
      rumorPressure * 0.32,
      liquidityStress * 0.13,
      Math.max(0, -macroRiskSignal) * 0.22
    ], 0.32), 0, 1.8);
    const herdTarget = clamp(
      marketFlowPressure * 0.76 +
      clamp(retailSignal, -1, 1) * 0.20 +
      clamp((relativeVolume - 1) * 0.10, -0.18, 0.28),
      -1, 1
    );
    retail.fomo = clamp(retail.fomo * 0.96 + fomoTarget * 0.04, 0, 1.5);
    const panicDecay = recoverySignal >= 0.30 ? 0.94 : 0.975;
    retail.panic = clamp(retail.panic * panicDecay + panicTarget * (1 - panicDecay), 0, 1.8);
    retail.herding = clamp(retail.herding * 0.96 + herdTarget * 0.04, -1, 1);
    retail.sentiment = clamp(retail.sentiment * 0.97 + (retailSignal + retail.herding * 0.35) * 0.03, -1, 1);

    // Disposition effect: some retail traders take profits early but hold modest
    // losers too long; a deep drawdown eventually overwhelms that reluctance.
    const dispositionBias = dayMove > 0.035
      ? -0.075
      : (drawdown < -0.035 && drawdown > -0.20 && retail.panic < 0.45 ? 0.065 : 0);
    const retailSignalDelta = clamp(
      retail.fomo * 0.15 -
      retail.panic * 0.22 +
      retail.herding * 0.10 +
      dispositionBias * 0.55,
      -0.34, 0.28
    );

    // A simplified leveraged-retail cohort: leverage expands in calm, rising
    // markets and contracts through margin calls, forced selling and defaults.
    const leverageBuild = Math.max(0, dayMove) * 0.00055 +
      Math.max(0, macroRiskSignal) * 0.000012;
    const leverageDecay = Math.max(0, -dayMove) * 0.0018 +
      Math.max(0, annualVolatility - 0.30) * 0.00006;
    retail.leverageExposure = clamp(
      retail.leverageExposure + leverageBuild - leverageDecay,
      0.08, 0.38
    );
    // Do not suppress margin pressure during a live crash; stability only
    // discounts stale drawdown memory after the tape has actually calmed.
    const drawdownStress = Math.max(0, -drawdown - 0.12) * 3.25 *
      staleDrawdownWeight;
    const intradayShockStress = Math.max(0, -dayMove - 0.025) * 4.2;
    const fundingStress = Math.max(0, borrowRate - 0.08) * 1.7;
    const volatilityStress = Math.max(0, annualVolatility - 0.34) * 0.75 *
      (1 - stabilitySignal * 0.35);
    // Margin pressure blends overlapping drawdown, volatility and panic signals.
    // Severe shocks still dominate; correlated indicators add a smaller increment.
    const marginStressTarget = clamp(combineRiskSignals([
      drawdownStress,
      intradayShockStress,
      fundingStress,
      volatilityStress,
      retail.panic * 0.20,
      liquidityStress * 0.10
    ], 0.30), 0, 1.5);
    const marginStressDecay = recoverySignal >= 0.35 ? 0.975 : 0.985;
    retail.marginStress = clamp(
      retail.marginStress * marginStressDecay + marginStressTarget * (1 - marginStressDecay),
      0, 1.5
    );

    const marginCallIntensity = clamp((retail.marginStress - 0.28) / 0.85, 0, 1);
    const forcedSellDemand = retailLongShares *
      retail.leverageExposure *
      marginCallIntensity *
      (0.00032 + retail.panic * 0.00028);
    const forcedRetailSellShares = Math.min(forcedSellDemand, tickVolume * 0.18);

    // Defaults accumulate over many quotes; recovered liquidity and confidence
    // allow a gradual return of market participation instead of a near-permanent exit.
    evolveRetailCapitalExit(
      retail, retail.leverageExposure, retail.marginStress,
      panicTarget, stabilitySignal, recoverySignal,
      {
        drawdown, valuationSignal, qualitySignal, cashFlowSignal,
        dayMove, weekMove, liquidityStress, macroRiskSignal
      }
    );
    const retailParticipationMultiplier = clamp(
      1 - retail.capitalExitRatio * 0.55,
      0.58, 1
    );

    // Institutions are not perfect optimizers either: benchmark pressure,
    // crowded positioning and career-risk/redemption flows create herding.
    const trendTarget = clamp(combineSignedSignals([
      dayMove * 2.2,
      weekMove * 0.36,
      marketFlowPressure * 0.28,
      Math.max(0, relativeVolume - 1) * 0.035
    ], 0.40), -1, 1);
    const careerRiskTarget = clamp(combineRiskSignals([
      Math.max(0, -dayMove - 0.012) * 7,
      Math.max(0, -weekMove - 0.04) * 0.75,
      Math.max(0, -macroRiskSignal) * 0.50,
      liquidityStress * 0.10
    ], 0.32) * (1 - recoverySignal * 0.45), 0, 1.3);
    const redemptionTarget = clamp(combineRiskSignals([
      Math.max(0, -weekMove - 0.06) * 1.5,
      Math.max(0, -macroRiskSignal) * 0.30,
      Math.max(0, -marketFlowPressure) * 0.18
    ], 0.32) * (1 - recoverySignal * 0.55), 0, 1);
    const slowFundamentalTarget = clamp(
      valuationSignal * 0.44 + qualitySignal * 0.30 + cashFlowSignal * 0.26,
      -1, 1
    );
    institutions.trendChasing = clamp(
      institutions.trendChasing * 0.975 + trendTarget * 0.025,
      -1, 1
    );
    institutions.herding = clamp(
      institutions.herding * 0.975 + marketFlowPressure * 0.025,
      -1, 1
    );
    const careerRiskDecay = recoverySignal >= 0.30 ? 0.97 : 0.985;
    institutions.careerRisk = clamp(
      institutions.careerRisk * careerRiskDecay + careerRiskTarget * (1 - careerRiskDecay),
      0, 1.3
    );
    const redemptionDecay = recoverySignal >= 0.30 ? 0.975 : 0.99;
    institutions.redemptionPressure = clamp(
      institutions.redemptionPressure * redemptionDecay + redemptionTarget * (1 - redemptionDecay),
      0, 1
    );
    institutions.fundamentalBelief = clamp(
      institutions.fundamentalBelief * 0.99 + slowFundamentalTarget * 0.01,
      -1, 1
    );

    // A separate market-pricing premium captures willingness to pay (or the
    // discount demanded) as sentiment, crowded positioning and risk appetite
    // evolve. It never rewrites the company's fundamental target price.
    const volatilityRisk = Math.max(0, annualVolatility - 0.24);
    const sentimentPremiumTarget = clamp(
      retail.fomo * 0.105 -
      retail.panic * 0.125 +
      retail.herding * 0.045 +
      institutions.trendChasing * 0.075 +
      institutions.herding * 0.035 -
      institutions.careerRisk * 0.045 -
      institutions.redemptionPressure * 0.040 +
      macroRiskSignal * 0.045 -
      liquidityStress * 0.022 -
      volatilityRisk * 0.055,
      -0.20, 0.20
    );
    // Slow adjustment prevents a single quote or headline from repricing the
    // whole company. The hard band limits runaway sentiment-driven multiples.
    // In calm conditions stale sentiment should mean-revert; during active
    // repricing the premium adapts more slowly to avoid overreacting to one quote.
    const premiumGap = Math.abs(pricing.sentimentPremium - sentimentPremiumTarget);
    const calmMarket =
      Math.abs(dayMove) < 0.003 &&
      Math.abs(weekMove) < 0.01 &&
      relativeVolume < 1.5 &&
      Math.abs(marketFlowPressure) < 0.12 &&
      Math.abs(retailSignal) < 0.15 &&
      Math.abs(institutionalSignal) < 0.15 &&
      Math.abs(macroRiskSignal) < 0.15 &&
      liquidityStress < 0.25;
    const premiumStep = premiumGap > 0.015 &&
      (calmMarket || Math.abs(sentimentPremiumTarget) < Math.max(0.015, Math.abs(pricing.sentimentPremium) * 0.35))
      ? 0.035
      : 0.005;
    pricing.sentimentPremium = clamp(
      pricing.sentimentPremium * (1 - premiumStep) + sentimentPremiumTarget * premiumStep,
      -0.20, 0.20
    );
    const valuationDiscipline = clamp(
      valuationSignal - pricing.sentimentPremium * 1.10,
      -1.2, 1.2
    );

    const institutionalSignalDelta = clamp(
      institutions.trendChasing * 0.10 +
      institutions.herding * 0.08 -
      institutions.careerRisk * 0.10 -
      institutions.redemptionPressure * 0.07 +
      (institutions.fundamentalBelief - slowFundamentalTarget) * 0.05 +
      valuationDiscipline * 0.05,
      -0.28, 0.25
    );

    const distressed = retail.marginStress > 0.72 && forcedRetailSellShares > tickVolume * 0.0035;
    const distressNews = distressed &&
      day !== retail.lastDistressNewsDay &&
      retail.capitalExitRatio > 0.025;
    if (distressNews) retail.lastDistressNewsDay = day;

    return {
      retailSignalDelta,
      institutionalSignalDelta,
      recoverySignal,
      stabilitySignal,
      retailBuyMultiplier: clamp((1 + retail.fomo * 0.12 + Math.max(0, retail.herding) * 0.06) * retailParticipationMultiplier, 0.65, 1.28),
      retailSellMultiplier: clamp((1 + retail.panic * 0.14 + Math.max(0, -retail.herding) * 0.08) * retailParticipationMultiplier, 0.65, 1.35),
      forcedRetailSellShares,
      retailParticipationMultiplier,
      marketSentimentPremium: pricing.sentimentPremium,
      valuationDiscipline,
      retailFomo: retail.fomo,
      retailPanic: retail.panic,
      retailHerding: retail.herding,
      retailMarginStress: retail.marginStress,
      retailCapitalExitRatio: retail.capitalExitRatio,
      retailCapitalReentryMode: retail.capitalReentryMode || 'none',
      distressNews,
      institutionalTrendChasing: institutions.trendChasing,
      institutionalCareerRisk: institutions.careerRisk,
      institutionalHerding: institutions.herding,
      institutionalRedemptionPressure: institutions.redemptionPressure,
      sessionProgress,
      institutionalBuyMultiplier: clamp(
        (1 + Math.max(0, institutions.trendChasing) * 0.10) *
        (1 - Math.max(0, pricing.sentimentPremium) * 0.24 + Math.max(0, -pricing.sentimentPremium) * 0.12),
        0.90, 1.15
      ),
      institutionalSellMultiplier: clamp(
        (1 + institutions.careerRisk * 0.15 + Math.max(0, -institutions.herding) * 0.09) *
        (1 + Math.max(0, pricing.sentimentPremium) * 0.28 - Math.max(0, -pricing.sentimentPremium) * 0.08),
        0.90, 1.30
      )
    };
  }


  // Portfolio cohorts give each simulated investor group its own cost basis,
  // holding history, cash reserve and risk/strategy response. They are cohorts,
  // not fictitious named accounts or individual player accounts.
  const COHORT_PROFILES = {
    retail: [
      { id: 'passive', weight: 0.22, turnover: 0.20, cashReserve: 0.16, inflow: 0.000055, low: 0.975, high: 1.025 },
      { id: 'value', weight: 0.18, turnover: 0.32, cashReserve: 0.18, inflow: 0.000035, low: 0.940, high: 1.010 },
      { id: 'momentum', weight: 0.16, turnover: 0.50, cashReserve: 0.12, inflow: 0.000020, low: 0.985, high: 1.060 },
      { id: 'swing', weight: 0.16, turnover: 0.54, cashReserve: 0.14, inflow: 0.000010, low: 0.965, high: 1.045 },
      { id: 'bagholder', weight: 0.18, turnover: 0.25, cashReserve: 0.10, inflow: 0.000012, low: 1.025, high: 1.105 },
      { id: 'leveraged', weight: 0.10, turnover: 0.50, cashReserve: 0.055, inflow: 0.000000, low: 1.005, high: 1.075 }
    ],
    institutions: [
      { id: 'index', weight: 0.30, turnover: 0.12, cashReserve: 0.20, inflow: 0.000045, low: 0.970, high: 1.035 },
      { id: 'fundamental', weight: 0.28, turnover: 0.24, cashReserve: 0.18, inflow: 0.000030, low: 0.940, high: 1.025 },
      { id: 'momentum', weight: 0.20, turnover: 0.40, cashReserve: 0.14, inflow: 0.000015, low: 0.985, high: 1.060 },
      { id: 'risk', weight: 0.22, turnover: 0.38, cashReserve: 0.22, inflow: 0.000010, low: 0.980, high: 1.065 }
    ]
  };

  function ensurePortfolioCohorts(stock) {
    const price = Math.max(0.01, finite(stock.price, 1));
    let state = stock.marketParticipantCohorts;
    if (!state || typeof state !== 'object' || Number(state.version) !== 1) {
      const seedGroup = (kind, totalShares) => COHORT_PROFILES[kind].map(spec => {
        const shares = Math.max(0, totalShares * spec.weight);
        const costMultiplier = spec.low + Math.random() * (spec.high - spec.low);
        const avgCost = Math.max(0.01, price * costMultiplier);
        return {
          id: spec.id,
          weight: spec.weight,
          turnover: spec.turnover,
          inflow: spec.inflow,
          shares,
          avgCost,
          cash: shares * avgCost * spec.cashReserve,
          realizedPnl: 0,
          holdingDays: 0,
          underwaterDays: 0,
          lastDay: Math.max(1, finite(stock.day, 1))
        };
      });
      state = {
        version: 1,
        retail: seedGroup('retail', Math.max(0, finite(stock.retailLongShares, 0))),
        institutions: seedGroup('institutions', Math.max(0, finite(stock.institutionalLongShares, 0)))
      };
      stock.marketParticipantCohorts = state;
    }
    ['retail', 'institutions'].forEach(kind => {
      if (!Array.isArray(state[kind])) state[kind] = [];
      state[kind].forEach(cohort => {
        cohort.shares = Math.max(0, finite(cohort.shares, 0));
        cohort.avgCost = Math.max(0.01, finite(cohort.avgCost, price));
        cohort.cash = Math.max(0, finite(cohort.cash, 0));
        cohort.realizedPnl = finite(cohort.realizedPnl, 0);
        cohort.holdingDays = Math.max(0, finite(cohort.holdingDays, 0));
        cohort.underwaterDays = Math.max(0, finite(cohort.underwaterDays, 0));
        cohort.lastDay = Math.max(1, finite(cohort.lastDay, finite(stock.day, 1)));
      });
    });
    return state;
  }

  function summarizeCohorts(rows, price) {
    let shares = 0, costValue = 0, underwaterShares = 0, unrealizedPnl = 0;
    rows.forEach(cohort => {
      const quantity = Math.max(0, finite(cohort.shares, 0));
      const basis = Math.max(0.01, finite(cohort.avgCost, price));
      shares += quantity;
      costValue += quantity * basis;
      unrealizedPnl += quantity * (price - basis);
      if (quantity > 0 && price < basis * 0.99) underwaterShares += quantity;
    });
    return {
      shares,
      averageCost: shares > 0 ? costValue / shares : 0,
      underwaterShares,
      underwaterPct: shares > 0 ? underwaterShares / shares : 0,
      unrealizedReturn: costValue > 0 ? unrealizedPnl / costValue : 0,
      unrealizedPnl
    };
  }

  function tradeCohorts(stock, input) {
    const o = input || {};
    const price = Math.max(0.01, finite(o.price, stock.price));
    const tickVolume = Math.max(1, finite(o.tickVolume, 1));
    const day = Math.max(1, Math.floor(finite(o.day, stock.day || 1)));
    const dayMove = clamp(o.dayMove, -0.8, 1.5);
    const weekMove = clamp(o.weekMove, -0.95, 4);
    const valuation = clamp(o.valuationSignal, -1.2, 1.2);
    const quality = clamp(o.qualitySignal, -1, 1);
    const cashFlow = clamp(o.cashFlowSignal, -0.8, 0.8);
    const macro = clamp(o.macroRiskSignal, -1, 1);
    const liquidity = clamp(o.liquidityStress, 0, 2.2);
    const marketFlow = clamp(o.marketFlowPressure, -1, 1);
    const retailSignal = clamp(o.retailSignal, -1, 1);
    const institutionalSignal = clamp(o.institutionalSignal, -1, 1);
    const retailPanic = clamp(o.retailPanic, 0, 1.8);
    const retailMarginStress = clamp(o.retailMarginStress, 0, 1.5);
    const redemption = clamp(o.institutionalRedemptionPressure, 0, 1);
    const forcedRetailSell = Math.max(0, finite(o.forcedRetailSellShares, 0));
    const retailCapitalExitRatio = clamp(o.retailCapitalExitRatio, 0, 0.72);
    const retailBuyMultiplier = clamp(o.retailBuyMultiplier, 0.65, 1.28);
    const retailSellMultiplier = clamp(o.retailSellMultiplier, 0.65, 1.35);
    const institutionalBuyMultiplier = clamp(o.institutionalBuyMultiplier, 0.90, 1.15);
    const institutionalSellMultiplier = clamp(o.institutionalSellMultiplier, 0.90, 1.30);
    const floatShares = Math.max(1, finite(o.floatShares, stock.freeFloatShares || stock.sharesOutstanding || 1));
    const state = ensurePortfolioCohorts(stock);
    const initialRetail = state.retail.reduce((sum, cohort) => sum + cohort.shares, 0);
    const initialInstitutions = state.institutions.reduce((sum, cohort) => sum + cohort.shares, 0);
    let currentTotalLong = initialRetail + initialInstitutions;
    const shortMomentum = clamp(dayMove / 0.025, -1, 1);
    const mediumMomentum = clamp(weekMove / 0.12, -1, 1);
    // A very large drawdown is not, by itself, a fresh sell signal for every
    // holder. Defensive/value cohorts should often sit tight or add when the
    // business case remains intact; momentum, stop-loss and forced sellers
    // retain their own exit paths below.
    const retailMemory = stock.investorBehavior && stock.investorBehavior.retail || {};
    const referencePeak = Math.max(price, finite(retailMemory.referencePeak, price));
    const referenceDrawdown = price / referencePeak - 1;
    // A crash remains a deep drawdown for weeks after the one-week return window
    // has rolled forward. Keep defensive/value cohorts aware of that price memory.
    const deepDrawdown = weekMove <= -0.50 || referenceDrawdown <= -0.35;
    const fundamentalsNotBroken = valuation > -0.25 && quality > -0.20 && cashFlow > -0.20;
    // Elevated retail margin stress should keep leveraged sellers active, but it
    // must not suppress all passive, value and fundamental buyers at the same time.
    const defensiveDeepDrawdown = deepDrawdown && fundamentalsNotBroken &&
      liquidity < 1.25 && redemption < 0.85;
    let retailBuys = 0, retailSells = 0, institutionalBuys = 0, institutionalSells = 0;

    const tradeGroup = (rows, kind) => {
      rows.forEach(cohort => {
        const profile = COHORT_PROFILES[kind].find(item => item.id === cohort.id);
        if (!profile) return;
        const sharesBefore = cohort.shares;
        const basis = Math.max(0.01, cohort.avgCost || price);
        const unrealizedReturn = price / basis - 1;
        const wasUnderwater = unrealizedReturn < -0.01;

        if (cohort.lastDay !== day) {
          if (sharesBefore > 0) {
            cohort.holdingDays += Math.max(1, day - cohort.lastDay);
            cohort.underwaterDays = wasUnderwater
              ? cohort.underwaterDays + Math.max(1, day - cohort.lastDay)
              : 0;
          }
          const netAssetValue = sharesBefore * price + cohort.cash;
          const riskAdjustedInflow = Math.max(0.15, 1 + macro * 0.45);
          cohort.cash += netAssetValue * profile.inflow * riskAdjustedInflow;
          if (kind === 'institutions' && redemption > 0) {
            cohort.cash = Math.max(0, cohort.cash - netAssetValue * redemption * (cohort.id === 'risk' ? 0.0018 : 0.00045));
          }
          cohort.lastDay = day;
        }

        let score = 0;
        if (kind === 'retail') {
          if (cohort.id === 'passive') {
            score = quality * 0.28 + cashFlow * 0.20 + valuation * 0.18 + macro * 0.10 - liquidity * 0.08 + retailSignal * 0.08;
          } else if (cohort.id === 'value') {
            score = valuation * 0.58 + quality * 0.24 + cashFlow * 0.18 + Math.max(0, -mediumMomentum) * quality * 0.10;
          } else if (cohort.id === 'momentum') {
            score = shortMomentum * 0.45 + mediumMomentum * 0.43 + retailSignal * 0.12;
          } else if (cohort.id === 'swing') {
            score = -shortMomentum * 0.26 - mediumMomentum * 0.24 + valuation * 0.30 + retailSignal * 0.08;
          } else if (cohort.id === 'bagholder') {
            score = retailSignal * 0.22 + valuation * 0.30 + quality * 0.18 + cashFlow * 0.12;
            if (unrealizedReturn < -0.025 && unrealizedReturn > -0.35) score += 0.12;
            if (unrealizedReturn > 0.04) score -= 0.16;
          } else if (cohort.id === 'leveraged') {
            score = shortMomentum * 0.42 + mediumMomentum * 0.24 + retailSignal * 0.16 - liquidity * 0.24 - retailMarginStress * 0.34;
          }
        } else {
          if (cohort.id === 'index') {
            score = macro * 0.16 + institutionalSignal * 0.20 + quality * 0.10 + marketFlow * 0.08;
          } else if (cohort.id === 'fundamental') {
            score = valuation * 0.62 + quality * 0.24 + cashFlow * 0.20;
          } else if (cohort.id === 'momentum') {
            score = shortMomentum * 0.28 + mediumMomentum * 0.48 + institutionalSignal * 0.24;
          } else if (cohort.id === 'risk') {
            score = macro * 0.42 + institutionalSignal * 0.12 - liquidity * 0.24 - redemption * 0.34 - Math.max(0, -marketFlow) * 0.12;
          }
        }

        // Every cohort receives a different small order-flow disturbance each quote.
        score = clamp(score + (Math.random() - 0.5) * 0.22, -1, 1);
        let buyMultiplier = 1;
        let sellMultiplier = 1;
        if (kind === 'retail') {
          if (cohort.id === 'passive') sellMultiplier = 0.34;
          if (cohort.id === 'bagholder') {
            if (unrealizedReturn < -0.025 && unrealizedReturn > -0.35) {
              sellMultiplier *= 0.42;
              buyMultiplier *= 1 + clamp(-unrealizedReturn * 0.45, 0, 0.16);
            }
            if (unrealizedReturn <= -0.35 && (retailPanic > 0.75 || liquidity > 1.1)) sellMultiplier *= 1.45;
            if (cohort.underwaterDays >= 5 && unrealizedReturn > -0.025 && unrealizedReturn < 0.055) sellMultiplier *= 1.35;
          }
          if (cohort.id === 'swing') {
            if (unrealizedReturn > 0.08) sellMultiplier *= 1.45;
            if (unrealizedReturn < -0.12) sellMultiplier *= 1.35;
          }
          if (cohort.id === 'momentum' && mediumMomentum < -0.12) sellMultiplier *= 1.25;
          if (cohort.id === 'leveraged') {
            sellMultiplier *= 1 + retailMarginStress * 0.75 + Math.max(0, -unrealizedReturn - 0.08) * 1.4;
          }
        } else {
          if (cohort.id === 'index') sellMultiplier = 0.38;
          if (cohort.id === 'fundamental' && valuation > 0.25) sellMultiplier *= 0.72;
          if (cohort.id === 'risk') sellMultiplier *= 1 + redemption * 0.65 + liquidity * 0.16;
        }

        if (defensiveDeepDrawdown) {
          if (kind === 'retail' && ['passive', 'value', 'bagholder'].includes(cohort.id)) {
            // Avoid turning an already catastrophic mark-to-market loss into
            // automatic extra selling when solvency/fundamentals are intact.
            sellMultiplier *= cohort.id === 'passive' ? 0.28 : 0.42;
            if (cohort.id !== 'passive') buyMultiplier *= 1.18;
          }
          if (kind === 'institutions' && ['index', 'fundamental'].includes(cohort.id)) {
            sellMultiplier *= cohort.id === 'index' ? 0.32 : 0.45;
            buyMultiplier *= 1.12;
          }
        }
        if (kind === 'retail') {
          buyMultiplier *= 1 + (retailBuyMultiplier - 1) * 0.35;
          sellMultiplier *= 1 + (retailSellMultiplier - 1) * 0.35;
        } else {
          buyMultiplier *= 1 + (institutionalBuyMultiplier - 1) * 0.35;
          sellMultiplier *= 1 + (institutionalSellMultiplier - 1) * 0.35;
        }
        const quoteNoise = 0.72 + Math.random() * 0.56;
        const participation = kind === 'retail' ? clamp(1 - retailCapitalExitRatio * 0.55, 0.58, 1) : 1;
        const budget = tickVolume * profile.weight * profile.turnover * 2.15 * quoteNoise * participation;
        const buyIntensity = clamp(0.22 + Math.max(0, score) * 0.34 + Math.random() * 0.09, 0.025, 0.68) * buyMultiplier;
        const sellIntensity = clamp(0.22 + Math.max(0, -score) * 0.34 + Math.random() * 0.09, 0.025, 0.68) * sellMultiplier;
        const desiredBuy = budget * buyIntensity;
        let desiredSell = budget * sellIntensity;
        if (kind === 'retail' && cohort.id === 'leveraged') {
          desiredSell += Math.min(forcedRetailSell, tickVolume * 0.18, Math.max(0, cohort.shares));
        }
        if (kind === 'institutions' && cohort.id === 'risk' && redemption > 0) {
          desiredSell += Math.min(cohort.shares * redemption * 0.0012, tickVolume * 0.08);
        }

        const sellQuantity = Math.min(cohort.shares, Math.max(0, desiredSell));
        cohort.lastBuyShares = 0;
        cohort.lastSellShares = 0;
        cohort.lastSignalScore = score;
        cohort.lastUnrealizedReturn = unrealizedReturn;
        if (sellQuantity > 0) {
          cohort.lastSellShares = sellQuantity;
          cohort.shares = Math.max(0, cohort.shares - sellQuantity);
          currentTotalLong = Math.max(0, currentTotalLong - sellQuantity);
          cohort.cash += sellQuantity * price;
          cohort.realizedPnl += (price - basis) * sellQuantity;
          if (kind === 'retail') retailSells += sellQuantity;
          else institutionalSells += sellQuantity;
        }

        const classShares = rows.reduce((sum, row) => sum + Math.max(0, finite(row.shares, 0)), 0);
        const classLimit = floatShares * 0.62;
        const cohortLimit = classLimit * profile.weight * 1.9;
        const cohortCapacity = Math.max(0, cohortLimit - cohort.shares);
        const classCapacity = Math.max(0, classLimit - classShares);
        const globalCapacity = Math.max(0, floatShares * 0.94 - currentTotalLong);
        const buyQuantity = Math.min(
          Math.max(0, desiredBuy),
          cohort.cash / price,
          cohortCapacity,
          classCapacity,
          globalCapacity
        );
        if (buyQuantity > 0) {
          cohort.lastBuyShares = buyQuantity;
          const priorCost = cohort.shares * cohort.avgCost;
          cohort.shares += buyQuantity;
          currentTotalLong += buyQuantity;
          cohort.avgCost = cohort.shares > 0 ? (priorCost + buyQuantity * price) / cohort.shares : price;
          cohort.cash = Math.max(0, cohort.cash - buyQuantity * price);
          if (kind === 'retail') retailBuys += buyQuantity;
          else institutionalBuys += buyQuantity;
        }
      });
    };

    tradeGroup(state.retail, 'retail');
    tradeGroup(state.institutions, 'institutions');

    const totalLong = state.retail.reduce((sum, cohort) => sum + cohort.shares, 0) +
      state.institutions.reduce((sum, cohort) => sum + cohort.shares, 0);
    if (totalLong > floatShares * 0.94 && totalLong > 0) {
      const scale = (floatShares * 0.94) / totalLong;
      state.retail.concat(state.institutions).forEach(cohort => { cohort.shares *= scale; });
    }

    const retailSummary = summarizeCohorts(state.retail, price);
    const institutionSummary = summarizeCohorts(state.institutions, price);
    stock.retailLongShares = retailSummary.shares;
    stock.institutionalLongShares = institutionSummary.shares;
    stock.retailAverageCost = retailSummary.averageCost;
    stock.institutionalAverageCost = institutionSummary.averageCost;
    stock.retailUnderwaterShares = retailSummary.underwaterShares;
    stock.institutionalUnderwaterShares = institutionSummary.underwaterShares;
    stock.retailUnderwaterPct = retailSummary.underwaterPct;
    stock.institutionalUnderwaterPct = institutionSummary.underwaterPct;
    stock.retailUnrealizedReturn = retailSummary.unrealizedReturn;
    stock.institutionalUnrealizedReturn = institutionSummary.unrealizedReturn;

    return {
      retailNet: retailSummary.shares - initialRetail,
      institutionalNet: institutionSummary.shares - initialInstitutions,
      retailBuys,
      retailSells,
      institutionalBuys,
      institutionalSells,
      retailSummary,
      institutionSummary,
      deepDrawdown,
      referenceDrawdown,
      defensiveDeepDrawdown,
      cohortCount: state.retail.length + state.institutions.length
    };
  }


  function cohortSelfTest() {
    const stock = {
      price: 100, day: 1, retailLongShares: 52000,
      institutionalLongShares: 74000, freeFloatShares: 1000000,
      sharesOutstanding: 1200000
    };
    const seeded = ensurePortfolioCohorts(stock);
    const all = seeded.retail.concat(seeded.institutions);
    const bases = all.map(cohort => cohort.avgCost);
    const basisDispersion = Math.max(...bases) - Math.min(...bases);
    let result;
    for (let tick = 0; tick < 24; tick++) {
      result = tradeCohorts(stock, {
        day: 2, price: 78, tickVolume: 1800, dayMove: -0.06, weekMove: -0.18,
        valuationSignal: 1.0, qualitySignal: 0.8, cashFlowSignal: 0.6,
        macroRiskSignal: -0.65, liquidityStress: 1.15, marketFlowPressure: -0.55,
        retailSignal: -0.65, institutionalSignal: -0.45, retailPanic: 0.95,
        retailMarginStress: 0.82, retailCapitalExitRatio: 0.12,
        institutionalRedemptionPressure: 0.65, forcedRetailSellShares: 120,
        retailBuyMultiplier: 0.92, retailSellMultiplier: 1.18,
        institutionalBuyMultiplier: 0.98, institutionalSellMultiplier: 1.16,
        floatShares: 1000000
      });
    }
    const mixedActions = all.some(cohort => cohort.lastBuyShares > 0) &&
      all.some(cohort => cohort.lastSellShares > 0);
    const nonNegative = all.every(cohort => cohort.shares >= 0 && cohort.cash >= 0 && cohort.avgCost > 0);
    const ownershipMatches = Math.abs(stock.retailLongShares - result.retailSummary.shares) < 1e-6 &&
      Math.abs(stock.institutionalLongShares - result.institutionSummary.shares) < 1e-6;
    return {
      ok: all.length === 10 && basisDispersion > 1 && mixedActions && nonNegative &&
        ownershipMatches && stock.retailUnderwaterPct > 0 && stock.institutionalUnderwaterPct > 0,
      cohortCount: all.length,
      basisDispersion,
      mixedActions,
      nonNegative,
      ownershipMatches,
      retailUnderwaterPct: stock.retailUnderwaterPct,
      institutionalUnderwaterPct: stock.institutionalUnderwaterPct
    };
  }

  function selfTest() {
    const cohort = cohortSelfTest();
    const stock = { price: 100, retailLongShares: 500000, annualVolatility: 0.65 };
    const calm = process(stock, {
      day: 1, price: 100, dayMove: 0, weekMove: 0, relativeVolume: 1,
      marketFlowPressure: 0, retailSignal: 0, institutionalSignal: 0,
      valuationSignal: 0.2, qualitySignal: 0.2, cashFlowSignal: 0.1,
      macroRiskSignal: 0, rumorPressure: 0, liquidityStress: 0,
      annualVolatility: 0.25, borrowRate: 0.07, tickVolume: 10000
    });
    const burstStock = { price: 100, retailLongShares: 500000, annualVolatility: 0.65 };
    let burst;
    for (let i = 0; i < 20; i++) {
      burst = process(burstStock, {
        day: 2, price: 92, dayMove: -0.08, weekMove: -0.08,
        relativeVolume: 2.2, marketFlowPressure: -0.55, retailSignal: -0.65,
        institutionalSignal: -0.45, valuationSignal: -0.3, qualitySignal: 0.1,
        cashFlowSignal: 0, macroRiskSignal: -0.35, rumorPressure: 0.3,
        liquidityStress: 0.8, annualVolatility: 0.65, borrowRate: 0.12,
        tickVolume: 10000
      });
    }
    let stress;
    // A full regular session gives margin stress time to compound gradually;
    // do not require defaults to appear after only a small fraction of a day.
    for (let i = 0; i < 273; i++) {
      stress = process(stock, {
        day: 2, price: 68, dayMove: -0.08, weekMove: -0.32,
        relativeVolume: 2.8, marketFlowPressure: -0.85,
        retailSignal: -0.9, institutionalSignal: -0.6,
        valuationSignal: -0.8, qualitySignal: 0.1, cashFlowSignal: -0.1,
        macroRiskSignal: -0.8, rumorPressure: 0.85,
        liquidityStress: 1.8, annualVolatility: 0.85,
        borrowRate: 0.18, tickVolume: 10000
      });
    }
    const recoveryStock = {
      price: 68, retailLongShares: 500000, annualVolatility: 0.25,
      investorBehavior: {
        version: VERSION, lastDay: 1,
        retail: { referencePeak: 100, panic: 0.9, marginStress: 0.9, capitalExitRatio: 0.5, leverageExposure: 0.24 },
        institutions: {}, pricing: {}
      }
    };
    for (let i = 0; i < 273 * 30; i++) {
      const day = 1 + Math.floor(i / 273);
      process(recoveryStock, {
        day, price: 68, dayMove: 0, weekMove: 0, relativeVolume: 1,
        marketFlowPressure: 0, retailSignal: 0, institutionalSignal: 0,
        valuationSignal: 0.2, qualitySignal: 0.2, cashFlowSignal: 0.1,
        macroRiskSignal: 0, rumorPressure: 0, liquidityStress: 0,
        annualVolatility: 0.25, borrowRate: 0.07, tickVolume: 10000
      });
    }
    const recoveryCapitalExitRatio = recoveryStock.investorBehavior.retail.capitalExitRatio;
    const capitalExitReentersAfterStabilization =
      recoveryCapitalExitRatio < 0.40 && recoveryCapitalExitRatio > 0;
    return {
      ok: Number.isFinite(calm.retailSignalDelta) &&
        Number.isFinite(stress.institutionalSignalDelta) &&
        stress.retailPanic > calm.retailPanic &&
        stress.forcedRetailSellShares > 0 &&
        stress.retailCapitalExitRatio > 0 &&
        burst.retailPanic < 1 &&
        Math.abs(stress.retailSignalDelta) <= 0.34 &&
        Math.abs(stress.institutionalSignalDelta) <= 0.28 &&
        capitalExitReentersAfterStabilization &&
        cohort.ok,
      portfolioCohorts: cohort,
      burstPanicAfter20Quotes: burst.retailPanic,
      calmPanic: calm.retailPanic,
      stressPanic: stress.retailPanic,
      forcedRetailSellShares: stress.forcedRetailSellShares,
      retailCapitalExitRatio: stress.retailCapitalExitRatio,
      recoveryCapitalExitRatio,
      capitalExitReentersAfterStabilization
    };
  }

  root.MarketParticipantBehavior = {
    cohortVersion: 1,
    ensurePortfolioCohorts,
    tradeCohorts,
    cohortSelfTest,
    version: VERSION,
    ensureState,
    process,
    combineRiskSignals,
    combineSignedSignals,
    selfTest
  };
})(window);
