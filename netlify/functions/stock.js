const { inflateRawSync } = require("node:zlib");
const headers = { "User-Agent": "Mozilla/5.0 (compatible; AssistantStockInfo/1.0)", Accept: "application/json" };
let dartCompanies;

async function json(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`Quote source returned ${response.status}`);
  return response.json();
}

async function dartCompanyCodes(apiKey) {
  if (dartCompanies) return dartCompanies;
  const response = await fetch(`https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key=${encodeURIComponent(apiKey)}`, { headers });
  if (!response.ok) throw new Error(`DART company list returned ${response.status}`);
  const zip = Buffer.from(await response.arrayBuffer());
  let xml;
  for (let pos = 0; pos < zip.length - 46; pos++) {
    if (zip.readUInt32LE(pos) !== 0x02014b50) continue;
    const method = zip.readUInt16LE(pos + 10), packedSize = zip.readUInt32LE(pos + 20);
    const nameLength = zip.readUInt16LE(pos + 28), extraLength = zip.readUInt16LE(pos + 30), commentLength = zip.readUInt16LE(pos + 32);
    const name = zip.subarray(pos + 46, pos + 46 + nameLength).toString("utf8");
    if (name.toLowerCase().endsWith("corpcode.xml")) {
      const local = zip.readUInt32LE(pos + 42), localName = zip.readUInt16LE(local + 26), localExtra = zip.readUInt16LE(local + 28);
      const start = local + 30 + localName + localExtra, body = zip.subarray(start, start + packedSize);
      xml = (method === 8 ? inflateRawSync(body) : body).toString("utf8");
      break;
    }
    pos += 45 + nameLength + extraLength + commentLength;
  }
  if (!xml) throw new Error("DART company code archive could not be read");
  dartCompanies = new Map();
  for (const [, item] of xml.matchAll(/<list>([\s\S]*?)<\/list>/g)) {
    const get = tag => item.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`))?.[1] || "";
    const code = get("stock_code").trim(), corp = get("corp_code").trim(), name = get("corp_name").trim();
    if (code && corp) dartCompanies.set(code, { corp, name });
  }
  return dartCompanies;
}

async function companyFinancials(symbol) {
  const apiKey = process.env.DART_API_KEY;
  const match = symbol.match(/^(\d{6})\.(?:KS|KQ)$/i);
  if (!apiKey) return { financials: [], financialsNote: "DART_API_KEY 미설정: 국내 상장사 재무제표 연결 전이며 주가 흐름만 조회했습니다." };
  if (!match) return { financials: [], financialsNote: "공식 재무제표 조회는 국내 상장 종목만 지원합니다." };
  const company = (await dartCompanyCodes(apiKey)).get(match[1]);
  if (!company) return { financials: [], financialsNote: "DART에서 이 종목의 회사 코드를 찾지 못했습니다." };

  const years = [];
  for (let year = new Date().getFullYear() - 1; year >= new Date().getFullYear() - 4 && years.length < 3; year--) {
    let rows = [];
    for (const fsDiv of ["CFS", "OFS"]) {
      const url = `https://opendart.fss.or.kr/api/fnlttSinglAcntAll.json?crtfc_key=${encodeURIComponent(apiKey)}&corp_code=${company.corp}&bsns_year=${year}&reprt_code=11011&fs_div=${fsDiv}`;
      const data = await json(url);
      if (data.status === "000" && Array.isArray(data.list)) { rows = data.list; break; }
    }
    if (!rows.length) continue;
    const account = (names, statements) => {
      const accepted = new Set(statements);
      const row = rows.find(x => accepted.has(x.sj_div) && names.includes(String(x.account_nm || "").replace(/\s/g, "")));
      return row ? { name: row.account_nm, current: row.thstrm_amount, previous: row.frmtrm_amount, unit: row.currency || "KRW" } : null;
    };
    years.push({
      year, basis: "연결 우선, 미제공 시 별도", currency: "KRW",
      revenue: account(["매출액", "수익(매출액)", "영업수익"], ["IS", "CIS"]),
      operatingProfit: account(["영업이익", "영업이익(손실)"], ["IS", "CIS"]),
      netIncome: account(["당기순이익", "당기순이익(손실)", "분기순이익"], ["IS", "CIS"]),
      assets: account(["자산총계"], ["BS"]),
      liabilities: account(["부채총계"], ["BS"]),
      equity: account(["자본총계"], ["BS"]),
      operatingCashFlow: account(["영업활동현금흐름"], ["CF"])
    });
  }
  return { financials: years, financialsNote: years.length ? `OpenDART 사업보고서 기준. 연결재무제표 우선, 자료가 없으면 별도재무제표 사용. ${company.name}` : "최근 사업연도 재무제표가 DART에서 아직 제공되지 않았습니다." };
}

exports.handler = async event => {
  if (event.httpMethod !== "GET") return { statusCode: 405, body: "Method not allowed" };
  const query = String(event.queryStringParameters?.q || "").trim().slice(0, 60);
  const quoteOnly = event.queryStringParameters?.quoteOnly === "1";
  if (!query) return { statusCode: 400, body: JSON.stringify({ error: "종목명이나 종목 코드를 입력해 주세요." }) };

  try {
    let symbol;
    if (/^\d{6}$/.test(query)) symbol = `${query}.KS`;
    else if (/^[A-Za-z0-9.^=_-]{1,20}$/.test(query) && /[A-Za-z.]/.test(query)) symbol = query.toUpperCase();
    else {
      const search = await json(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`);
      const equities = (search.quotes || []).filter(item => item.quoteType === "EQUITY" && item.symbol);
      const equity = /[가-힣]/.test(query)
        ? equities.find(item => /\.(?:KS|KQ)$/i.test(item.symbol)) || equities[0]
        : equities[0];
      if (!equity) return { statusCode: 404, body: JSON.stringify({ error: "종목을 찾지 못했어요. 정확한 종목명이나 코드로 다시 검색해 주세요." }) };
      symbol = equity.symbol;
    }

    const chart = await json(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${quoteOnly ? "5d" : "1y"}&interval=1d&events=div%2Csplits`);
    const result = chart.chart?.result?.[0];
    if (!result) return { statusCode: 404, body: JSON.stringify({ error: "이 종목의 최근 시세를 찾지 못했어요." }) };
    const meta = result.meta || {};
    const closes = (result.indicators?.quote?.[0]?.close || []).filter(Number.isFinite);
    const price = Number.isFinite(meta.regularMarketPrice) ? meta.regularMarketPrice : closes.at(-1);
    if (!Number.isFinite(price) || !closes.length) throw new Error("No recent quote data");
    const change = days => {
      const before = closes[Math.max(0, closes.length - days - 1)];
      return before ? Number(((price / before - 1) * 100).toFixed(2)) : null;
    };
    const stamp = meta.regularMarketTime || result.timestamp?.at(-1) || Math.floor(Date.now() / 1000);
    const currency = meta.currency || "";
    const formattedPrice = price.toLocaleString("en-US", { maximumFractionDigits: 2 });
    const priceText = currency === "KRW" ? `${formattedPrice}원` : `${currency === "USD" ? "$" : ""}${formattedPrice}${currency && currency !== "USD" ? ` ${currency}` : ""}`;
    const name = meta.longName || meta.shortName || symbol;
    const asOf = new Date(stamp * 1000).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
    const prices = closes.slice(-252);
    let fundamentals;
    if (quoteOnly) fundamentals = { financials: [], financialsNote: "현재 시세 조회" };
    else {
      try { fundamentals = await companyFinancials(symbol); }
      catch (error) {
        console.error("DART financial lookup failed", error.message);
        fundamentals = { financials: [], financialsNote: "DART 재무제표 조회에 실패했습니다. 주가와 가격 흐름만 분석합니다." };
      }
    }
    const quote = {
      name, symbol, currency, price, priceText, asOf,
      returns: { "1거래일": change(1), "1주": change(5), "1개월": change(21), "3개월": change(63), "6개월": change(126) },
      yearHigh: Math.max(...prices), yearLow: Math.min(...prices),
      volume: result.indicators?.quote?.[0]?.volume?.filter(Number.isFinite).at(-1) ?? null,
      source: "Yahoo Finance 공개 시세 피드",
      ...fundamentals
    };
    return { statusCode: 200, headers: { "Cache-Control": "public, max-age=60" }, body: JSON.stringify(quote) };
  } catch (error) {
    console.error("Stock quote lookup failed", error.message);
    return { statusCode: 502, body: JSON.stringify({ error: "시세를 가져오지 못했어요. 잠시 후 다시 시도해 주세요." }) };
  }
};
