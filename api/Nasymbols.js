module.exports = async function handler(req, res) {
  // Allow your Chrome extension to access this API
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const symbols = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'NVDA', 'META'];
    
    // Fetch all stocks in parallel using Yahoo's OPEN v8 chart endpoint
    const promises = symbols.map(async (symbol) => {
      const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'application/json'
        }
      });

      if (!response.ok) throw new Error(`Yahoo API error for ${symbol}: ${response.status}`);
      
      const json = await response.json();
      const meta = json.chart?.result?.[0]?.meta;
      
      if (!meta) throw new Error(`No data found for ${symbol}`);

      const price = meta.regularMarketPrice ?? 0;
      const prevClose = meta.chartPreviousClose ?? price;
      const change = price - prevClose;
      const pct = prevClose !== 0 ? (change / prevClose) * 100 : 0;

      // Format exactly how your Chrome extension expects it
      return {
        ticker: [symbol, meta.shortName || meta.longName || symbol],
        lastSale: `$${price.toFixed(2)}`,
        change: `${change >= 0 ? '+' : ''}${change.toFixed(2)}`,
        pctChange: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
        deltaIndicator: change >= 0 ? 'up' : 'down',
        url: `/market-activity/stocks/${symbol.toLowerCase()}`
      };
    });

    // Wait for all 7 stocks to load
    const records = await Promise.all(promises);

    res.status(200).json({
      data: {
        date: `Data as of ${new Date().toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' })} ET`,
        records: records
      }
    });

  } catch (error) {
    console.error('API Fetch Error:', error);
    res.status(500).json({ 
      error: 'Internal server error', 
      message: error.message 
    });
  }
}
