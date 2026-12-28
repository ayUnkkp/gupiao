(function (root) {
  'use strict';

  const VERSION = '1.0.0';
  const STYLES = [
    { style: 'momentum', maxLeverage: 1.65, maintenance: 0.30 },
    { style: 'momentum', maxLeverage: 1.55, maintenance: 0.30 },
    { style: 'panic', maxLeverage: 1.35, maintenance: 0.32 },
    { style: 'panic', maxLeverage: 1.25, maintenance: 0.32 },
    { style: 'value', maxLeverage: 1.25, maintenance: 0.30 },
    { style: 'value', maxLeverage: 1.20, maintenance: 0.30 },
    { style: 'contrarian', maxLeverage: 1.30, maintenance: 0.30 },
    { style: 'swing', maxLeverage: 1.50, maintenance: 0.30 },
    { style: 'speculative', maxLeverage: 2.00, maintenance: 0.35 },
    { style: 'passive', maxLeverage: 1.05, maintenance: 0.28 }
  ];

  function clamp(value, min, max) {
    const n = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
  }

  function finite(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function ensureStats(stock) {
    if (!stock.retailInvestorStats || typeof stock.retailInvestorStats !== 'object') {
      stock.retailInvestorStats = {
        bankruptcies: 0,
        marginCalls: 0,
        forcedSaleShares: 0,
        defaultLoss: 0
      };
    }
    const stats = stock.retailInvestorStats;
    ['bankruptcies', 'marginCalls', 'forcedSaleShares', 'defaultLoss'].forEach(key => {
      stats[key] = Math.max(0, finite(stats[key], 0));
    });
    return stats;
  }

  function accountEquity(account, price) {
    return finite(account.cash, 0) + Math.max(0, finite(account.shares, 0)) * price - Math.max(0, finite(account.debt, 0));
  }

  function sumAccountShares(accounts) {
    return (accounts || []).reduce((sum, account) => sum + Math.max(0, finite(account.shares, 0)), 0);
  }

  function ensureAccounts(stock) {
    const price = Math.max(0.01, finite(stock.price, 1));
    const baselineRetailShares = Math.max(0, finite(stock.retailLongShares, 0));

    if (!Array.isArray(stock.retailAccounts) || !stock.retailAccounts.length) {
      const accounts = STYLES.map((profile, index) => {
        const capital = randomBetween(12000, 65000);
        const investRatio = profile.style === 'passive'
          ? randomBetween(0.42, 0.68)
          : profile.style === 'speculative'
            ? randomBetween(0.48, 0.76)
            : randomBetween(0.22, 0.62);
        return {
          id: 'R' + (index + 1),
          style: profile.style,
          initialCapital: capital,
          cash: capital,
          shares: 0,
          averageCost: 0,
          debt: 0,
          maxLeverage: profile.maxLeverage,
          maintenanceRatio: profile.maintenance,
          annualBorrowRate: randomBetween(0.082, 0.145),
          peakEquity: capital,
          realizedPnl: 0,
          bankruptcyCount: 0,
          marginCallCount: 0,
          status: 'active',
          reentryDay: 0,
          preferredInvestRatio: investRatio,
          lastActionDay: 0
        };
      });

      const totalCapital = accounts.reduce((sum, account) => sum + account.initialCapital, 0);
      const cohortSeedValue = Math.min(
        totalCapital * 0.30,
        baselineRetailShares * price * 0.05
      );
      const weightTotal = accounts.reduce((sum, account) => sum + account.initialCapital * account.preferredInvestRatio, 0);

      accounts.forEach(account => {
        const weight = account.initialCapital * account.preferredInvestRatio / Math.max(1, weightTotal);
        const invested = cohortSeedValue * weight;
        account.shares = invested / price;
        account.cash = Math.max(0, account.initialCapital - invested);
        account.averageCost = account.shares > 0 ? price : 0;
        delete account.preferredInvestRatio;
      });

      stock.retailAccounts = accounts;
      stock.retailBaseShares = Math.max(0, baselineRetailShares - sumAccountShares(accounts));
      stock.retailInvestorModelVersion = VERSION;
    } else {
      stock.retailAccounts.forEach((account, index) => {
        if (!account.id) account.id = 'R' + (index + 1);
        if (!account.style) account.style = 'swing';
        account.initialCapital = Math.max(1000, finite(account.initialCapital, finite(account.cash, 10000) + finite(account.shares, 0) * price));
        account.cash = finite(account.cash, account.initialCapital);
        account.shares = Math.max(0, finite(account.shares, 0));
        account.averageCost = Math.max(0, finite(account.averageCost, price));
        account.debt = Math.max(0, finite(account.debt, 0));
        account.maxLeverage = clamp(account.maxLeverage, 1.02, 2.1);
        account.maintenanceRatio = clamp(account.maintenanceRatio, 0.25, 0.40);
        account.annualBorrowRate = clamp(account.annualBorrowRate, 0.06, 0.24);
        account.peakEquity = Math.max(0, finite(account.peakEquity, account.initialCapital));
        account.realizedPnl = finite(account.realizedPnl, 0);
        account.bankruptcyCount = Math.max(0, Math.floor(finite(account.bankruptcyCount, 0)));
        account.marginCallCount = Math.max(0, Math.floor(finite(account.marginCallCount, 0)));
        account.status = account.status === 'bankrupt' ? 'bankrupt' : 'active';
        account.reentryDay = Math.max(0, finite(account.reentryDay, 0));
      });
      if (!Number.isFinite(Number(stock.retailBaseShares))) {
        stock.retailBaseShares = Math.max(0, baselineRetailShares - sumAccountShares(stock.retailAccounts));
      }
    }

    ensureStats(stock);
    return stock.retailAccounts;
  }

  function settleSale(account, quantity, price, forced) {
    const shares = Math.min(Math.max(0, finite(account.shares, 0)), Math.max(0, quantity));
    if (shares <= 0) return { shares: 0, proceeds: 0 };

    const gross = shares * Math.max(0.01, price);
    const commission = Math.max(0.05, gross * 0.0008);
    const proceeds = Math.max(0, gross - commission);
    const costBasis = shares * Math.max(0, finite(account.averageCost, price));
    account.realizedPnl = finite(account.realizedPnl, 0) + proceeds - costBasis;
    account.shares = Math.max(0, finite(account.shares, 0) - shares);

    const repayment = Math.min(Math.max(0, finite(account.debt, 0)), proceeds);
    account.debt = Math.max(0, finite(account.debt, 0) - repayment);
    account.cash = Math.max(0, finite(account.cash, 0) + proceeds - repayment);

    if (account.shares < 1e-8) {
      account.shares = 0;
      account.averageCost = 0;
    }
    return { shares, proceeds, forced: !!forced };
  }

  function markBankrupt(stock, account, day, price, spreadBps, stats) {
    const liquidationHaircut = clamp(spreadBps / 10000 + 0.012, 0.012, 0.06);
    const liquidationPrice = Math.max(0.01, price * (1 - liquidationHaircut));
    const liquidation = settleSale(account, account.shares, liquidationPrice, true);
    stats.forcedSaleShares += liquidation.shares;
    const unpaidDebt = Math.max(0, finite(account.debt, 0) - finite(account.cash, 0));
    stats.defaultLoss += unpaidDebt;
    account.cash = 0;
    account.debt = 0;
    account.shares = 0;
    account.averageCost = 0;
    account.status = 'bankrupt';
    account.bankruptcyCount = Math.max(0, finite(account.bankruptcyCount, 0)) + 1;
    account.reentryDay = Math.max(1, day) + Math.floor(randomBetween(90, 240));
    account.lastBankruptcyDay = day;
    stats.bankruptcies += 1;
    return liquidation.shares;
  }

  function targetExposure(account, signals, equity) {
    const signal = clamp(signals.retailSignal, -1, 1);
    const dayMove = clamp(signals.dayMove, -0.8, 1.5);
    const valuation = clamp(signals.valuationSignal, -1.2, 1.2);
    const quality = clamp(signals.qualitySignal, -1, 1);
    const vwapGap = clamp(signals.vwapGap, -0.12, 0.12);
    const drawdown = account.peakEquity > 0 ? clamp(equity / account.peakEquity - 1, -1, 0) : 0;
    let exposure = 0.65;

    switch (account.style) {
      case 'momentum':
        exposure = 0.78 + signal * 0.62 + Math.max(0, dayMove) * 0.42;
        break;
      case 'panic':
        exposure = 0.47 + signal * 0.48 - Math.max(0, -dayMove - 0.012) * 3.2;
        break;
      case 'value':
        exposure = 0.58 + valuation * 0.44 + quality * 0.10 - Math.max(0, dayMove) * 0.10;
        break;
      case 'contrarian':
        exposure = 0.60 - signal * 0.43 + valuation * 0.16;
        break;
      case 'swing':
        exposure = 0.54 + signal * 0.38 + vwapGap * 2.0;
        break;
      case 'speculative':
        exposure = 0.88 + signal * 0.72 - Math.max(0, -drawdown - 0.16) * 1.4;
        break;
      case 'passive':
        exposure = 0.72 + signal * 0.08;
        break;
      default:
        exposure = 0.55 + signal * 0.30;
    }

    if (drawdown < -0.25) exposure *= clamp(1 + drawdown * 0.55, 0.45, 0.90);
    if (signals.rumorPressure > 0.55 && account.style === 'panic') exposure *= 0.78;
    return clamp(exposure, 0.02, finite(account.maxLeverage, 1.25));
  }

  function process(stock, input) {
    const options = input || {};
    const accounts = ensureAccounts(stock);
    const stats = ensureStats(stock);
    const day = Math.max(1, Math.floor(finite(options.day, 1)));
    const price = Math.max(0.01, finite(options.price, stock.price));
    const tickVolume = Math.max(1, finite(options.tickVolume, 1));
    const sessionTicks = Math.max(1, finite(options.sessionTicks, 60));
    const spreadBps = clamp(options.spreadBps, 0, 500);
    const annualBorrowRate = clamp(options.annualBorrowRate, 0.06, 0.24);
    const dailyFraction = 1 / (252 * sessionTicks);
    let agentBuys = 0;
    let agentSells = 0;
    let forcedSaleShares = 0;
    let bankruptciesThisTick = 0;
    let marginCallsThisTick = 0;
    let buyBudget = tickVolume * 0.16;
    let sellBudget = tickVolume * 0.16;

    accounts.forEach(account => {
      if (account.status === 'bankrupt') {
        if (day < account.reentryDay) return;
        const restartCapital = Math.max(2500, Math.min(12000, account.initialCapital * randomBetween(0.28, 0.46)));
        account.initialCapital = restartCapital;
        account.cash = restartCapital;
        account.shares = 0;
        account.averageCost = 0;
        account.debt = 0;
        account.peakEquity = restartCapital;
        account.realizedPnl = 0;
        account.maxLeverage = Math.max(1.02, Math.min(1.45, finite(account.maxLeverage, 1.2) * 0.78));
        account.status = 'active';
        account.reentryDay = 0;
      }
    });

    accounts.forEach(account => {
      if (account.status !== 'active') return;

      account.debt = Math.max(0, finite(account.debt, 0) + finite(account.debt, 0) * (annualBorrowRate + Math.max(0, finite(account.annualBorrowRate, annualBorrowRate) - annualBorrowRate) * 0.5) * dailyFraction);
      let equity = accountEquity(account, price);
      const initialCapital = Math.max(1000, finite(account.initialCapital, 1000));
      if (equity <= 0 || (equity < initialCapital * 0.035 && account.debt > 0)) {
        const sold = markBankrupt(stock, account, day, price, spreadBps, stats);
        forcedSaleShares += sold;
        bankruptciesThisTick += 1;
        return;
      }

      account.peakEquity = Math.max(finite(account.peakEquity, equity), equity);
      const exposure = targetExposure(account, options, equity);
      const targetShares = equity * exposure / price;
      const delta = targetShares - account.shares;
      const rebalanceFraction = clamp(0.045 + Math.abs(clamp(options.retailSignal, -1, 1)) * 0.055 + Math.random() * 0.025, 0.04, 0.13);

      if (delta > 0 && buyBudget > 0) {
        const requested = Math.min(delta * rebalanceFraction, buyBudget);
        const fillPrice = price * (1 + Math.max(0.00015, spreadBps / 20000));
        const maxDebt = Math.max(0, equity * (finite(account.maxLeverage, 1.25) - 1));
        const availableBorrow = Math.max(0, maxDebt - account.debt);
        const affordable = (Math.max(0, account.cash) + availableBorrow) / (fillPrice * 1.0008);
        const quantity = Math.min(requested, affordable);
        if (quantity > 0) {
          const gross = quantity * fillPrice;
          const commission = Math.max(0.05, gross * 0.0008);
          const totalCost = gross + commission;
          const cashUsed = Math.min(Math.max(0, account.cash), totalCost);
          const borrowing = Math.max(0, totalCost - cashUsed);
          account.cash = Math.max(0, account.cash - cashUsed);
          account.debt += borrowing;
          account.averageCost = account.shares > 0
            ? ((account.averageCost * account.shares) + (fillPrice * quantity)) / (account.shares + quantity)
            : fillPrice;
          account.shares += quantity;
          agentBuys += quantity;
          buyBudget -= quantity;
          account.lastActionDay = day;
        }
      } else if (delta < 0 && sellBudget > 0) {
        const requested = Math.min(Math.abs(delta) * rebalanceFraction, sellBudget);
        const fillPrice = price * (1 - Math.max(0.00015, spreadBps / 20000));
        const sale = settleSale(account, requested, fillPrice, false);
        agentSells += sale.shares;
        sellBudget -= sale.shares;
        if (sale.shares > 0) account.lastActionDay = day;
      }

      equity = accountEquity(account, price);
      const marketValue = account.shares * price;
      const marginRatio = marketValue > 0 ? equity / marketValue : 1;

      if (account.shares > 0 && marginRatio < account.maintenanceRatio && equity > 0) {
        const allowedShares = equity / Math.max(0.05, account.maintenanceRatio) / price;
        const forcedQty = Math.max(0, account.shares - allowedShares);
        const forcedPrice = price * (1 - Math.max(0.0015, spreadBps / 10000 + 0.001));
        const sale = settleSale(account, forcedQty, forcedPrice, true);
        if (sale.shares > 0) {
          forcedSaleShares += sale.shares;
          agentSells += sale.shares;
          marginCallsThisTick += 1;
          account.marginCallCount += 1;
          stats.marginCalls += 1;
          stats.forcedSaleShares += sale.shares;
        }
      }

      equity = accountEquity(account, price);
      if (equity <= 0 || equity < initialCapital * 0.035) {
        const sold = markBankrupt(stock, account, day, price, spreadBps, stats);
        forcedSaleShares += sold;
        agentSells += sold;
        bankruptciesThisTick += 1;
      }
    });

    const backgroundNetRequested = finite(options.backgroundNet, 0);
    const previousBaseShares = Math.max(0, finite(stock.retailBaseShares, 0));
    stock.retailBaseShares = Math.max(0, previousBaseShares + backgroundNetRequested);
    const backgroundNetApplied = stock.retailBaseShares - previousBaseShares;
    const accountShares = sumAccountShares(accounts);
    const institutionalShares = Math.max(0, finite(stock.institutionalLongShares, 0));
    const floatShares = Math.max(1, finite(stock.freeFloatShares, finite(stock.sharesOutstanding, 1)));
    const retailCap = Math.max(0, floatShares * 0.94 - institutionalShares);
    const totalRetail = stock.retailBaseShares + accountShares;

    if (totalRetail > retailCap) {
      stock.retailBaseShares = Math.max(0, retailCap - accountShares);
    }
    stock.retailLongShares = Math.max(0, Math.min(retailCap, stock.retailBaseShares + accountShares));

    const net = agentBuys - agentSells + backgroundNetApplied;
    return {
      net,
      agentBuys,
      agentSells,
      forcedSaleShares,
      bankruptciesThisTick,
      marginCallsThisTick,
      activeAccounts: accounts.filter(account => account.status === 'active').length,
      totalAccounts: accounts.length,
      cumulativeBankruptcies: stats.bankruptcies,
      cumulativeMarginCalls: stats.marginCalls,
      retailLongShares: stock.retailLongShares
    };
  }

  function selfTest() {
    const stock = {
      id: 'RETAIL-TEST',
      price: 100,
      retailLongShares: 400000,
      institutionalLongShares: 250000,
      freeFloatShares: 1000000,
      sharesOutstanding: 1200000
    };
    const result = process(stock, {
      day: 1,
      tickVolume: 1200,
      sessionTicks: 60,
      price: 100,
      retailSignal: 0.65,
      dayMove: 0.02,
      valuationSignal: 0.2,
      qualitySignal: 0.3,
      vwapGap: 0.01,
      rumorPressure: 0.1,
      spreadBps: 8,
      backgroundNet: 0
    });
    const accountsValid = stock.retailAccounts.length === STYLES.length &&
      stock.retailAccounts.every(account => Number.isFinite(account.cash) && Number.isFinite(account.shares) && account.shares >= 0);
    return {
      ok: accountsValid && Number.isFinite(result.net) && result.activeAccounts > 0,
      accounts: stock.retailAccounts.length,
      activeAccounts: result.activeAccounts,
      netShares: result.net
    };
  }

  root.RetailInvestorEngine = {
    version: VERSION,
    ensureAccounts,
    process,
    accountEquity,
    selfTest
  };
})(window);
