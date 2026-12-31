// 개인정보 찾기. 좌표는 모두 PDF 좌표(아래가 0).
const Mask = (() => {
  const squash = s => s.replace(/\s/g, '');
  const NAME = /^[가-힣]{2,5}$/;
  const NOT_NAME = new Set(['해당', '사항', '없음', '학년', '학기', '교과', '과목', '담임성명', '성명']);
  const SCHOOL = /(?<![가-힣])([가-힣]{2,12})(초등학교|중학교|고등학교)/g;
  const NOT_SCHOOL = new Set(['우리', '해당', '인근', '다른', '여러', '전국', '상급', '하급', '같은', '지역', '모든', '근처', '주변', '국내', '외국', '일반', '특수', '신설', '소속', '타교', '희망']);
  const RRN = /\d{6}-?[1-8]\d{6}/g;
  const PHONE = /01[016789]-?\d{3,4}-?\d{4}/g;
  const IP = /\d{1,3}\.\d{1,3}\.[\d*]{1,3}\.[\d*]{1,3}/;

  const itemBox = it => ({ x0: it.x - 1, x1: it.x + it.w + 1, y0: it.y - it.h * 0.3, y1: it.y + it.h * 0.95 });

  const ruler = document.createElement('canvas').getContext('2d');
  ruler.font = '100px "AppleMyungjo", "Batang", serif';
  const charWidth = ch => ruler.measureText(ch).width || 50;

  async function readPage(page) {
    const [vx, vy, x1, y1] = page.view;
    const text = await page.getTextContent();
    // 일부 PDF는 띄어쓰기를 제어 문자로 내보낸다
    const items = text.items.map(i => ({ ...i, str: (i.str || '').replace(/[\u0000-\u001f\u00a0]/g, ' ') })).filter(i => i.str.trim()).map(i => {
      const [a, b, c, d, x, y] = i.transform;
      const h = Math.hypot(c, d) || Math.hypot(a, b) || 9;
      return { str: i.str, x, y, w: i.width || h * i.str.length * 0.9, h };
    }).sort((p, q) => q.y - p.y || p.x - q.x);

    const lines = [];
    for (const it of items) {
      let line = lines.find(l => Math.abs(l.y - it.y) <= 2.5);
      if (!line) lines.push(line = { y: it.y, items: [] });
      line.items.push(it);
    }
    for (const line of lines) {
      line.items.sort((p, q) => p.x - q.x);
      // 글자 단위로 쪼개진 PDF가 있어, 붙어 있는 조각은 한 낱말로 합친다
      const words = [];
      for (const it of line.items) {
        const last = words[words.length - 1];
        if (last && it.x - (last.x + last.w) <= it.h * 0.15) {
          last.str += it.str; last.w = it.x + it.w - last.x; last.parts.push(it);
        } else words.push({ ...it, parts: [it] });
      }
      line.items = words;
      line.chars = [];
      words.forEach((word, n) => word.parts.forEach((it, j) => {
        const all = [...it.str];
        // 괄호·숫자·공백은 한글보다 좁으므로 글자 폭을 비례해 나눈다
        const widths = all.map(charWidth);
        const unit = it.w / widths.reduce((a, b) => a + b, 0);
        let x = it.x;
        all.forEach((ch, k) => {
          const x0 = x;
          x += widths[k] * unit;
          line.chars.push({ ch, x0, x1: x, y: it.y, h: it.h, space: /\s/.test(ch), gap: n > 0 && j === 0 && k === 0 });
        });
      }));
      line.solid = line.chars.filter(c => !c.space);
      line.text = line.solid.map(c => c.ch).join('');
      line.spaced = line.chars.map(c => (c.gap ? ' ' : '') + c.ch).join('');
    }
    return { vx, vy, w: x1 - vx, h: y1 - vy, items: lines.flatMap(l => l.items), lines, images: await readImages(page) };
  }

  async function readImages(page) {
    const { OPS, Util } = pdfjsLib;
    const ops = await page.getOperatorList();
    const stack = [], found = [];
    let m = [1, 0, 0, 1, 0, 0];
    ops.fnArray.forEach((fn, i) => {
      const args = ops.argsArray[i];
      if (fn === OPS.save) stack.push(m);
      else if (fn === OPS.restore) m = stack.pop() || m;
      else if (fn === OPS.transform) m = Util.transform(m, args);
      else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (args && args[0]) m = Util.transform(m, args[0]); }
      else if (fn === OPS.paintFormXObjectEnd) m = stack.pop() || m;
      else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
        const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(p => Util.applyTransform(p, m));
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const r = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        if (r.x1 - r.x0 > 8 && r.y1 - r.y0 > 8) found.push(r);
      }
    });
    return found;
  }

  // 표 머리글(label) 아래 같은 열의 글자들
  const below = (page, label, slack = 14, depth = 75) =>
    page.items.filter(o => o.y < label.y - 3 && o.y > label.y - depth && Math.abs((o.x + o.w / 2) - (label.x + label.w / 2)) < slack);

  // 학생 구분과 학번. '학생정보'가 있는 쪽에서 새 학생이 시작한다.
  function findStudents(pages) {
    const students = [];
    pages.forEach((p, pi) => {
      const starts = p.items.some(i => squash(i.str) === '학생정보');
      if (starts || !students.length) students.push({ first: pi, last: pi, id: '' });
      const s = students[students.length - 1];
      s.last = pi;
      if (!s.id) s.id = readId(p);
    });
    return students;
  }

  // 반·번호 머리글 아래의 숫자를 읽는다. 학년 칸은 머리글 높이가 어긋난 양식이 있어 같은 줄의 왼쪽 숫자를 쓴다.
  function readId(page) {
    for (const ban of page.items.filter(i => squash(i.str) === '반')) {
      const num = page.items.find(i => squash(i.str) === '번호' && i.x > ban.x && Math.abs(i.y - ban.y) <= 3);
      if (!num) continue;
      let best = null;
      for (const b of below(page, ban)) {
        if (!/^\d{1,2}$/.test(b.str.trim())) continue;
        const sameRow = o => Math.abs(o.y - b.y) <= 3;
        const n = below(page, num).find(o => sameRow(o) && /^\d{1,2}$/.test(o.str.trim()));
        const g = page.items.filter(o => sameRow(o) && o.x < b.x && /^[1-6]$/.test(o.str.trim())).sort((p, q) => q.x - p.x)[0];
        // 가장 높은 학년 줄이 현재 학년
        if (n && g && (!best || +g.str >= best.g)) best = { g: +g.str, b: b.str.trim(), n: n.str.trim() };
      }
      if (best) return `${best.g}${best.b.padStart(2, '0')}${best.n.padStart(2, '0')}`;
    }
    return '';
  }

  function detect(pages) {
    const names = new Set(), teachers = new Set(), schools = new Set();
    const addName = (set, v) => { v = squash(v); if (NAME.test(v) && !NOT_NAME.has(v)) set.add(v); };
    const boxes = pages.map(page => {
      const out = [];
      for (const line of page.lines) {
        line.items.forEach((it, i) => {
          const s = squash(it.str);
          if (/^성명[:：]?/.test(s)) {
            const rest = s.replace(/^성명[:：]?/, '');
            if (rest) addName(names, rest);
            else { const next = line.items.slice(i + 1).find(o => !/^[:：]$/.test(o.str.trim())); if (next) addName(names, next.str); }
          }
          // '성별 : 남'은 주소가 길어 '학생정보' 칸이 밀려도 가린다
          if (/^성별[:：]?/.test(s)) {
            const next = s.replace(/^성별[:：]?/, '') ? it : line.items.slice(i + 1).find(o => !/^[:：]$/.test(o.str.trim()));
            if (next && /[남여]$/.test(squash(next.str))) out.push({ cat: '학생정보', ...itemBox(next) });
          }
          if (s === '반' || s === '번호') {
            const next = line.items[i + 1];
            if (next && /^\d{1,2}$/.test(next.str.trim()) && next.x - (it.x + it.w) < 60) out.push({ cat: '반·번호', ...itemBox(next) });
            for (const o of below(page, it)) if (/^\d{1,2}$/.test(o.str.trim())) out.push({ cat: '반·번호', ...itemBox(o) });
          }
          if (s === '담임성명' || s === '담임교사' || s === '담임') for (const o of below(page, it, it.w / 2 + 20)) addName(teachers, o.str);
        });
        for (const re of [RRN, PHONE]) for (const m of line.text.matchAll(re)) {
          const cs = line.solid.slice(m.index, m.index + m[0].length);
          out.push({ cat: '주민번호·전화', x0: cs[0].x0 - 1, x1: cs[cs.length - 1].x1 + 1, y0: line.y - cs[0].h * 0.3, y1: line.y + cs[0].h });
        }
        if (IP.test(line.text)) {
          const rs = line.items.map(itemBox);
          out.push({ cat: '출력 정보', x0: Math.min(...rs.map(r => r.x0)), x1: Math.max(...rs.map(r => r.x1)), y0: Math.min(...rs.map(r => r.y0)), y1: Math.max(...rs.map(r => r.y1)) });
        }
        for (const m of line.spaced.matchAll(SCHOOL)) if (!NOT_SCHOOL.has(m[1])) schools.add(m[1] + m[2]);
      }
      // 봉사활동의 '장소 또는 주관기관명': 지역·기관 이름이 드러나므로 칸의 글을 가린다
      for (const org of page.items.filter(i => /^\((학교|개인)\)/.test(squash(i.str)))) {
        for (const o of page.items) {
          const sameRow = Math.abs(o.y - org.y) <= 3 && o.x >= org.x && o.x < org.x + 110 && (o === org || !o.str.trim().startsWith('('));
          const wrapped = o.y < org.y - 3 && o.y > org.y - 16 && Math.abs(o.x - org.x) < 20 && !/^[(\d]/.test(o.str.trim());
          if (sameRow || wrapped) out.push({ cat: '봉사 장소·기관', ...itemBox(o) });
        }
      }
      // '학생정보' 칸의 값(성명·성별·주민번호·주소)
      const label = page.items.find(i => squash(i.str) === '학생정보');
      if (label) {
        const end = page.items.filter(i => i.y < label.y && /^(\d\.)?(인적·)?학적사항$|^특기사항$/.test(squash(i.str))).sort((a, b) => b.y - a.y)[0];
        const bottom = end ? end.y + end.h : label.y - 45;
        // 주소가 여러 줄이면 '성명' 줄이 더 위로 올라간다
        const nameRow = page.items.find(o => /^성명/.test(squash(o.str)) && o.y > label.y);
        const top = Math.max(label.y + 26, nameRow ? nameRow.y + 3 : 0);
        for (const o of page.items) {
          if (o.y > bottom && o.y <= top && o.x > label.x + label.w + 10 && !/^(성명|성별|주민등록번호|주소|생년월일|[:：])[:：]?$/.test(squash(o.str)))
            out.push({ cat: '학생정보', ...itemBox(o) });
        }
      }
      for (const r of page.images) out.push({ cat: '사진·그림', ...r });
      return out;
    });

    const terms = [];
    const add = (text, kind) => { if (text.length >= 2 && !terms.some(t => t.text === text)) terms.push({ text, kind, on: true }); };
    names.forEach(n => add(n, '학생'));
    teachers.forEach(n => add(n, '교사'));
    schools.forEach(n => { add(n, '학교'); add(n.replace(/(초등학교|중학교|고등학교)$/, ''), '학교'); });
    names.forEach(n => { if (n.length >= 3) add(n.slice(n.length === 4 ? 2 : 1), '이름'); });
    return { boxes, terms };
  }

  function termBoxes(page, terms) {
    const out = [];
    for (const line of page.lines) for (const t of terms) {
      if (!t.on) continue;
      const word = squash(t.text);
      for (let i = line.text.indexOf(word); word && i !== -1; i = line.text.indexOf(word, i + word.length)) {
        const cs = line.solid.slice(i, i + word.length);
        const a = cs[0], z = cs[cs.length - 1];
        // 성을 뺀 이름이 낱말 중간에 나오면 다른 낱말의 일부다
        const before = line.chars[line.chars.indexOf(a) - 1];
        if (t.kind === '이름' && before && !a.gap && /[가-힣]/.test(before.ch)) continue;
        if (z.x1 - a.x0 < word.length * a.h * 1.9 + 6) out.push({ cat: '낱말', x0: a.x0 - a.h * 0.15, x1: z.x1 + a.h * 0.15, y0: line.y - a.h * 0.3, y1: line.y + a.h });
      }
    }
    return out;
  }

  // 가림 칸에 걸린 글자를 뺀 줄 목록 (점검에 쓰는 글자)
  function cleanLines(page, boxes) {
    const hidden = c => boxes.some(r => {
      const x = (c.x0 + c.x1) / 2, y = c.y + c.h * 0.35;
      return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
    });
    return page.lines.map(line => line.chars.map(c => (c.gap ? ' ' : '') + (hidden(c) ? '○' : c.ch)).join('').replace(/○{2,}/g, '○○').trim())
      .filter(s => s && !/^[○\s]+$/.test(s));
  }

  return { readPage, findStudents, detect, termBoxes, cleanLines };
})();
