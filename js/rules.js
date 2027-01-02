// 전송 없이 하는 규칙 검사. 목록을 고치면 검사 항목이 바뀝니다.
const Rules = (() => {
  // [정규식, 구분, 이유, 바꿀 말]
  const LIST = [
    [/대회/g, '필수', "'대회' 용어와 대회 참여 사실은 적을 수 없음", '삭제 또는 교내 활동 이름으로 수정'],
    [/장학생|장학금/g, '필수', '장학 관련 내용 기재 금지', '삭제'],
    [/방과\s?후\s?학교/g, '필수', '방과후학교 기재 금지', '삭제'],
    [/논문|도서\s?출간|특허|지식\s?재산권/g, '필수', '논문·출간·지식재산권 기재 금지', '삭제'],
    [/모의고사|학력평가|토익|토플|텝스|HSK|JLPT/g, '필수', '모의고사·공인어학시험 기재 금지', '삭제'],
    [/어학\s?연수|해외\s?봉사/g, '필수', '해외 활동 기재 금지', '삭제'],
    [/[가-힣]{2,}대학교/g, '필수', '구체적인 대학명 기재 금지', '대학'],
    [/유튜브|구글|네이버|카카오톡|카카오|인스타그램|페이스북|틱톡|넷플릭스|아이패드|갤럭시|패들렛|캔바|카훗|챗\s?GPT|제미나이|미리캔버스|띵커벨|멘티미터/g, '필수', '상호명·상표 기재 금지', '일반 명칭으로 수정'],
    [/[A-Za-z][A-Za-z0-9+#]*/g, '검토', '영문 표기는 가능한 한 한글로 작성', '한글 표기'],
    [/(습니다|었다|였다|았다|한다|했다|이다)\./g, '검토', '명사형 종결(~함, ~임)이 아님', '명사형 종결'],
    [/\.\.|,,| ,/g, '검토', '문장 부호 오류', '부호 정리'],
  ];
  // 학교명·대회명이 원래 들어가는 영역은 검사하지 않음
  const SKIP = /인적|학적|출결|수상|자격증|인증/;
  const HEADING = /^\s*[1-9]\.\s*(인적|학적|출결|수상|자격|창의적|교과|독서|자유학기|행동)[^0-9]{0,20}$/;

  // 성적표의 성취도(A~E, P)는 영문 표기가 아님
  const GRADES = [
    /(?<=\d\/\d+(?:\.\d+)?(?:\s?\([\d.]+\))?\s+)[A-E](?![A-Za-z])/g, // 67/66.6 D 381
    /(?<=^|\s)P(?=\s|$)/g, // 이수 여부 P
    /(?<=^.{0,30}(?:체육|음악|미술).{0,20}\s)[A-E](?=\s*$)/g, // 1 체육 체육 A
  ];
  const blankGrades = text => GRADES.reduce((t, re) => t.replace(re, ' '), text);

  // pages: [{page, lines}]. 영역 제목을 따라가며 줄마다 영역을 붙인다.
  function sections(pages) {
    let area = '';
    return pages.flatMap(p => p.lines.map(text => {
      if (HEADING.test(text)) area = text.replace(/^\s*\d\.\s*/, '').trim();
      return { page: p.page, area, text };
    }));
  }

  function check(rows) {
    const out = [];
    for (const row of rows) {
      if (SKIP.test(row.area) || HEADING.test(row.text)) continue;
      const seen = new Set();
      const text = blankGrades(row.text); // 길이가 같아 위치는 그대로
      for (const [re, severity, reason, fixed] of LIST) {
        for (const m of text.matchAll(re)) {
          if (seen.has(m[0])) continue;
          seen.add(m[0]);
          const current = row.text.slice(Math.max(0, m.index - 12), m.index + m[0].length + 12);
          out.push({ page: row.page, severity, area: row.area || '기타', current, fixed: `'${m[0].trim()}' → ${fixed}`, reason });
        }
      }
    }
    return out;
  }
  return { sections, check };
})();
