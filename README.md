# schoolrecord · 생기부 점검

**바로 쓰기: https://chaneww.github.io/schoolrecord/**

나이스에서 저장한 학교생활기록부 PDF를 넣으면

1. 개인정보(이름, 반·번호, 주민등록번호, 주소, 사진, 학교명, 담임명, 출력 정보)를 가린 PDF를 만들고 쪽마다 **학번**을 적습니다.
2. 기재요령에 어긋나는 부분을 **학번별 점검표 PDF**로 만듭니다.

## 개인정보 처리

- PDF 파일은 브라우저 안에서만 처리하며 어디에도 저장하지 않습니다.
- **AI 점검을 켠 경우에만** 개인정보를 지운 글자가 Claude API(Anthropic)로 전송됩니다. 보내기 전에 화면에서 확인할 수 있습니다.
- 자동 가림은 놓칠 수 있습니다(본문 속 친구 이름 등). 모든 쪽을 확인하세요.
- AI 점검을 쓰기 전에 학교·교육청 지침을 확인하세요.
- 실제 생기부 파일은 이 저장소에 올리지 마세요.

## 점검 방식

| 방식 | 잡아내는 것 | 필요한 것 |
|---|---|---|
| 규칙 검사 (항상) | 금지어, 상호명, 영문, 문장 끝, 문장 부호 | 없음 |
| AI 점검 (선택) | 위 항목 + 오탈자, 사실 오류 | 각자의 Claude API 키 (사용량만큼 결제, 구독과 별도) |

지금의 점검 기준은 **중학교** 기준입니다. 규칙 목록은 `js/rules.js`, AI 점검 지시는 `js/ai.js`에 있습니다.
Claude를 직접 쓰는 선생님은 `skill/SKILL.md`를 스킬로 등록해 쓸 수도 있습니다.

## 내 컴퓨터에서 실행

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

브라우저에서 http://localhost:8765 를 엽니다. (`index.html`을 더블 클릭해서 열면 동작하지 않습니다.)

## 시험

`python3 test/make-sample.py`가 지어낸 인물로 된 `test/sample.pdf`를 만듭니다. (macOS의 Chrome 필요)

## 사용한 라이브러리

[pdf.js](https://github.com/mozilla/pdf.js) 3.11.174 (Apache-2.0, `vendor/pdfjs/LICENSE`)
