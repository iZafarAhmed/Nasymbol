const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SYMBOLS = [
  'AAPL', 'MSFT', 'GOOGL', 'SPCX', 'ANT', 'AMZN', 'NVDA', 'META', 'TSLA', 'AVGO', 'AMD',
  'NFLX', 'COST', 'PEP', 'ADBE', 'CSCO', 'QCOM', 'TXN', 'INTU', 'AMAT', 'CRM',
  'INTC', 'CMCSA', 'AMGN', 'HON', 'SBUX', 'GILD', 'MDLZ', 'ADI', 'VRTX', 'REGN',
  'LRCX', 'MU', 'KLAC', 'PANW', 'SNPS', 'CDNS', 'ASML', 'MELI', 'MRVL', 'NXPI',
  'ABNB', 'FTNT', 'WDAY', 'TEAM', 'DDOG', 'ZS', 'CRWD', 'MRNA', 'PYPL', 'ADP'
];

// Fallback shares outstanding (billions) — used only if the live quote path fails
const SHARES_B = {
  AAPL: 14.8, MSFT: 7.43, GOOGL: 12.1, GOOG: 12.1, AMZN: 10.6, NVDA: 24.4, META: 2.53,
  TSLA: 3.35, AVGO: 4.75, AMD: 1.62, NFLX: 4.26, COST: 0.443, PEP: 1.37, ADBE: 0.425,
  CSCO: 3.96, QCOM: 1.08, TXN: 0.91, INTU: 0.28, AMAT: 0.80, CRM: 0.94, INTC: 4.6,
  CMCSA: 3.8, AMGN: 0.54, HON: 0.63, SBUX: 1.14, GILD: 1.24, MDLZ: 1.30, ADI: 0.49,
  VRTX: 0.26, REGN: 0.105, LRCX: 1.27, MU: 1.12, KLAC: 0.134, PANW: 0.66, SNPS: 0.15,
  CDNS: 0.27, ASML: 0.39, MELI: 0.05, MRVL: 0.86, NXPI: 0.25, ABNB: 0.62, FTNT: 0.76,
  WDAY: 0.27, TEAM: 0.26, DDOG: 0.34, ZS: 0.15, CRWD: 0.25, MRNA: 0.38, PYPL: 0.99, ADP: 0.41
};

function fmtCap(v) {
  if (!v || !isFinite(v) || v <= 0) return '—';
  if (v >= 1e12) return '$' + (v / 1e12).toFixed(2) + 'T';
  if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
  return '$' + Math.round(v).toLocaleString('en-US');
}
const sign = n => (n >= 0 ? '+' : '') + n.toFixed(2);

let session = null; // reused across warm Vercel invocations

async function getSession() {
  if (session && Date.now() - session.ts < 30 * 60 * 1000) return session;
  const cookieRes = await fetch('https://fc.yahoo.com', {
    headers: { 'User-Agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(6000)
  });
  const cookie = (cookieRes.headers.get('set-cookie') || '').split(';')[0];
  if (!cookie) throw new Error('No Yahoo cookie issued');
  const crumbRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
    headers: { 'User-Agent': UA, Cookie: cookie }, signal: AbortSignal.timeout(6000)
  });
  if (!crumbRes.ok) throw new Error('Crumb request failed: ' + crumbRes.status);
  const crumb = (await crumbRes.text()).trim();
  if (!crumb || crumb.length > 40 || crumb.includes('<')) throw new Error('Invalid crumb');
  session = { cookie, crumb, ts: Date.now() };
  return session;
}

// Primary path: ONE request for all 50 symbols, includes live marketCap
async function fetchAllQuotes() {
  const s = await getSession();
  const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${SYMBOLS.join(',')}&crumb=${encodeURIComponent(s.crumb)}`;
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, Cookie: s.cookie, Accept: 'application/json' },
    signal: AbortSignal.timeout(9000)
  });
  if (r.status === 401 || r.status === 403) { session = null; throw new Error('Quote auth ' + r.status); }
  if (!r.ok) throw new Error('Quote status ' + r.status);
  const j = await r.json();
  const list = j.quoteResponse && j.quoteResponse.result;
  if (!Array.isArray(list) || !list.length) throw new Error('Quote returned empty');

  return list.map(q => {
    const price = q.regularMarketPrice ?? 0;
    const ch = q.regularMarketChange ?? 0;
    const pct = q.regularMarketChangePercent ?? 0;
    const capRaw = Number(q.marketCap) || 0; // raw number kept for sorting
    return {
      ticker: [q.symbol, q.shortName || q.longName || q.symbol],
      lastSale: '$' + price.toFixed(2),
      change: sign(ch),
      pctChange: sign(pct) + '%',
      deltaIndicator: ch >= 0 ? 'up' : 'down',
      marketCap: fmtCap(capRaw),
      marketCapRaw: capRaw,
      url: '/market-activity/stocks/' + q.symbol.toLowerCase()
    };
  });
}

// Fallback path: your proven v8/chart endpoint, market cap = price × shares
async function fetchChartFallback() {
  async function fetchStock(symbol) {
    const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`${symbol} failed: ${response.status}`);
    const json = await response.json();
    const meta = json.chart?.result?.[0]?.meta;
    if (!meta) throw new Error(`No data for ${symbol}`);
    const price = meta.regularMarketPrice ?? 0;
    const prevClose = meta.chartPreviousClose ?? price;
    const change = price - prevClose;
    const pct = prevClose !== 0 ? (change / prevClose) * 100 : 0;
    const capRaw = price * (SHARES_B[symbol] || 0) * 1e9;
    return {
      ticker: [symbol, meta.shortName || meta.longName || symbol],
      lastSale: '$' + price.toFixed(2),
      change: sign(change),
      pctChange: sign(pct) + '%',
      deltaIndicator: change >= 0 ? 'up' : 'down',
      marketCap: fmtCap(capRaw),
      marketCapRaw: capRaw,
      url: '/market-activity/stocks/' + symbol.toLowerCase()
    };
  }

  const records = [];
  for (let i = 0; i < SYMBOLS.length; i += 10) {
    const batch = SYMBOLS.slice(i, i + 10);
    const results = await Promise.allSettled(batch.map(fetchStock));
    results.forEach(r => {
      if (r.status === 'fulfilled') records.push(r.value);
      else console.error('Skipped stock:', r.reason?.message);
    });
  }
  return records;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    let records;
    try {
      records = await fetchAllQuotes();
    } catch (err) {
      console.error('Quote path failed, using chart fallback:', err.message);
      records = await fetchChartFallback();
    }
    if (!records.length) throw new Error('Could not fetch any stock data');

    // Sort by market cap: highest → lowest (unknown caps sink to the bottom)
    records.sort((a, b) => (b.marketCapRaw || 0) - (a.marketCapRaw || 0));

    res.status(200).json({
      data: {
        date: `Data as of ${new Date().toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' })} ET`,
        records
      }
    });
  } catch (error) {
    console.error('API Fetch Error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
}
