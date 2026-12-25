const fetchNews = async (event) => {
  const started = Date.now();
  const log = step => console.log(`[news] ${step} ${Date.now() - started}ms`);
  if (event.httpMethod !== "GET") return { statusCode: 405, body: "Method not allowed" };
  try {
    const query = String(event.queryStringParameters?.q || "").trim().slice(0, 80);
    const feedUrl = query
      ? `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`
      : "https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko";
    log("요청 시작");
    const response = await fetch(feedUrl, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`News feed returned ${response.status}`);
    log(`응답 ${response.status}`);
    const xml = await response.text();
    log(`본문 ${xml.length}자`);
    const decode = value => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map(([, item]) => {
      const read = (tag) => {
        const match = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`));
        return match ? decode(match[1]) : "";
      };
      return { title: read("title"), link: read("link"), publishedAt: read("pubDate"), source: read("source") };
    }).filter(x => x.title && x.link);
    return { statusCode: 200, headers: { "Cache-Control": query ? "public, max-age=120" : "public, max-age=600" }, body: JSON.stringify({ query, items }) };
  } catch (error) {
    console.error(error);
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    return { statusCode: timedOut ? 504 : 502, body: JSON.stringify({ error: timedOut ? "뉴스 검색이 오래 걸려 중단했어요. 잠시 후 다시 시도해 주세요." : "실시간 뉴스 검색에 실패했어요. 네트워크 연결을 확인해 주세요." }) };
  }
};

// 어떤 이유로든 멈추면 12초 뒤에 504로 끝냄 (Netlify 30초 제한 전에)
exports.handler = async (event) => {
  let timer;
  const limit = new Promise(resolve => {
    timer = setTimeout(() => {
      console.error("[news] 12초 초과로 중단");
      resolve({ statusCode: 504, body: JSON.stringify({ error: "뉴스 검색이 오래 걸려 중단했어요. 잠시 후 다시 시도해 주세요." }) });
    }, 12000);
  });
  try {
    return await Promise.race([fetchNews(event), limit]);
  } finally {
    clearTimeout(timer);
  }
};