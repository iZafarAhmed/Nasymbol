// api/Nasymbols.js

export default async function handler(req, res) {
  // 1. Set CORS headers so your Chrome Extension can access this API
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    // 2. Fetch from Nasdaq with BROWSER HEADERS (Crucial!)
    const response = await fetch('https://api.nasdaq.com/api/quote/list-type/nasdaq100', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Origin': 'https://www.nasdaq.com',
        'Referer': 'https://www.nasdaq.com/',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-site'
      }
    });

    if (!response.ok) {
      throw new Error(`Nasdaq API responded with status: ${response.status}`);
    }

    const data = await response.json();
    
    // 3. Return the data to your extension
    res.status(200).json(data);

  } catch (error) {
    // 4. Log the REAL error to Vercel logs so you can debug it
    console.error('Fetch Error Details:', error);
    
    res.status(500).json({ 
      error: 'Internal server error', 
      message: error.message || 'Failed to fetch data from Nasdaq'
    });
  }
}
