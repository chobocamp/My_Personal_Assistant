// 환경변수: GOOGLE_TTS_KEY(API 키), ASSISTANT_PASS(본인만 아는 암호)
exports.handler = async (event) => {
  const { GOOGLE_TTS_KEY, ASSISTANT_PASS } = process.env;
  if (event.httpMethod !== "POST") return { statusCode: 405 };
  if (!ASSISTANT_PASS || event.headers["x-pass"] !== ASSISTANT_PASS) return { statusCode: 401 };
  try {
    const { text } = JSON.parse(event.body || "{}");
    if (typeof text !== "string" || !text || text.length > 300) return { statusCode: 400 };
    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE_TTS_KEY },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "ko-KR", name: "ko-KR-Chirp3-HD-Kore" }, // 남성: ko-KR-Chirp3-HD-Charon
        audioConfig: { audioEncoding: "MP3" }
      })
    });
    if (!res.ok) { console.error(await res.text()); return { statusCode: 502 }; }
    const { audioContent } = await res.json();
    return { statusCode: 200, body: audioContent }; // base64 MP3
  } catch (e) {
    console.error(e);
    return { statusCode: 500 };
  }
};
