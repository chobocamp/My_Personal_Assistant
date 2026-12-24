(function () {
  const OLLAMA_URL = "http://127.0.0.1:11434/api/chat";
  const MODEL = "qwen2.5:3b";

  window.askLocalAssistant = async function (message, context = {}) {
    if (context.webSearch) {
      throw new Error("PC 로컬 모드에서는 웹 검색을 하지 않아요. 웹 검색이 필요하면 답변 방식을 Gemini로 바꿔 주세요.");
    }
    const memory = Array.isArray(context.memory) ? context.memory : [];
    const system = [
      "너는 이 PC 안에서만 실행되는 한국어 개인 비서다.",
      "사용자의 저장 기억을 근거로 대화하고, 기억에 없는 주소·전화번호·최신 사실을 추측해 만들지 않는다.",
      "기억 내용이 질문과 무관하면 억지로 언급하지 않는다. 답변은 자연스러운 한국어 2~4문장으로 짧게 한다.",
      "현재 날씨 참고: " + String(context.weather || "없음").slice(0, 700),
      "뉴스 참고: " + String(context.news || "없음").slice(0, 1200),
      "시세 참고: " + String(context.stock || "없음").slice(0, 1800),
      "시장 참고: " + JSON.stringify(context.market || "없음").slice(0, 1800),
      "이 PC에 저장된 기억:\n" + (memory.length ? memory.map((item, index) => `${index + 1}. ${String(item).slice(0, 500)}`).join("\n") : "저장된 기억 없음"),
      "예약·차단기 제어는 연결 기능을 통해 처리해야 한다. 직접 처리했다고 말하지 않는다."
    ].join("\n\n");
    const history = Array.isArray(context.history) ? context.history.slice(-8)
      .filter(item => ["user", "assistant"].includes(item.role) && typeof item.content === "string")
      .map(item => ({ role: item.role, content: item.content.slice(0, 1200) })) : [];
    let response;
    try {
      response = await fetch(OLLAMA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          stream: false,
          keep_alive: "5m",
          options: { num_ctx: 4096, num_predict: 320, temperature: 0.65 },
          messages: [{ role: "system", content: system }, ...history, { role: "user", content: message }]
        }),
        signal: AbortSignal.timeout(120000)
      });
    } catch (error) {
      if (error.name === "TimeoutError") throw new Error("PC 로컬 AI 응답이 늦어요. Ollama가 실행 중인지, 다른 프로그램을 닫아 메모리를 확보했는지 확인해 주세요.");
      throw new Error("PC 로컬 AI(Ollama)에 연결하지 못했어요. Ollama 설치·실행 여부와 qwen2.5:3b 모델 다운로드를 확인해 주세요.");
    }
    let result;
    try { result = await response.json(); } catch (error) { throw new Error("PC 로컬 AI가 올바른 응답을 보내지 않았어요."); }
    if (!response.ok) throw new Error(result.error || `PC 로컬 AI 오류 (HTTP ${response.status})`);
    const reply = String(result.message?.content || "").trim();
    if (!reply) throw new Error("PC 로컬 AI가 답변을 만들지 못했어요. 다시 말씀해 주세요.");
    return { reply, sources: [] };
  };
})();
