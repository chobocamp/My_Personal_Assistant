// Uses the existing GEMINI_API_KEY to generate natural Korean speech.
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: JSON.stringify({ error: "POST 요청만 지원합니다." }) };
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { statusCode: 503, body: JSON.stringify({ error: "GEMINI_API_KEY 환경 변수를 확인해 주세요." }) };

  try {
    const { text } = JSON.parse(event.body || "{}");
    if (typeof text !== "string" || !text.trim() || text.length > 1500) {
      return { statusCode: 400, body: JSON.stringify({ error: "음성으로 읽을 문장을 확인해 주세요." }) };
    }

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(24000),
      body: JSON.stringify({
        model: "gemini-3.8-flash-lite-tts",
        input: [{
          type: "user_input",
          content: [{
            type: "text",
            text: text.trim(),
            annotations: [{ type: "speech_metadata", style: "Speak naturally in Korean with a warm, friendly, conversational tone and a moderate pace." }]
          }]
        }],
        response_format: { type: "audio", mime_type: "audio/wav", sample_rate: 24000 },
        generation_config: { speech_config: [{ voice: "Kore" }] }
      })
    });
    const result = await response.json();
    if (!response.ok) {
      const providerError = result.error || {};
      console.error("Gemini TTS error", response.status, providerError.status, providerError.message);
      return { statusCode: 502, body: JSON.stringify({ error: `Gemini 음성 생성 오류: ${providerError.message || response.statusText}` }) };
    }

    const audio = result.output_audio?.data || result.steps?.filter(step => step.type === "model_output").flatMap(step => step.content || []).find(part => part.type === "audio")?.data;
    if (!audio) return { statusCode: 502, body: JSON.stringify({ error: "Gemini가 음성 파일을 돌려주지 않았어요." }) };
    return { statusCode: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio, mimeType: "audio/wav" }) };
  } catch (error) {
    console.error("Gemini TTS request failed", error.name, error.message);
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    return { statusCode: timedOut ? 504 : 500, body: JSON.stringify({ error: timedOut ? "음성 생성이 오래 걸려 중단했어요. 다시 눌러 주세요." : "음성을 만들지 못했어요." }) };
  }
};
