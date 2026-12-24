# PC 로컬 AI 설정

AI 비서의 `이 PC 로컬 AI 사용`은 Ollama와 `qwen2.5:3b` 모델을 사용합니다. Qwen 2.5 3B 모델 파일은 약 1.9GB입니다. 모델을 내려받은 뒤 일상 대화의 질문과 저장 기억은 PC의 Ollama에 직접 전달됩니다.

## 처음 한 번 설정

1. Windows용 Ollama를 공식 사이트에서 설치합니다: https://ollama.com/download/windows
2. PowerShell에서 모델을 내려받습니다:

   ```powershell
   ollama pull qwen2.5:3b
   ```

3. Ollama가 실행 중인지 확인하고 AI 비서를 `http://localhost:8889`로 엽니다.
4. 오른쪽의 **답변 방식 → 이 PC 로컬 AI 사용**을 켭니다.

브라우저에서 Ollama 연결이 차단되면 Windows 사용자 환경 변수 `OLLAMA_ORIGINS`에 `http://localhost:8889`를 추가한 뒤 Ollama를 다시 시작합니다. Ollama는 Windows에서 환경 변수를 읽어 서버를 설정합니다.

## 동작 범위

- 기억은 현재 브라우저 프로필의 PC 로컬 저장소에 유지되며, 기억 관리에서 수정·삭제할 수 있습니다.
- 로컬 대화의 질문·기억을 Gemini로 보내지 않습니다. 로컬 모드에서는 Google 웹 검색도 사용할 수 없습니다.
- 날씨·뉴스·시세 조회와 예약 시스템 연결은 기능 특성상 기존 데이터 제공처 또는 예약 시스템에 연결할 수 있습니다.
- 로컬 모드는 `localhost`에서만 켤 수 있습니다. Netlify 배포 주소에서는 Gemini 답변 모드를 사용합니다.
- 모델은 기본 5분 뒤 메모리에서 내려옵니다. Ollama는 사용하지 않는 모델을 기본 5분 뒤 메모리에서 내립니다.
