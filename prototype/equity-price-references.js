(function (root) {
  'use strict';

  function positive(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
  }

  function latestRegularClose(stock) {
    if (!stock) return 0;
    const history = Array.isArray(stock.dailyHistory) ? stock.dailyHistory : [];
    for (let i = history.length - 1; i >= 0; i--) {
      const close = positive(history[i]);
      if (close) return close;
    }
    return positive(stock.lastRegularClose) ||
      positive(stock.dayOpen) ||
      positive(stock.price) || 0;
  }

  function previousRegularCloseReference(stock, regularSession) {
    if (!stock) return 0.01;
    const stored = positive(stock.previousRegularClose);
    if (stored) return stored;

    const history = Array.isArray(stock.dailyHistory) ? stock.dailyHistory : [];
    if (regularSession) {
      return latestRegularClose(stock) || 0.01;
    }
    // A legacy save without the explicit reference stores the latest completed
    // close at the end of dailyHistory; the prior element is its comparison base.
    if (history.length > 1) {
      const previous = positive(history[history.length - 2]);
      if (previous) return previous;
    }
    return latestRegularClose(stock) || 0.01;
  }

  function chartPercentReference(options) {
    const input = options || {};
    const stock = input.stock || {};
    const range = String(input.range || 'day');
    const session = String(input.session || 'regular');
    const values = Array.isArray(input.values) ? input.values : [];
    const completedReference = positive(input.previousCloseReference) ||
      previousRegularCloseReference(stock, true);

    if (range !== 'day') {
      // Multi-day and long-range charts measure performance from the first
      // visible observation, not from yesterday's close.
      for (const value of values) {
        const first = positive(value);
        if (first) return first;
      }
      return completedReference;
    }

    if (session === 'premarket' || session === 'overnight') {
      // These are the next session's own price-discovery charts. Their zero
      // point is the most recently completed regular-session close.
      return latestRegularClose(stock) || completedReference;
    }

    // Regular-session and after-hours views keep the day's prior-close basis.
    return completedReference;
  }

  function scaleSplitReferences(stock, priceMultiplier, shareMultiplier) {
    if (!stock) return;
    const priceFactor = positive(priceMultiplier);
    const shareFactor = positive(shareMultiplier);
    if (!priceFactor || !shareFactor) return;

    const scalePrice = value => {
      const number = Number(value);
      return Number.isFinite(number) ? number * priceFactor : value;
    };
    const scaleVolume = value => {
      const number = Number(value);
      return Number.isFinite(number) ? number * shareFactor : value;
    };

    // Scalar prices omitted by the original split adjustment.
    [
      'previousRegularClose', 'lastRegularClose', 'lastAuctionPrice',
      'auctionIndicativePrice', 'luldReferencePrice', 'overnightReferencePrice'
    ].forEach(key => {
      if (stock[key] !== undefined) stock[key] = scalePrice(stock[key]);
    });

    // Per-share price histories and intraday reference series.
    ['dayVwapHistory', 'intradayHistory'].forEach(key => {
      if (Array.isArray(stock[key])) {
        stock[key] = stock[key].map(scalePrice);
      }
    });

    ['premarketTape', 'afterhoursTape', 'overnightTape'].forEach(key => {
      if (!Array.isArray(stock[key])) return;
      stock[key].forEach(point => {
        if (!point || typeof point !== 'object') return;
        if (point.price !== undefined) point.price = scalePrice(point.price);
        if (point.volume !== undefined) point.volume = scaleVolume(point.volume);
        if (point.playerVolume !== undefined) point.playerVolume = scaleVolume(point.playerVolume);
      });
    });

    if (Array.isArray(stock.intradaySessions)) {
      stock.intradaySessions.forEach(session => {
        if (session && Array.isArray(session.prices)) {
          session.prices = session.prices.map(scalePrice);
        }
      });
    }

    if (Array.isArray(stock.dailyKlines)) {
      stock.dailyKlines.forEach(bar => {
        if (!bar || typeof bar !== 'object') return;
        ['open', 'high', 'low', 'close', 'vwap'].forEach(key => {
          if (bar[key] !== undefined) bar[key] = scalePrice(bar[key]);
        });
        if (bar.volume !== undefined) bar.volume = scaleVolume(bar.volume);
      });
    }

    if (stock.currentDailyKline && typeof stock.currentDailyKline === 'object') {
      ['open', 'high', 'low', 'close', 'vwap'].forEach(key => {
        if (stock.currentDailyKline[key] !== undefined) {
          stock.currentDailyKline[key] = scalePrice(stock.currentDailyKline[key]);
        }
      });
      if (stock.currentDailyKline.volume !== undefined) {
        stock.currentDailyKline.volume = scaleVolume(stock.currentDailyKline.volume);
      }
    }

    if (Array.isArray(stock.exchangeTape)) {
      stock.exchangeTape.forEach(print => {
        if (!print || typeof print !== 'object') return;
        if (print.price !== undefined) print.price = scalePrice(print.price);
        if (print.quantity !== undefined) print.quantity = scaleVolume(print.quantity);
      });
    }

    ['dayVolumeHistory', 'dayPlayerVolumeHistory'].forEach(key => {
      if (Array.isArray(stock[key])) stock[key] = stock[key].map(scaleVolume);
    });

    [
      'playerVolumeToday', 'marketParticipantVolume',
      'extendedHoursVolume', 'extendedHoursPlayerVolume',
      'lastExtendedHoursVolume', 'lastExtendedHoursPlayerVolume',
      'lastPlayerVolume', 'lastMarketParticipantVolume', 'lastAuctionVolume'
    ].forEach(key => {
      if (stock[key] !== undefined) stock[key] = scaleVolume(stock[key]);
    });
  }

  root.EquityPriceReferences = {
    latestRegularClose,
    previousRegularCloseReference,
    chartPercentReference,
    scaleSplitReferences
  };
})(typeof window !== 'undefined' ? window : globalThis);
