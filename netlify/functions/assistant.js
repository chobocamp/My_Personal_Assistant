// Netlify 환경 변수: GEMINI_API_KEY (필수), GEMINI_MODEL (선택)
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "Method not allowed" };
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { statusCode: 503, body: JSON.stringify({ error: "Netlify 환경 변수에 GEMINI_API_KEY를 설정해 주세요." }) };

  try {
    const { message, context = {} } = JSON.parse(event.body || "{}");
    if (typeof message !== "string" || !message.trim() || message.length > 2000) {
      return { statusCode: 400, body: JSON.stringify({ error: "메시지를 확인해 주세요." }) };
    }

    const history = Array.isArray(context.history)
      ? context.history.slice(-8)
          .filter(x => ["user", "assistant"].includes(x.role) && typeof x.content === "string")
          .map(x => ({ role: x.role === "assistant" ? "model" : "user", parts: [{ text: x.content.slice(0, 2000) }] }))
      : [];
    const system = `너는 한국어로 대화하는 따뜻하고 자연스러운 일상 AI 비서다. 질문에는 핵심부터 친근하게 답하고, 모르는 사실을 지어내지 않는다. 현재 날씨 정보: ${String(context.weather || "없음").slice(0, 1000)}\n오늘 뉴스 정보: ${String(context.news || "없음").slice(0, 3000)}\n종목 시세 및 최근 흐름 데이터: ${String(context.stock || "없음").slice(0, 5000)}\n날씨·뉴스·주식은 제공된 정보 안에서 답하고, 데이터가 없으면 실시간 확인이 안 된다고 솔직히 말한다. 주식 분석에서는 데이터 기준 시각을 말하고, 과거 수익률이 미래 수익을 보장하지 않으며 매수·매도를 단정적으로 권하지 않는다. 투자 위험과 분석의 한계를 간단히 덧붙인다. 답변은 음성으로 읽기 편하게 간결하게 쓴다.`;
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || "gemini-3.8-flash")}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [...history, { role: "user", parts: [{ text: message.trim() }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 500 }
      })
    });
    const result = await response.json();
    if (!response.ok) {
      console.error("Gemini API error", response.status, result.error?.message);
      return { statusCode: 502, body: JSON.stringify({ error: "Gemini 응답을 받지 못했어요. API 키와 사용 한도를 확인해 주세요." }) };
    }
    const reply = result.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!reply) return { statusCode: 502, body: JSON.stringify({ error: "Gemini가 답변을 만들지 못했어요. 다시 말씀해 주세요." }) };
    return { statusCode: 200, body: JSON.stringify({ reply }) };
  } catch (error) {
    console.error(error);
    return { statusCode: 500, body: JSON.stringify({ error: "요청을 처리하지 못했어요." }) };
  }
};
