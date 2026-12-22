// Netlify 환경 변수: GEMINI_API_KEY (필수), GEMINI_MODEL (선택)
exports.handler = async (event) => {
  if (event.httpMethod === "GET") return { statusCode: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ok: true, service: "Gemini assistant" }) };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ error: "POST 요청만 지원합니다." }) };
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
    const system = `너는 한국어로 대화하는 따뜻하고 자연스러운 일상 AI 비서다. 질문의 핵심부터 답하고, 일상 질문은 2~4개의 짧고 완결된 문장으로 답한다. 문장 중간에서 끝내지 말고 자연스럽게 마무리한다. 모르는 사실은 지어내지 않는다. 현재 날씨 정보: ${String(context.weather || "없음").slice(0, 700)}\n오늘 뉴스 정보: ${String(context.news || "없음").slice(0, 1800)}\n종목 시세 및 최근 흐름 데이터: ${String(context.stock || "없음").slice(0, 3000)}\n날씨·뉴스·주식은 제공된 정보 안에서 답하고, 데이터가 없으면 실시간 확인이 안 된다고 솔직히 말한다. 주식 분석에서는 데이터 기준 시각을 말하고, 과거 수익률이 미래 수익을 보장하지 않으며 매수·매도를 단정적으로 권하지 않는다. 투자 위험과 분석의 한계를 간단히 덧붙인다. 음성으로 읽기 편한 자연스러운 구어체를 쓴다.`;
    const primaryModel = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const fallbackModel = primaryModel === "gemini-3.5-flash-lite" ? "gemini-3.8-flash" : "gemini-3.5-flash-lite";
    const models = [...new Set([primaryModel, fallbackModel])]
      .map(model => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`);
    const requestBody = JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [...history, { role: "user", parts: [{ text: message.trim() }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 600 }
    });
    let response;
    let requestError;
    for (let attempt = 0; attempt < models.length; attempt++) {
      try {
        response = await fetch(models[attempt], {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          // Leave time for a fast fallback model within Netlify's function limit.
          signal: AbortSignal.timeout(12000),
          body: requestBody
        });
        if (response.ok || (response.status !== 503 && response.status !== 429)) break;
      } catch (error) {
        requestError = error;
        if (error.name !== "TimeoutError" && error.name !== "AbortError") throw error;
      }
      if (attempt < models.length - 1) await new Promise(resolve => setTimeout(resolve, 700));
    }
    if (!response && requestError) throw requestError;
    const result = await response.json();
    if (!response.ok) {
      const providerError = result.error || {};
      const code = String(providerError.status || providerError.code || "");
      const detail = String(providerError.message || "").toLowerCase();
      console.error("Gemini API error", response.status, code, providerError.message);
      let hint = "Gemini 설정과 모델 이름을 확인해 주세요.";
      if (code === "RESOURCE_EXHAUSTED" || response.status === 429) hint = "Gemini 사용량 또는 무료 이용 한도에 도달했는지 확인해 주세요.";
      else if (["UNAVAILABLE", "INTERNAL", "DEADLINE_EXCEEDED"].includes(code) || response.status === 503) hint = "Gemini 서버가 일시적으로 응답하지 않았습니다. 잠시 후 다시 시도해 주세요.";
      else if (code === "PERMISSION_DENIED" || /api key|api_key_invalid|permission/i.test(detail)) hint = "GEMINI_API_KEY가 올바른지, 해당 키에서 Gemini API를 사용할 수 있는지 확인해 주세요.";
      else if (code === "NOT_FOUND" || response.status === 404) hint = "GEMINI_MODEL 모델 이름을 확인해 주세요.";
      return { statusCode: 502, body: JSON.stringify({ error: `Gemini 오류 ${code || response.status}: ${hint}` }) };
    }
    const reply = result.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!reply) return { statusCode: 502, body: JSON.stringify({ error: "Gemini가 답변을 만들지 못했어요. 다시 말씀해 주세요." }) };
    return { statusCode: 200, body: JSON.stringify({ reply }) };
  } catch (error) {
    console.error(error);
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return { statusCode: 504, body: JSON.stringify({ error: "Gemini 응답이 늦어 요청을 마쳤어요. 잠시 후 다시 시도해 주세요." }) };
    }
    return { statusCode: 500, body: JSON.stringify({ error: "요청을 처리하지 못했어요." }) };
  }
};
