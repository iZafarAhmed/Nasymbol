module.exports = async function handler(req, res) {
  // Allow your Chrome extension to access this API
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    // Yahoo Finance API (Free, no API key, works perfectly on Vercel)
    const symbols = 'AAPL,MSFT,GOOGL,AMZN,TSLA,NVDA,META';
    const response = await fetch(`https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbols}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      }
    });

    if (!response.ok) throw new Error(`Yahoo API responded with status: ${response.status}`);
    
    const json = await response.json();
    const results = json.quoteResponse?.result || [];

    if (results.length === 0) throw new Error('No data returned from Yahoo Finance');

    // Transform Yahoo data to match your extension's exact expected format
    const records = results.map(stock => {
      const change = stock.regularMarketChange ?? 0;
      const pct = stock.regularMarketChangePercent ?? 0;
      
      return {
        ticker: [stock.symbol, stock.shortName || stock.symbol],
        lastSale: `$${(stock.regularMarketPrice ?? 0).toFixed(2)}`,
        change: `${change >= 0 ? '+' : ''}${change.toFixed(2)}`,
        pctChange: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
        deltaIndicator: change >= 0 ? 'up' : 'down',
        url: `/market-activity/stocks/${stock.symbol.toLowerCase()}`
      };
    });

    // Return the exact structure your extension expects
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
