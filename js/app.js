(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const PREVIEW = 1.3, OUT = 1.7;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';

  let S = null; // {name, doc, pages, students, auto, terms, cats, manual, termHits, views, results}
  let loading = 0;

  const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };

  /* ---------- 파일 ---------- */
  const drop = $('drop');
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', e => e.dataTransfer.files[0] && load(e.dataTransfer.files[0]));
  $('file').addEventListener('change', e => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ''; });

  async function load(file) {
    const token = ++loading;
    S = null;
    $('step-mask').hidden = $('step-check').hidden = true;
    $('status').className = '';
    $('status').textContent = '살펴보는 중…';
    $('bar').hidden = false;
    try {
      const doc = await pdfjsLib.getDocument({
        data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false,
        cMapUrl: 'vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: 'vendor/pdfjs/standard_fonts/',
      }).promise;
      const pages = [];
      for (let p = 1; p <= doc.numPages; p++) {
        pages.push(await Mask.readPage(await doc.getPage(p)));
        $('bar').value = p / doc.numPages;
      }
      if (token !== loading) return;
      const { boxes, terms } = Mask.detect(pages);
      S = { name: file.name.replace(/\.pdf$/i, ''), doc, pages, students: Mask.findStudents(pages), auto: boxes, terms, cats: {}, manual: pages.map(() => []), views: [], results: null };
      for (const b of boxes.flat()) S.cats[b.cat] = true;
      computeHits();
      S.terms = S.terms.filter(t => t.count > 0);
      const noText = pages.every(p => !p.items.length);
      $('status').textContent = noText ? '글자를 찾지 못했습니다. 스캔한 PDF는 직접 네모를 그려 가려야 하며 점검은 할 수 없습니다.' : `${doc.numPages}쪽 · 학생 ${S.students.length}명`;
      $('status').className = noText ? 'err' : '';
      renderStudents(); renderChips(); buildPages();
      $('step-mask').hidden = false;
      $('step-check').hidden = noText;
      resetCheck();
    } catch (e) {
      console.error(e);
      $('status').className = 'err';
      $('status').textContent = e?.name === 'PasswordException' ? '암호가 걸린 PDF입니다. 암호를 풀고 다시 넣어 주세요.' : 'PDF를 읽지 못했습니다.';
    } finally {
      if (token === loading) $('bar').hidden = true;
    }
  }

  /* ---------- 가림 ---------- */
  function computeHits() {
    for (const t of S.terms) t.count = 0;
    S.termHits = S.pages.map(p => S.terms.flatMap(t => { const hits = Mask.termBoxes(p, [{ ...t, on: true }]); t.count += hits.length; return t.on ? hits : []; }));
  }
  const boxes = pi => [...S.auto[pi].filter(b => S.cats[b.cat]), ...S.termHits[pi], ...S.manual[pi]];
  const studentOf = pi => S.students.find(s => pi >= s.first && pi <= s.last);

  function renderStudents() {
    $('students').replaceChildren(...S.students.map(s => {
      const input = el('input', { type: 'text', value: s.id, placeholder: '예: 30407', inputMode: 'numeric', ariaLabel: '학번' });
      input.addEventListener('input', () => { s.id = input.value.trim(); for (let i = s.first; i <= s.last; i++) paint(i); resetCheck(); });
      return el('tr', {}, el('td', { textContent: s.first === s.last ? `${s.first + 1}` : `${s.first + 1}–${s.last + 1}` }), el('td', {}, input));
    }));
  }

  function renderChips() {
    const chip = (label, on, change) => {
      const box = el('input', { type: 'checkbox', checked: on });
      box.addEventListener('change', () => { change(box.checked); refresh(); });
      return el('label', {}, box, label);
    };
    $('chips').replaceChildren(
      ...Object.keys(S.cats).map(c => chip(c, S.cats[c], v => S.cats[c] = v)),
      ...S.terms.map(t => chip(`${t.kind} ${t.text} (${t.count})`, t.on, v => t.on = v)),
    );
  }

  function refresh() { computeHits(); S.pages.forEach((_, i) => paint(i)); resetCheck(); }

  function addWords() {
    if (!S) return;
    for (const text of $('custom').value.split(/[,，、]/).map(w => w.trim()).filter(Boolean))
      if (!S.terms.some(t => t.text === text)) S.terms.push({ text, kind: '추가', on: true });
    $('custom').value = '';
    refresh(); renderChips();
  }
  $('add').addEventListener('click', addWords);
  $('custom').addEventListener('keydown', e => e.key === 'Enter' && addWords());

  async function render(pi, scale) {
    const page = await S.doc.getPage(pi + 1);
    const viewport = page.getViewport({ scale });
    const cv = el('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
    await page.render({ canvasContext: cv.getContext('2d'), viewport }).promise;
    return { cv, viewport };
  }

  // 원본 그림 위에 가림 칸과 학번을 그린다. preview면 직접 그린 칸에 파란 테두리.
  function compose(target, pi, base, preview) {
    const g = target.getContext('2d'), { viewport } = base;
    g.drawImage(base.cv, 0, 0);
    for (const r of boxes(pi)) {
      const [ax, ay, bx, by] = viewport.convertToViewportRectangle([r.x0, r.y0, r.x1, r.y1]);
      const x = Math.min(ax, bx), y = Math.min(ay, by), w = Math.abs(bx - ax), h = Math.abs(by - ay);
      g.fillStyle = '#000'; g.fillRect(x, y, w, h);
      if (preview && r.manual) { g.strokeStyle = '#2457e6'; g.lineWidth = 3; g.strokeRect(x, y, w, h); }
    }
    const id = studentOf(pi)?.id;
    if (id) {
      const size = Math.round(11 * viewport.scale), label = `학번 ${id}`;
      g.font = `700 ${size}px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
      const w = g.measureText(label).width + size, x = target.width - w - size;
      g.fillStyle = '#fff'; g.fillRect(x, size * 0.5, w, size * 1.6);
      g.strokeStyle = '#000'; g.lineWidth = 1; g.strokeRect(x, size * 0.5, w, size * 1.6);
      g.fillStyle = '#000'; g.textBaseline = 'middle'; g.fillText(label, x + size / 2, size * 1.3);
    }
  }

  function paint(pi) { const v = S.views[pi]; if (v?.base) compose(v.cv, pi, v.base, true); }

  function buildPages() {
    const state = S;
    const seen = new IntersectionObserver(entries => entries.forEach(async e => {
      if (!e.isIntersecting || state !== S) return;
      seen.unobserve(e.target);
      const pi = +e.target.dataset.pi, v = S.views[pi];
      const base = await render(pi, PREVIEW);
      if (state !== S) return;
      v.base = base; v.cv.width = base.cv.width; v.cv.height = base.cv.height;
      paint(pi);
    }), { root: $('pages'), rootMargin: '500px' });

    $('pages').replaceChildren(...S.pages.map((p, pi) => {
      const cv = el('canvas', { width: Math.round(p.w), height: Math.round(p.h) });
      const box = el('div', { className: 'page' }, cv);
      box.dataset.pi = pi;
      S.views[pi] = { cv };
      attachDrawing(cv, pi);
      seen.observe(box);
      return box;
    }));
  }

  function attachDrawing(cv, pi) {
    let start = null;
    const point = e => {
      const r = cv.getBoundingClientRect(), v = S.views[pi];
      return v.base.viewport.convertToPdfPoint((e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height);
    };
    cv.addEventListener('pointerdown', e => { if (e.button === 0 && S.views[pi].base) { start = point(e); cv.setPointerCapture(e.pointerId); } });
    cv.addEventListener('pointerup', e => {
      if (!start) return;
      const [x, y] = point(e), [sx, sy] = start;
      start = null;
      if (Math.abs(x - sx) > 3 && Math.abs(y - sy) > 3) {
        S.manual[pi].push({ manual: true, x0: Math.min(x, sx), x1: Math.max(x, sx), y0: Math.min(y, sy), y1: Math.max(y, sy) });
      } else {
        const i = S.manual[pi].findIndex(r => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
        if (i < 0) return;
        S.manual[pi].splice(i, 1);
      }
      paint(pi); resetCheck();
    });
  }

  $('save-pdf').addEventListener('click', async () => {
    const button = $('save-pdf');
    button.disabled = true;
    try {
      const out = [];
      for (let pi = 0; pi < S.pages.length; pi++) {
        button.textContent = `만드는 중 ${pi + 1}/${S.pages.length}`;
        const base = await render(pi, OUT);
        const cv = el('canvas', { width: base.cv.width, height: base.cv.height });
        compose(cv, pi, base, false);
        out.push(await PdfOut.fromCanvas(cv, base.viewport.width / OUT, base.viewport.height / OUT));
        base.cv.width = cv.width = 0;
      }
      // 원본 파일 이름에는 학생 이름이 들어 있을 수 있어 쓰지 않는다
      PdfOut.download(PdfOut.build(out), '생기부_가림.pdf');
    } catch (e) {
      console.error(e); alert('PDF를 만들지 못했습니다.');
    } finally {
      button.disabled = false; button.textContent = '가린 PDF 내려받기';
    }
  });

  /* ---------- 점검 ---------- */
  const studentLabel = (s, i) => s.id || `학생${i + 1}`;
  // 학생별 가린 글자. 쪽 번호는 그 학생 안에서 1부터.
  function studentPages(s) {
    return S.pages.slice(s.first, s.last + 1).map((p, k) => ({ page: k + 1, lines: Mask.cleanLines(p, boxes(s.first + k)) }));
  }
  const textOf = s => studentPages(s).map(p => `[${p.page}쪽]\n${p.lines.join('\n')}`).join('\n');

  function resetCheck() {
    if (!S) return;
    S.results = null;
    $('results').replaceChildren();
    $('save-report').hidden = true;
    $('check-status').textContent = '';
    $('agree').checked = false;
    if ($('sent').open) showSent();
  }
  const showSent = () => { $('sent-text').textContent = S ? S.students.map((s, i) => `=== 학생 ${i + 1} ===\n${textOf(s)}`).join('\n\n') : ''; };
  $('sent').addEventListener('toggle', () => $('sent').open && showSent());
  $('use-ai').addEventListener('change', e => { $('ai-box').hidden = !e.target.checked; });

  $('run').addEventListener('click', async () => {
    const useAi = $('use-ai').checked, key = $('key').value.trim(), model = $('model').value;
    const status = $('check-status');
    status.className = 'err';
    if (useAi && !key) { status.textContent = 'API 키를 넣어 주세요.'; return; }
    if (useAi && !$('agree').checked) { status.textContent = '보낼 글자를 확인하고 확인란에 표시해 주세요.'; return; }
    status.className = '';
    const state = S;
    $('run').disabled = true;
    const results = [];
    // 확인한 글자 그대로 쓰도록 시작할 때 한 번에 뽑아 둔다
    const inputs = state.students.map(s => ({ pages: studentPages(s), text: textOf(s) }));
    try {
      for (const [i, s] of state.students.entries()) {
        status.textContent = `점검 중 ${i + 1}/${state.students.length}${useAi ? ' (AI는 학생마다 1분 안팎 걸릴 수 있습니다)' : ''}`;
        const rows = Rules.sections(inputs[i].pages);
        const r = { id: studentLabel(s, i), pages: s.last - s.first + 1, findings: Rules.check(rows), error: '' };
        if (useAi) {
          try {
            const found = await AI.check(key, model, inputs[i].text);
            const all = rows.map(x => x.text).join('').replace(/\s/g, '');
            for (const f of found) {
              if (!all.includes(f.current.replace(/\s/g, ''))) { f.severity = '검토'; f.reason += ' (원문 확인 필요)'; }
              // 규칙 검사와 겹치면 AI 결과를 남긴다
              r.findings = r.findings.filter(o => !(o.page === f.page && o.current.replace(/\s/g, '').includes(f.current.replace(/\s/g, ''))));
            }
            r.findings.push(...found);
          } catch (e) { r.error = e.message; }
        }
        if (state !== S) return;
        r.findings.sort((a, b) => a.page - b.page);
        results.push(r);
      }
      state.results = results;
      showResults(results);
    } finally {
      $('run').disabled = false;
    }
  });

  function showResults(results) {
    const total = results.reduce((a, r) => a + r.findings.length, 0);
    const failed = results.filter(r => r.error);
    $('check-status').className = failed.length ? 'err' : '';
    $('check-status').textContent = `점검 끝 · 확인할 항목 ${total}건` + (failed.length ? ` · AI 점검 실패 ${failed.length}명 (${failed[0].error})` : '');
    $('results').replaceChildren(...results.flatMap(r => {
      const head = el('h3', { textContent: `학번 ${r.id} · ${r.findings.length}건` });
      if (!r.findings.length) return [head, el('p', { className: 'help', textContent: '수정 사항 없음' })];
      const rows = r.findings.map(f => el('tr', {},
        el('td', { textContent: `${f.page}/${r.pages}` }),
        el('td', { textContent: f.severity, className: f.severity === '필수' ? 'sev-must' : 'sev-check' }),
        el('td', { className: 'old', textContent: f.current }),
        el('td', {}, el('b', { textContent: f.fixed }), el('div', { className: 'help', textContent: f.reason }))));
      return [head, el('table', {}, el('thead', {}, el('tr', {}, ...['쪽', '구분', '현재', '수정'].map(t => el('th', { textContent: t })))), el('tbody', {}, ...rows))];
    }));
    $('save-report').hidden = false;
  }

  $('save-report').addEventListener('click', async () => {
    if (S?.results) PdfOut.download(await PdfOut.report(S.results), '생기부_점검표.pdf');
  });
})();
