(() => {
  "use strict";
  const PIN_KEY = "today-assistant-pin-hash-v1";
  const SESSION_KEY = "today-assistant-unlocked-v1";

  const style = document.createElement("style");
  style.textContent = `#assistant-lock{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:20px;background:#f5f7f5f2;backdrop-filter:blur(8px)}#assistant-lock[hidden]{display:none}#assistant-lock .lock-card{width:min(100%,390px);padding:28px;border:1px solid #e1e9e3;border-radius:20px;background:#fff;box-shadow:0 20px 60px #183b2822}#assistant-lock h2{margin:0 0 8px;font:700 22px/1.3 Inter,Pretendard,'Malgun Gothic',sans-serif;color:#182723}#assistant-lock p{color:#66756d;font:13px/1.55 Inter,Pretendard,'Malgun Gothic',sans-serif}#assistant-lock input{width:100%;height:48px;margin:10px 0;border:1px solid #cad8ce;border-radius:11px;padding:0 12px;letter-spacing:.2em;font:inherit}#assistant-lock button{width:100%;height:46px;border:0;border-radius:11px;background:#176b50;color:white;font:700 15px Inter,Pretendard,'Malgun Gothic',sans-serif;cursor:pointer}#assistant-lock-message{min-height:20px;color:#a43d2a}`;
  document.head.append(style);

  const overlay = document.createElement("div");
  overlay.id = "assistant-lock";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "assistant-lock-title");
  overlay.innerHTML = `<form class="lock-card" id="assistant-lock-form"><h2 id="assistant-lock-title">AI 비서 잠금</h2><p id="assistant-lock-help"></p><input id="assistant-lock-pin" type="password" inputmode="numeric" pattern="[0-9]{6,12}" minlength="6" maxlength="12" autocomplete="current-password" aria-label="AI 비서 PIN" required><button id="assistant-lock-submit" type="submit"></button><p id="assistant-lock-message" aria-live="polite"></p></form>`;
  document.body.append(overlay);

  const form = overlay.querySelector("#assistant-lock-form");
  const input = overlay.querySelector("#assistant-lock-pin");
  const help = overlay.querySelector("#assistant-lock-help");
  const message = overlay.querySelector("#assistant-lock-message");
  const button = overlay.querySelector("#assistant-lock-submit");
  const savedPin = localStorage.getItem(PIN_KEY);

  if (sessionStorage.getItem(SESSION_KEY) === "1") {
    overlay.hidden = true;
  } else {
    overlay.hidden = false;
    help.textContent = savedPin
      ? "이 브라우저에서 설정한 6자리 PIN을 입력하세요."
      : "이 PC에서 사용할 숫자 6자리 PIN을 처음 한 번 설정하세요.";
    button.textContent = savedPin ? "잠금 해제" : "PIN 설정하고 시작";
    input.focus();
  }

  async function digest(value) {
    const bytes = new TextEncoder().encode(value);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = input.value;
    if (!/^\d{6,12}$/.test(value)) {
      message.textContent = "숫자 6~12자리로 입력해 주세요.";
      return;
    }
    try {
      const expected = localStorage.getItem(PIN_KEY);
      const actual = await digest(value);
      if (expected && actual !== expected) {
        message.textContent = "PIN이 맞지 않습니다.";
        input.select();
        return;
      }
      if (!expected) localStorage.setItem(PIN_KEY, actual);
      sessionStorage.setItem(SESSION_KEY, "1");
      input.value = "";
      overlay.hidden = true;
    } catch (error) {
      message.textContent = "이 브라우저에서 PIN 저장을 사용할 수 없습니다.";
    }
  });
})();
