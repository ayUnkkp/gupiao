(function (root) {
  'use strict';

  const VERSION = '1.1.0';

  function clamp(value, min, max) {
    const n = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
  }

  function finite(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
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
      ['capitalExitRatio', 0], ['lastDistressNewsDay', 0]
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
    const recoverySignal = clamp(
      Math.max(0, dayMove - 0.002) * 8 +
      Math.max(0, weekMove + 0.03) * 1.25 +
      Math.max(0, marketFlowPressure) * 0.30 +
      Math.max(0, retailSignal) * 0.18,
      0, 1
    );

    // Retail: FOMO, panic, social proof and loss aversion are deliberately asymmetric.
    const fomoTarget = clamp(
      Math.max(0, dayMove - 0.004) * 10 +
      Math.max(0, weekMove - 0.025) * 1.45 +
      Math.max(0, relativeVolume - 1) * 0.075 +
      Math.max(0, retailSignal) * 0.24,
      0, 1.5
    );
    const panicTarget = clamp(
      Math.max(0, -dayMove - 0.008) * 15 +
      Math.max(0, -weekMove - 0.025) * 1.85 +
      Math.max(0, -drawdown - 0.10) * 1.15 * (1 - recoverySignal * 0.55) +
      rumorPressure * 0.32 +
      liquidityStress * 0.13 +
      Math.max(0, -macroRiskSignal) * 0.22,
      0, 1.8
    );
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
    const drawdownStress = Math.max(0, -drawdown - 0.12) * 2.35;
    const intradayShockStress = Math.max(0, -dayMove - 0.025) * 4.2;
    const fundingStress = Math.max(0, borrowRate - 0.08) * 1.7;
    const volatilityStress = Math.max(0, annualVolatility - 0.34) * 0.75;
    const marginStressTarget = clamp(
      drawdownStress + intradayShockStress + fundingStress +
      volatilityStress + retail.panic * 0.20 + liquidityStress * 0.10,
      0, 1.5
    );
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

    // Defaults are recorded as a share of the leveraged retail capital pool,
    // not as invented named people or separate player-style accounts.
    const defaultIncrement = Math.max(0, retail.marginStress - 0.78) *
      retail.leverageExposure * 0.00065;
    retail.capitalExitRatio = clamp(retail.capitalExitRatio + defaultIncrement, 0, 0.72);
    if (retail.marginStress < 0.22 && panicTarget < 0.12) {
      retail.capitalExitRatio = Math.max(0, retail.capitalExitRatio - 0.000006);
    }
    const retailParticipationMultiplier = clamp(
      1 - retail.capitalExitRatio * 0.55,
      0.58, 1
    );

    // Institutions are not perfect optimizers either: benchmark pressure,
    // crowded positioning and career-risk/redemption flows create herding.
    const trendTarget = clamp(
      dayMove * 2.2 + weekMove * 0.36 +
      marketFlowPressure * 0.28 +
      Math.max(0, relativeVolume - 1) * 0.035,
      -1, 1
    );
    const careerRiskTarget = clamp((
      Math.max(0, -dayMove - 0.012) * 7 +
      Math.max(0, -weekMove - 0.04) * 0.75 +
      Math.max(0, -macroRiskSignal) * 0.50 +
      liquidityStress * 0.10
    ) * (1 - recoverySignal * 0.45), 0, 1.3);
    const redemptionTarget = clamp((
      Math.max(0, -weekMove - 0.06) * 1.5 +
      Math.max(0, -macroRiskSignal) * 0.30 +
      Math.max(0, -marketFlowPressure) * 0.18
    ) * (1 - recoverySignal * 0.55), 0, 1);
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

    const distressed = retail.marginStress > 0.72 && forcedRetailSellShares > tickVolume * 0.005;
    const distressNews = distressed &&
      day !== retail.lastDistressNewsDay &&
      retail.capitalExitRatio > 0.025;
    if (distressNews) retail.lastDistressNewsDay = day;

    return {
      retailSignalDelta,
      institutionalSignalDelta,
      recoverySignal,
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
      distressNews,
      institutionalTrendChasing: institutions.trendChasing,
      institutionalCareerRisk: institutions.careerRisk,
      institutionalHerding: institutions.herding,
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

  function selfTest() {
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
    for (let i = 0; i < 80; i++) {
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
    return {
      ok: Number.isFinite(calm.retailSignalDelta) &&
        Number.isFinite(stress.institutionalSignalDelta) &&
        stress.retailPanic > calm.retailPanic &&
        stress.forcedRetailSellShares > 0 &&
        stress.retailCapitalExitRatio > 0 &&
        burst.retailPanic < 1 &&
        Math.abs(stress.retailSignalDelta) <= 0.34 &&
        Math.abs(stress.institutionalSignalDelta) <= 0.28,
      burstPanicAfter20Quotes: burst.retailPanic,
      calmPanic: calm.retailPanic,
      stressPanic: stress.retailPanic,
      forcedRetailSellShares: stress.forcedRetailSellShares,
      retailCapitalExitRatio: stress.retailCapitalExitRatio
    };
  }

  root.MarketParticipantBehavior = {
    version: VERSION,
    ensureState,
    process,
    selfTest
  };
})(window);
