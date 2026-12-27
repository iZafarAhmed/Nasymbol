module.exports = async function handler(req, res) {
  // Allow your Chrome extension to access this API
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  // Cache results on Vercel's CDN for 60s (matches your extension's refresh)
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');

  if (req.method === 'OPTIONS') return res.status(200).end();

  // 50 popular Nasdaq stocks
  const symbols = [
    'AAPL', 'MSFT', 'GOOGL', 'SPCX', 'AMZN', 'ANT', 'NVDA', 'META', 'TSLA', 'AVGO', 'AMD',
    'NFLX', 'COST', 'PEP', 'ADBE', 'CSCO', 'QCOM', 'TXN', 'INTU', 'AMAT', 'CRM',
    'INTC', 'CMCSA', 'AMGN', 'HON', 'SBUX', 'GILD', 'MDLZ', 'ADI', 'VRTX', 'REGN',
    'LRCX', 'MU', 'KLAC', 'PANW', 'SNPS', 'CDNS', 'ASML', 'MELI', 'MRVL', 'NXPI',
    'ABNB', 'FTNT', 'WDAY', 'TEAM', 'DDOG', 'ZS', 'CRWD', 'MRNA', 'PYPL', 'ADP'
  ];

  // Fetch a single stock from Yahoo's open v8 chart endpoint
  async function fetchStock(symbol) {
    const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      },
      signal: AbortSignal.timeout(8000) // Don't let one slow stock hang everything
    });

    if (!response.ok) throw new Error(`${symbol} failed: ${response.status}`);

    const json = await response.json();
    const meta = json.chart?.result?.[0]?.meta;
    if (!meta) throw new Error(`No data for ${symbol}`);

    const price = meta.regularMarketPrice ?? 0;
    const prevClose = meta.chartPreviousClose ?? price;
    const change = price - prevClose;
    const pct = prevClose !== 0 ? (change / prevClose) * 100 : 0;

    return {
      ticker: [symbol, meta.shortName || meta.longName || symbol],
      lastSale: `$${price.toFixed(2)}`,
      change: `${change >= 0 ? '+' : ''}${change.toFixed(2)}`,
      pctChange: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
      deltaIndicator: change >= 0 ? 'up' : 'down',
      url: `/market-activity/stocks/${symbol.toLowerCase()}`
    };
  }

  try {
    const records = [];
    const batchSize = 10; // 5 batches of 10 = 50 stocks

    for (let i = 0; i < symbols.length; i += batchSize) {
      const batch = symbols.slice(i, i + batchSize);
      const results = await Promise.allSettled(batch.map(fetchStock));

      results.forEach(result => {
        if (result.status === 'fulfilled') {
          records.push(result.value);
        } else {
          console.error('Skipped stock:', result.reason?.message);
        }
      });
    }

    if (records.length === 0) throw new Error('Could not fetch any stock data');

    res.status(200).json({
      data: {
        date: `Data as of ${new Date().toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' })} ET`,
        records: records
      }
    });

  } catch (error) {
    console.error('API Fetch Error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
}
