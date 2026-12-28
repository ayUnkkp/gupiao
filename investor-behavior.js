(function (root) {
  'use strict';

  const VERSION = '1.0.0';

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
    if (!state || typeof state !== 'object' || state.version !== VERSION) {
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
          redemptionPressure: 0,
          marketValuationPremium: 0
        }
      };
      stock.investorBehavior = state;
    }
    const retail = state.retail || (state.retail = {});
    const institutions = state.institutions || (state.institutions = {});
    [
      ['sentiment', 0], ['fomo', 0], ['panic', 0], ['herding', 0],
      ['referencePeak', price], ['leverageExposure', 0.24], ['marginStress', 0],
      ['capitalExitRatio', 0], ['lastDistressNewsDay', 0]
    ].forEach(([key, fallback]) => { retail[key] = finite(retail[key], fallback); });
    [
      ['trendChasing', 0], ['herding', 0], ['careerRisk', 0],
      ['fundamentalBelief', 0], ['redemptionPressure', 0], ['marketValuationPremium', 0]
    ].forEach(([key, fallback]) => { institutions[key] = finite(institutions[key], fallback); });
    state.lastDay = Math.max(1, finite(state.lastDay, 1));
    return state;
  }

  function process(stock, input) {
    const o = input || {};
    const state = ensureState(stock);
    const retail = state.retail;
    const institutions = state.institutions;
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
    // Long-side margin funding must use the broker/bank margin rate, not the stock-lending fee charged to short sellers.
    let marginRate = finite(o.marginRate, NaN);
    if (!Number.isFinite(marginRate)) {
      try {
        const rates = typeof root.bankRates === 'function' ? root.bankRates() : null;
        marginRate = rates && Number.isFinite(Number(rates.margin)) ? Number(rates.margin) / 100 : 0.075;
      } catch (_) {
        marginRate = 0.075;
      }
    }
    marginRate = clamp(marginRate, 0.03, 0.25);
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
      Math.max(0, -drawdown - 0.10) * 1.15 +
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
    retail.fomo = clamp(retail.fomo * 0.82 + fomoTarget * 0.18, 0, 1.5);
    retail.panic = clamp(retail.panic * 0.84 + panicTarget * 0.16, 0, 1.8);
    retail.herding = clamp(retail.herding * 0.86 + herdTarget * 0.14, -1, 1);
    retail.sentiment = clamp(retail.sentiment * 0.88 + (retailSignal + retail.herding * 0.35) * 0.12, -1, 1);

    // Disposition effect: some retail traders take profits early but hold modest
    // losers too long; a deep drawdown eventually overwhelms that reluctance.
    const dispositionBias = dayMove > 0.035
      ? -0.075
      : (drawdown < -0.035 && drawdown > -0.20 && retail.panic < 0.45 ? 0.065 : 0);
    const retailSignalDelta = clamp(
      retail.fomo * 0.17 -
      retail.panic * 0.47 +
      retail.herding * 0.20 +
      dispositionBias,
      -0.78, 0.52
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
    const fundingStress = Math.max(0, marginRate - 0.08) * 1.7;
    const volatilityStress = Math.max(0, annualVolatility - 0.34) * 0.75;
    const marginStressTarget = clamp(
      drawdownStress + intradayShockStress + fundingStress +
      volatilityStress + retail.panic * 0.20 + liquidityStress * 0.10,
      0, 1.5
    );
    retail.marginStress = clamp(
      retail.marginStress * 0.965 + marginStressTarget * 0.035,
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
    const careerRiskTarget = clamp(
      Math.max(0, -dayMove - 0.012) * 7 +
      Math.max(0, -weekMove - 0.04) * 0.75 +
      Math.max(0, -macroRiskSignal) * 0.50 +
      liquidityStress * 0.10,
      0, 1.3
    );
    const redemptionTarget = clamp(
      Math.max(0, -weekMove - 0.06) * 1.5 +
      Math.max(0, -macroRiskSignal) * 0.30 +
      Math.max(0, -marketFlowPressure) * 0.18,
      0, 1
    );
    const slowFundamentalTarget = clamp(
      valuationSignal * 0.44 + qualitySignal * 0.30 + cashFlowSignal * 0.26,
      -1, 1
    );
    institutions.trendChasing = clamp(
      institutions.trendChasing * 0.90 + trendTarget * 0.10,
      -1, 1
    );
    institutions.herding = clamp(
      institutions.herding * 0.91 + marketFlowPressure * 0.09,
      -1, 1
    );
    institutions.careerRisk = clamp(
      institutions.careerRisk * 0.90 + careerRiskTarget * 0.10,
      0, 1.3
    );
    institutions.redemptionPressure = clamp(
      institutions.redemptionPressure * 0.92 + redemptionTarget * 0.08,
      0, 1
    );
    institutions.fundamentalBelief = clamp(
      institutions.fundamentalBelief * 0.965 + slowFundamentalTarget * 0.035,
      -1, 1
    );

    // A bounded crowding premium captures the part of market valuation that can drift away
    // from operating fundamentals. It is not written into the company's intrinsic target price.
    const marketValuationPremiumTarget = clamp(
      retail.fomo * 0.045 +
      Math.max(0, institutions.trendChasing) * 0.04 +
      institutions.herding * 0.03 -
      retail.panic * 0.065 -
      institutions.careerRisk * 0.025 -
      institutions.redemptionPressure * 0.035,
      -0.16, 0.16
    );
    institutions.marketValuationPremium = clamp(
      institutions.marketValuationPremium * 0.965 + marketValuationPremiumTarget * 0.035,
      -0.16, 0.16
    );
    // Value-sensitive institutional capital leans against crowded premiums and buys some discounts,
    // while career-risk and redemption flows can still overwhelm that discipline in a crisis.
    const valuationDiscipline = -institutions.marketValuationPremium * 0.55;
    const institutionalSignalDelta = clamp(
      institutions.trendChasing * 0.18 +
      institutions.herding * 0.13 -
      institutions.careerRisk * 0.19 -
      institutions.redemptionPressure * 0.12 +
      (institutions.fundamentalBelief - slowFundamentalTarget) * 0.08 +
      valuationDiscipline,
      -0.52, 0.46
    );

    const distressed = retail.marginStress > 0.72 && forcedRetailSellShares > tickVolume * 0.005;
    const distressNews = distressed &&
      day !== retail.lastDistressNewsDay &&
      retail.capitalExitRatio > 0.025;
    if (distressNews) retail.lastDistressNewsDay = day;

    return {
      retailSignalDelta,
      institutionalSignalDelta,
      retailBuyMultiplier: clamp((1 + retail.fomo * 0.13 + Math.max(0, retail.herding) * 0.07) * retailParticipationMultiplier, 0.55, 1.35),
      retailSellMultiplier: clamp((1 + retail.panic * 0.22 + Math.max(0, -retail.herding) * 0.13) * retailParticipationMultiplier, 0.55, 1.65),
      forcedRetailSellShares,
      retailParticipationMultiplier,
      retailFomo: retail.fomo,
      retailPanic: retail.panic,
      retailHerding: retail.herding,
      retailMarginStress: retail.marginStress,
      retailCapitalExitRatio: retail.capitalExitRatio,
      retailMarginFinancingRate: marginRate,
      marketValuationPremium: institutions.marketValuationPremium,
      marketValuationPremiumPct: (Math.exp(institutions.marketValuationPremium) - 1) * 100,
      distressNews,
      institutionalTrendChasing: institutions.trendChasing,
      institutionalCareerRisk: institutions.careerRisk,
      institutionalHerding: institutions.herding,
      sessionProgress,
      institutionalBuyMultiplier: clamp(1 + Math.max(0, institutions.trendChasing) * 0.08, 0.95, 1.10),
      institutionalSellMultiplier: clamp(1 + institutions.careerRisk * 0.17 + Math.max(0, -institutions.herding) * 0.10, 0.95, 1.35)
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
        stress.retailCapitalExitRatio > 0,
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
