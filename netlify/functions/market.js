const stock = require("./stock");

const INDEXES = [
  { label: "코스피", symbol: "^KS11" },
  { label: "코스닥", symbol: "^KQ11" },
  { label: "S&P 500", symbol: "^GSPC" },
  { label: "나스닥 종합", symbol: "^IXIC" },
  { label: "다우존스", symbol: "^DJI" },
];

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return { statusCode: 405, body: JSON.stringify({ error: "GET 요청만 지원합니다." }) };
  }

  try {
    const results = await Promise.allSettled(INDEXES.map(async (index) => {
      const response = await stock.handler({
        httpMethod: "GET",
        queryStringParameters: { q: index.symbol, quoteOnly: "1" },
      });
      if (response.statusCode !== 200) throw new Error(`시세 조회 실패: ${index.label}`);
      const quote = JSON.parse(response.body);
      return {
        ...index,
        value: quote.price,
        changePercent: quote.returns?.["1거래일"] ?? null,
        asOf: quote.asOf,
        source: quote.source,
      };
    }));
    const indexes = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
    if (!indexes.some((index) => index.label === "코스피" || index.label === "코스닥")) {
      throw new Error("국내 지수 데이터를 가져오지 못했습니다.");
    }

    return {
      statusCode: 200,
      headers: { "Cache-Control": "public, max-age=60" },
      body: JSON.stringify({
        indexes,
        unavailable: results.flatMap((result, i) => result.status === "rejected" ? [INDEXES[i].label] : []),
        updatedAt: new Intl.DateTimeFormat("ko-KR", {
          timeZone: "Asia/Seoul",
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date()),
        sourceNote: "Yahoo Finance 공개 시세 피드. 시장 휴장 중에는 최근 거래일 기준입니다.",
      }),
    };
  } catch (error) {
    console.error("Market index lookup failed", error.message);
    return { statusCode: 502, body: JSON.stringify({ error: "시장 지수를 가져오지 못했어요. 잠시 후 다시 시도해 주세요." }) };
  }
};
