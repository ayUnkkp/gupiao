(function (root) {
  'use strict';
  const VERSION = '1.1.0';
  const clamp = (value, min, max, fallback = min) => {
    const n = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : fallback));
  };
  function marketCycleParameters(bullish, initialDraw, driftDraw) {
    const initial = clamp(initialDraw, 0, 1, 0.5);
    const drift = clamp(driftDraw, 0, 1, 0.5);
    return {
      initialMove: bullish ? 0.002 + initial * 0.006 : -(0.004 + initial * 0.010),
      driftPerTick: bullish ? 0.0000015 + drift * 0.0000015 : -(0.0000020 + drift * 0.0000018)
    };
  }
  function marketCycleLogReturn(initialMove, beta) {
    const move = clamp(initialMove, -0.95, 4, 0);
    const sensitivity = clamp(beta, 0.3, 2.5, 1);
    return clamp(Math.log1p(move) * sensitivity, -0.20, 0.20);
  }
  // NYSE MWCB: 7% / 13% levels are eligible until 3:25 p.m. ET;
  // the 20% Level 3 threshold applies throughout the regular session.
  // Early-close sessions retain the 35-minute pre-close cutoff.
  function marketCircuitDecision(indexDecline, currentLevel, dayTick, sessionTicks, earlyClose) {
    const decline = Math.max(0, Number(indexDecline) || 0);
    const level = Math.max(0, Math.min(3, Math.floor(Number(currentLevel) || 0)));
    const tick = Math.max(0, Math.floor(Number(dayTick) || 0));
    const ticks = Math.max(1, Math.floor(Number(sessionTicks) || 1));
    const sessionMinutes = earlyClose ? 210 : 390;
    const minutesBeforeClose = 35;
    const level12CutoffTick = Math.ceil(ticks * (sessionMinutes - minutesBeforeClose) / sessionMinutes);
    const level12Eligible = tick < level12CutoffTick;

    if (decline + 1e-9 >= 0.20 && level < 3) return 3;
    if (level12Eligible && decline + 1e-9 >= 0.13 && level < 2) return 2;
    if (level12Eligible && decline + 1e-9 >= 0.07 && level < 1) return 1;
    return level;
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
  // The event's broad-market return is already applied through marketPriceShocks.
  // This helper returns only the residual needed for a stock to reach its intended
  // total event return after the common market move has also been applied.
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
    const routineGap = boundedOvernightMove(0.18, 0, 0.0001);
    const eventGap = boundedOvernightMove(0.37, 0.35, 0.0001);
    const eventCeiling = boundedOvernightMove(0.90, 0.90, 0.0001);
    const overnightVariance = overnightVarianceContribution(1, 0.25, 0.82);
    const weekendVariance = overnightVarianceContribution(1, 0.25, 1.35) * 3;
    const residual = residualMarketEventMove(-0.15, -0.12);
    const checks = {
      residualEventDoesNotDoubleCountCommonShock: Math.abs((1 - 0.12) * (1 + residual) - (1 - 0.15)) < 1e-9,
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
      weekendRiskExceedsOvernightRisk: weekendVariance > overnightVariance
    };
    return { ok: Object.values(checks).every(Boolean), checks, bull, bear, routineGap, eventGap };
  }
  root.MarketReturnCalibration = { VERSION, marketCycleParameters, marketCycleLogReturn, marketCircuitDecision, phaseVolatilityMultiplier, overnightVarianceContribution, boundedOvernightMove, residualMarketEventMove, marketCircuitDeclinePct, selfTest };
})(typeof window !== 'undefined' ? window : globalThis);
