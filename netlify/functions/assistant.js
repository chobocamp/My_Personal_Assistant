// Netlify 환경 변수: GEMINI_API_KEY (필수), GEMINI_MODEL (선택)
// ANTHROPIC_API_KEY (선택, 유료: 한도 초과 시 Claude 웹 검색), ANTHROPIC_MODEL (선택)
// GROQ_API_KEY (선택: 제미나이 사용량 소진 시 Groq 무료 요금제로 전환), GROQ_MODEL (선택)

// 제미나이 한도 초과 때 쓰는 Claude 호출 (웹 검색 가능)
async function askClaude({ apiKey, system, history, message, webSearch }) {
  const messages = history
    .map(x => ({ role: x.role === "model" ? "assistant" : "user", content: x.parts[0].text }))
    .filter(x => x.content.trim());
  while (messages[0]?.role === "assistant") messages.shift();
  messages.push({ role: "user", content: message });

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    signal: AbortSignal.timeout(18000),
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      max_tokens: 2000,
      output_config: { effort: "low" },
      system,
      messages,
      ...(webSearch ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2 }] } : {})
    })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`Claude API ${response.status}: ${result.error?.message || ""}`);
  const blocks = (result.content || []).filter(b => b.type === "text");
  const reply = blocks.map(b => b.text).join("").trim();
  if (!reply) throw new Error("Claude returned no text");
  const sources = [...new Map(blocks.flatMap(b => b.citations || []).filter(c => c.url)
    .map(c => [c.url, { title: String(c.title || c.url).slice(0, 200), url: c.url }])).values()].slice(0, 5);
  return { reply, sources };
}

// 제미나이 한도 초과 때 쓰는 Groq 호출 (검색 질문은 Groq 내장 웹 검색 사용)
async function askGroq({ apiKey, system, history, message, webSearch }) {
  const call = async (search, note) => {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(search ? 16000 : 8000),
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: system + note },
          // 무료 한도(분당 토큰)를 아끼려고 최근 대화만 짧게 보냄
          ...history.slice(-4).map(x => ({ role: x.role === "model" ? "assistant" : "user", content: x.parts[0].text.slice(0, 500) })),
          { role: "user", content: message }
        ],
        reasoning_effort: "low",
        max_completion_tokens: 1500,
        ...(search ? { tools: [{ type: "browser_search" }], tool_choice: "required" } : {})
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`Groq API ${response.status}: ${result.error?.message || ""}`);
    // 검색 결과에 붙는 【0†L2】 같은 출처 표시는 음성으로 읽지 않게 지움
    const reply = String(result.choices?.[0]?.message?.content || "").replace(/【[^】]*】/g, "").trim();
    if (!reply) throw new Error("Groq returned no text");
    return { reply, sources: [] };
  };

  if (webSearch) {
    try { return await call(true, ""); }
    catch (error) { console.error("Groq web search failed:", error.message); }
  }
  return call(false, webSearch ? "\n지금은 웹 검색에 실패했다. 확인할 수 없는 내용은 추측하지 말고 검색하지 못했다고 말한다." : "");
}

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
    const nowKorea = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "full", timeStyle: "short" }).format(new Date());
    const memory = Array.isArray(context.memory) ? context.memory.filter(x => typeof x === "string").slice(0, 30).map(x => x.slice(0, 500)).join("\n") : "";
    const system = `너는 한국어로 대화하는 따뜻하고 자연스러운 일상 AI 비서다. 대화 기록과 저장된 기억을 먼저 참고해 후속 질문의 지시어가 무엇을 가리키는지 판단한다. 사용자가 다시 물으면 직전 요청을 다시 수행하고, 앞서 답한 내용을 이어 묻는다면 맥락을 유지한다. 질문의 핵심부터 답하고, 일상 질문은 2~4개의 짧고 완결된 문장으로 답한다. 문장 중간에서 끝내지 말고 자연스럽게 마무리한다. 필요한 정보가 빠졌으면 막연히 거절하지 말고 핵심만 한 가지 되묻는다. 모르는 사실은 지어내지 않는다. 웹 검색 자료가 제공되면 검색 결과를 근거로 답하고, 확인되지 않은 세부 정보나 개인적 평판은 추측하지 않는다. 사용자가 기억을 수정하거나 삭제해 달라고 하면, 현재 대화에서 그렇게 처리할 수 없으므로 기억 관리 화면에서 직접 수정·삭제하도록 안내한다. 현재 한국 시각은 ${nowKorea}이다. 사용자가 현재 시각을 물으면 이 시각을 알려준다. 사용자가 직접 저장한 참고 기억(사실이 바뀌었거나 서로 모순되면 최근 사용자 발화를 우선):\n${memory || "저장된 기억 없음"}\n현재 날씨 정보: ${String(context.weather || "없음").slice(0, 700)}\n오늘 뉴스 정보: ${String(context.news || "없음").slice(0, 1800)}\n현재 국내외 증시 지수 데이터: ${JSON.stringify(context.market || "없음").slice(0, 2500)}\n종목 시세 및 최근 흐름 데이터: ${String(context.stock || "없음").slice(0, 3000)}\n날씨·뉴스·주식은 제공된 정보 안에서 답하고, 데이터가 없으면 실시간 확인이 안 된다고 솔직히 말한다. 오늘 증시 질문에는 코스피·코스닥 등 국내 지수의 최신 값과 등락률, 기준 시각을 먼저 설명하고 해외 지수와 관련 뉴스를 함께 비교해 상승·하락 요인을 분석한다. 장이 닫힌 시간에는 장중 실시간 값이라고 말하지 말고 최근 거래일 종가 기준임을 밝힌다. 미래 방향은 가능한 시나리오와 위험 요인으로 설명하고 상승·하락을 확정적으로 예측하지 않는다. 주식 분석에서는 데이터 기준 시각을 말하고, 과거 수익률이 미래 수익을 보장하지 않으며 매수·매도를 단정적으로 권하지 않는다. 투자 위험과 분석의 한계를 간단히 덧붙인다. 음성으로 읽기 편한 자연스러운 구어체를 쓴다.`;
    const primaryModel = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const fallbackModel = primaryModel === "gemini-3.5-flash-lite" ? "gemini-3.8-flash" : "gemini-3.5-flash-lite";
    const models = [...new Set([primaryModel, fallbackModel])]
      .map(model => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`);
    const requestBody = JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [...history, { role: "user", parts: [{ text: message.trim() }] }],
        ...(context.webSearch === true ? { tools: [{ google_search: {} }] } : {}),
        generationConfig: { temperature: 0.7, maxOutputTokens: 600 }
    });
    let response;
    let requestError;
    let quotaExceeded = false;
    for (let attempt = 0; attempt < models.length; attempt++) {
      try {
        response = await fetch(models[attempt], {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          // Leave time for a fast fallback model within Netlify's function limit.
          signal: AbortSignal.timeout(12000),
          body: requestBody
        });
        if (response.status === 429) quotaExceeded = true;
        if (response.ok || (response.status !== 503 && response.status !== 429)) break;
      } catch (error) {
        requestError = error;
        if (error.name !== "TimeoutError" && error.name !== "AbortError") throw error;
      }
      if (attempt < models.length - 1) await new Promise(resolve => setTimeout(resolve, 700));
    }

    // 제미나이 사용량 초과(429): Claude(키가 있으면) → Groq 순서로 전환
    const backups = [
      ["Claude", process.env.ANTHROPIC_API_KEY, askClaude],
      ["Groq", process.env.GROQ_API_KEY, askGroq]
    ].filter(([, key]) => key);
    if (quotaExceeded && !response?.ok && backups.length) {
      for (const [name, key, ask] of backups) {
        try {
          const answer = await ask({ apiKey: key, system, history, message: message.trim(), webSearch: context.webSearch === true });
          console.log(`Gemini quota exceeded: answered by ${name}`);
          return { statusCode: 200, body: JSON.stringify(answer) };
        } catch (error) {
          console.error(error.message);
        }
      }
      return { statusCode: 502, body: JSON.stringify({ error: "Gemini 사용량이 초과됐고 예비 AI 연결도 실패했어요. API 키와 잔액을 확인해 주세요." }) };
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
    const candidate = result.candidates?.[0];
    const reply = candidate?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!reply) return { statusCode: 502, body: JSON.stringify({ error: "Gemini가 답변을 만들지 못했어요. 다시 말씀해 주세요." }) };
    const sources = (candidate?.groundingMetadata?.groundingChunks || [])
      .map(chunk => chunk.web)
      .filter(web => web?.uri)
      .slice(0, 5)
      .map(web => ({ title: String(web.title || web.uri).slice(0, 200), url: web.uri }));
    return { statusCode: 200, body: JSON.stringify({ reply, sources }) };
  } catch (error) {
    console.error(error);
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return { statusCode: 504, body: JSON.stringify({ error: "Gemini 응답이 늦어 요청을 마쳤어요. 잠시 후 다시 시도해 주세요." }) };
    }
    return { statusCode: 500, body: JSON.stringify({ error: "요청을 처리하지 못했어요." }) };
  }
};