exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return { statusCode: 405, body: "Method not allowed" };
  try {
    const response = await fetch("https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko", { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!response.ok) throw new Error(`News feed returned ${response.status}`);
    const xml = await response.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map(([, item]) => {
      const read = (tag) => {
        const match = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`));
        return match ? match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim() : "";
      };
      return { title: read("title"), link: read("link") };
    }).filter(x => x.title && x.link);
    return { statusCode: 200, headers: { "Cache-Control": "public, max-age=600" }, body: JSON.stringify({ items }) };
  } catch (error) {
    console.error(error);
    return { statusCode: 502, body: JSON.stringify({ error: "뉴스를 불러오지 못했어요." }) };
  }
};
