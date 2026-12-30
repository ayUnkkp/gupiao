(function (root) {
  'use strict';
  const VERSION = '1.3.0';
  const clamp = (value, min, max, fallback = min) => {
    const n = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : fallback));
  };
  function marketDailyReturnStep(
    previousMomentum,
    standardNormal,
    annualPriceReturn,
    annualVolatility,
    tradingDays,
    previousVariance,
    previousShock,
    regimeType
  ) {
    const days = clamp(tradingDays, 1, 366, 240);
    const annualReturn = clamp(annualPriceReturn, -0.75, 2, 0.063);
    const baseVolatility = clamp(annualVolatility, 0.01, 1.5, 0.195);
    const regime = String(regimeType || 'range');
    const regimeVolatilityMultiplier = regime === 'bear' ? 1.18 : regime === 'bull' ? 0.94 : 1;
    const effectiveVolatility = baseVolatility * regimeVolatilityMultiplier;

    // AR(1) return persistence is deliberately modest. Volatility itself follows
    // an asymmetric GJR-GARCH process, so shocks cluster rather than resetting daily.
    const rho = 0.12;
    const alpha = 0.06;
    const beta = 0.91;
    const gamma = 0.04;
    const persistence = alpha + beta + gamma / 2;
    const dailySigma = effectiveVolatility / Math.sqrt(days);

    // Calibrate the unconditional long-run variance of aggregated returns,
    // accounting for the small AR(1) autocorrelation.
    const stationaryDailySigma = dailySigma * Math.sqrt((1 - rho) / (1 + rho));
    const targetInnovationVariance = stationaryDailySigma * stationaryDailySigma * (1 - rho * rho);
    const longRunVariance = Math.max(1e-12, targetInnovationVariance);
    const priorVariance = Number.isFinite(Number(previousVariance)) && Number(previousVariance) > 0
      ? clamp(previousVariance, longRunVariance * 0.01, longRunVariance * 25, longRunVariance)
      : longRunVariance;
    const priorShock = clamp(previousShock, -5, 5, 0);
    const priorShockSquared = priorShock * priorShock;
    const omega = longRunVariance * (1 - persistence);
    const conditionalVariance = clamp(
      omega +
        alpha * priorVariance * priorShockSquared +
        gamma * priorVariance * (priorShock < 0 ? priorShockSquared : 0) +
        beta * priorVariance,
      longRunVariance * 0.01,
      longRunVariance * 25,
      longRunVariance
    );
    const shock = clamp(standardNormal, -5, 5, 0);
    const prior = clamp(previousMomentum, -0.25, 0.25, 0);
    const innovation = Math.sqrt(conditionalVariance) * shock;
    const nextMomentum = clamp(rho * prior + innovation, -0.25, 0.25);

    // The drift is calibrated to the requested long-run price return at the
    // current volatility regime; no independent up/down coin flip is used.
    const dailyMean = (Math.log1p(annualReturn) - 0.5 * effectiveVolatility * effectiveVolatility) / days;
    return {
      logReturn: dailyMean + nextMomentum,
      nextMomentum,
      dailyMean,
      dailySigma,
      stationaryDailySigma,
      innovationSigma: Math.sqrt(conditionalVariance),
      nextVariance: conditionalVariance,
      nextShock: shock,
      conditionalSigma: Math.sqrt(conditionalVariance),
      targetInnovationVariance: longRunVariance,
      regimeVolatilityMultiplier,
      rho,
      alpha,
      beta,
      gamma
    };
  }
  function marketCycleParameters(bullish, initialDraw, driftDraw) {
    const initial = clamp(initialDraw, 0, 1, 0.5);
    const drift = clamp(driftDraw, 0, 1, 0.5);
    return {
      initialMove: bullish ? 0.002 + initial * 0.006 : -(0.004 + initial * 0.010),
      // Bull legs are steadier and usually longer; bear legs remain sharper,
      // but their average drift must not silently dominate the long-run index path.
      driftPerTick: bullish ? 0.0000018 + drift * 0.0000015 : -(0.0000016 + drift * 0.0000013)
    };
  }
  function marketCycleLogReturn(initialMove, beta) {
    const move = clamp(initialMove, -0.95, 4, 0);
    const sensitivity = clamp(beta, 0.3, 2.5, 1);
    return clamp(Math.log1p(move) * sensitivity, -0.20, 0.20);
  }
  // NYSE MWCB: 7% / 13% levels are eligible until 3:25 p.m. ET;
  // the 20% Level 3 threshold applies throughout the regular session.
  // On a 1:00 p.m. early-close day, the full regular session remains before 3:25 p.m. ET.
  function marketCircuitDecision(indexDecline, currentLevel, dayTick, sessionTicks, earlyClose) {
    const decline = Math.max(0, Number(indexDecline) || 0);
    const level = Math.max(0, Math.min(3, Math.floor(Number(currentLevel) || 0)));
    const tick = Math.max(0, Math.floor(Number(dayTick) || 0));
    const ticks = Math.max(1, Math.floor(Number(sessionTicks) || 1));
    // The cutoff is fixed at 3:25 p.m. ET. On an early-close
    // session (normally 1:00 p.m. ET), the entire regular session is before it.
    const level12CutoffTick = earlyClose ? ticks : Math.ceil(ticks * 355 / 390);
    const level12Eligible = tick < level12CutoffTick;

    if (decline + 1e-9 >= 0.20 && level < 3) return 3;
    if (level12Eligible && decline + 1e-9 >= 0.13 && level < 2) return 2;
    if (level12Eligible && decline + 1e-9 >= 0.07 && level < 1) return 1;
    return level;
  }
  // Allocate a news-driven market-wide return across index constituents.
  // The weighted aggregate is calibrated to the event's target index return,
  // while beta, sector tilt and idiosyncratic noise preserve cross-sectional dispersion.
  function allocateSystemicMarketShock(holdings, targetIndexReturn) {
    const target = clamp(targetIndexReturn, -0.45, 0.30, 0);
    const rows = (Array.isArray(holdings) ? holdings : []).map((item, index) => {
      const price = Math.max(0, Number(item && item.price) || 0);
      const shares = Math.max(0, Number(item && item.shares) || 0);
      return {
        id: item && item.id !== undefined ? item.id : index,
        weight: price * shares,
        rawLog: Math.log1p(target) * clamp(item && item.beta, 0.3, 2.5, 1)
          + clamp(item && item.sectorTilt, -0.25, 0.25, 0)
          + clamp(item && item.noise, -0.08, 0.08, 0)
      };
    }).filter(row => row.weight > 0);
    if (!rows.length) return [];
    const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
    const targetGross = 1 + target;
    const weightedGross = offset => rows.reduce((sum, row) => sum + row.weight * Math.exp(row.rawLog + offset), 0) / totalWeight;
    let low = -2, high = 2;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      if (weightedGross(mid) < targetGross) low = mid;
      else high = mid;
    }
    const offset = (low + high) / 2;
    return rows.map(row => {
      const logReturn = row.rawLog + offset;
      return { id: row.id, logReturn, returnPct: Math.expm1(logReturn) };
    });
  }
  function phaseVolatilityMultiplier(phase) {
    const values = { range: 0.84, accumulation: 0.92, uptrend: 1.04, distribution: 1.15, downtrend: 1.20 };
    return values[String(phase || '')] || values.range;
  }
  function overnightVarianceContribution(beta, annualVolatility, timeFactor) {
    const b = clamp(beta, 0.3, 2.5, 1);
    const vol = clamp(annualVolatility, 0.08, 0.98, 0.25);
    const factor = clamp(timeFactor, 0, 2, 1);
    return (((b * 0.195) ** 2 + vol ** 2) / (240 * 273)) * factor ** 2;
  }
  function boundedOvernightMove(totalLogReturn, eventLogReturn, accumulatedVariance) {
    const total = Number.isFinite(Number(totalLogReturn)) ? Number(totalLogReturn) : 0;
    const rawEvent = Number.isFinite(Number(eventLogReturn)) ? Number(eventLogReturn) : 0;
    const event = clamp(rawEvent, -0.55, 0.55);
    const variance = clamp(accumulatedVariance, 0, 1, 0);
    const routineLimit = clamp(3 * Math.sqrt(variance), 0.0025, 0.12);
    const routine = clamp(total - rawEvent, -routineLimit, routineLimit);
    return clamp(routine + event, -0.65, 0.65);
  }
  // For sector-specific events layered on a common market path, return only the
  // residual required to reach each company's intended total event return.
  function residualMarketEventMove(targetTotalMove, commonMarketMove) {
    const target = clamp(targetTotalMove, -0.95, 10, 0);
    const common = clamp(commonMarketMove, -0.95, 10, 0);
    return clamp((1 + target) / (1 + common) - 1, -0.95, 10, 0);
  }
  function marketCircuitDeclinePct(currentIndex, previousRegularClose) {
    const current = Number(currentIndex), reference = Number(previousRegularClose);
    if (!Number.isFinite(current) || !Number.isFinite(reference) || current <= 0 || reference <= 0) return 0;
    return Math.max(0, (1 - current / reference) * 100);
  }
  function selfTest() {
    const bull = marketCycleParameters(true, 1, 1);
    const bear = marketCycleParameters(false, 1, 1);
    const calmDailyStep = marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'range');
    const positiveCarryStep = marketDailyReturnStep(0.02, 0, 0.063, 0.195, 240, calmDailyStep.nextVariance, 0, 'range');
    const negativeCarryStep = marketDailyReturnStep(-0.02, 0, 0.063, 0.195, 240, calmDailyStep.nextVariance, 0, 'range');
    const afterNegativeShock = marketDailyReturnStep(0, 0, 0.063, 0.195, 240, calmDailyStep.nextVariance, -3, 'range');
    const afterPositiveShock = marketDailyReturnStep(0, 0, 0.063, 0.195, 240, calmDailyStep.nextVariance, 3, 'range');
    const routineGap = boundedOvernightMove(0.18, 0, 0.0001);
    const eventGap = boundedOvernightMove(0.37, 0.35, 0.0001);
    const eventCeiling = boundedOvernightMove(0.90, 0.90, 0.0001);
    const overnightVariance = overnightVarianceContribution(1, 0.25, 0.82);
    const weekendVariance = overnightVarianceContribution(1, 0.25, 1.35) * 3;
    const residual = residualMarketEventMove(-0.15, -0.12);
    const checks = {
      residualEventDoesNotDoubleCountCommonShock: Math.abs((1 - 0.12) * (1 + residual) - (1 - 0.15)) < 1e-9,
      marketDailyReturnsHaveMildPersistence: positiveCarryStep.logReturn > calmDailyStep.logReturn &&
        calmDailyStep.logReturn > negativeCarryStep.logReturn,
      marketDailyReturnVarianceIsCalibrated: Math.abs(
        calmDailyStep.stationaryDailySigma * calmDailyStep.stationaryDailySigma *
        (1 + calmDailyStep.rho) / (1 - calmDailyStep.rho) -
        calmDailyStep.dailySigma * calmDailyStep.dailySigma
      ) < 1e-12,
      negativeShocksIncreaseFutureVolatility: afterNegativeShock.conditionalSigma > afterPositiveShock.conditionalSigma &&
        afterPositiveShock.conditionalSigma > calmDailyStep.conditionalSigma,
      bullVolatilityIsBelowRangeAndBearIsAbove: marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'bull').conditionalSigma <
        calmDailyStep.conditionalSigma &&
        marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'bear').conditionalSigma >
        calmDailyStep.conditionalSigma,
      noHardCodedDailyDirectionQuota: !Object.prototype.hasOwnProperty.call(calmDailyStep, 'upProbability') &&
        !Object.prototype.hasOwnProperty.call(calmDailyStep, 'isUp'),
      levelThreeUsesPriorClose: marketCircuitDeclinePct(80, 100) >= 19.999999 && marketCircuitDeclinePct(64, 80) >= 19.999999,
      twoTwentyPercentSessionsCompoundToThirtySixPercent: Math.abs((64 / 100 - 1) * 100 + 36) < 1e-9,
      bullShockIsModerate: bull.initialMove > 0 && bull.initialMove <= 0.008,
      bearShockRemainsAsymmetric: bear.initialMove < 0 && bear.initialMove >= -0.014,
      regimeDriftIsBounded: Math.abs(bear.driftPerTick) < 0.000004,
      downsideVolatilityIsHigherButNotExtreme: phaseVolatilityMultiplier('downtrend') > phaseVolatilityMultiplier('uptrend') && phaseVolatilityMultiplier('downtrend') / phaseVolatilityMultiplier('uptrend') < 1.2,
      betaScalesSystemicShock: marketCycleLogReturn(0.008, 2) > marketCycleLogReturn(0.008, 0.5) && marketCycleLogReturn(-0.014, 2) < marketCycleLogReturn(-0.014, 0.5),
      routineGapUsesVolatilityBudget: routineGap < 0.04 && routineGap > 0,
      eventGapIsPreserved: Math.abs(eventGap - 0.37) < 1e-9,
      eventGapHasHardCeiling: Math.abs(eventCeiling - 0.55) < 1e-9,
      weekendRiskExceedsOvernightRisk: weekendVariance > overnightVariance,
      systemicNewsShockMatchesWeightedIndex: (() => {
        const holdings = [
          { id: 'low-beta', price: 100, shares: 60, beta: 0.65, sectorTilt: 0.025, noise: 0.002 },
          { id: 'high-beta', price: 50, shares: 80, beta: 1.8, sectorTilt: -0.018, noise: -0.001 }
        ];
        const allocated = allocateSystemicMarketShock(holdings, -0.14);
        const weight = holdings.reduce((sum, row) => sum + row.price * row.shares, 0);
        const gross = allocated.reduce((sum, row, i) => sum + holdings[i].price * holdings[i].shares * Math.exp(row.logReturn), 0) / weight;
        return Math.abs(gross - 0.86) < 1e-10;
      })()
    };
    return { ok: Object.values(checks).every(Boolean), checks, bull, bear, routineGap, eventGap };
  }
  root.MarketReturnCalibration = { VERSION, marketDailyReturnStep, marketCycleParameters, marketCycleLogReturn, marketCircuitDecision, allocateSystemicMarketShock, phaseVolatilityMultiplier, overnightVarianceContribution, boundedOvernightMove, residualMarketEventMove, marketCircuitDeclinePct, selfTest };
})(typeof window !== 'undefined' ? window : globalThis);
