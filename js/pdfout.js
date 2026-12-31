// 캔버스들을 그림만 든 PDF로 묶는다 (글자 정보가 남지 않는다).
const PdfOut = (() => {
  async function fromCanvas(canvas, w, h) {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.82));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), pw: canvas.width, ph: canvas.height, w, h };
  }

  function build(pages) {
    const enc = new TextEncoder(), chunks = [], offsets = [];
    let pos = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); pos += b.length; };
    const obj = (id, ...parts) => { offsets[id] = pos; put(`${id} 0 obj\n`); parts.forEach(put); put('\nendobj\n'); };
    put('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`);
    pages.forEach((p, i) => {
      const id = 3 + i * 3, w = p.w.toFixed(2), h = p.h.toFixed(2);
      const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
      obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
      obj(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
      obj(id + 2, `<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`, p.bytes, '\nendstream');
    });
    const total = 3 + pages.length * 3, xref = pos;
    put(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let id = 1; id < total; id++) put(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // 점검표: A4 가로를 캔버스에 그린다. students: [{id, pages, findings, error}]
  async function report(students) {
    const W = 1754, H = 1240, M = 70, pages = [];
    const FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
    let cv, g, y;
    const font = (size, bold) => { g.font = `${bold ? 700 : 400} ${size}px ${FONT}`; };
    const flush = async () => { if (cv) pages.push(await fromCanvas(cv, 842, 595)); };
    const newPage = async () => {
      await flush();
      cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      g.textBaseline = 'top'; y = M;
    };
    const wrap = (text, width) => {
      const lines = [''];
      for (const ch of String(text)) {
        if (ch === '\n') lines.push('');
        else if (g.measureText(lines[lines.length - 1] + ch).width > width) lines.push(ch);
        else lines[lines.length - 1] += ch;
      }
      return lines;
    };
    // cells: [{text, color, bold}]
    const layout = (cells, widths) => {
      const drawn = cells.map((c, i) => { font(21, c.bold); return { ...c, lines: wrap(c.text, widths[i] - 20) }; });
      return { drawn, widths, height: Math.max(...drawn.map(c => c.lines.length)) * 30 + 18 };
    };
    const paint = ({ drawn, widths, height }, fill) => {
      let x = M;
      if (fill) { g.fillStyle = fill; g.fillRect(M, y, W - M * 2, height); }
      drawn.forEach((c, i) => {
        font(21, c.bold); g.fillStyle = c.color || '#18202b';
        c.lines.forEach((l, n) => g.fillText(l, x + 10, y + 10 + n * 30));
        g.strokeStyle = '#d5dae2'; g.strokeRect(x, y, widths[i], height);
        x += widths[i];
      });
      y += height;
    };
    const table = async (head, rows, widths, banner) => {
      const headRow = layout(head.map(text => ({ text, bold: true })), widths);
      const laid = rows.map(r => layout(r, widths));
      const start = () => {
        if (banner) { g.fillStyle = '#2457e6'; g.fillRect(M, y, W - M * 2, 52); font(26, true); g.fillStyle = '#fff'; g.fillText(banner, M + 16, y + 13); y += 52; }
        paint(headRow, '#eef3ff');
      };
      const need = (banner ? 52 : 0) + headRow.height + laid.reduce((a, r) => a + r.height, 0);
      // 한 학생의 표가 한 쪽에 들어가면 중간에서 끊지 않는다
      if ((y + need > H - M && need <= H - M * 2) || y + 220 > H - M) await newPage();
      start();
      for (const r of laid) {
        if (y + r.height > H - M && y > M + 200) { await newPage(); start(); }
        paint(r);
      }
      y += 36;
    };

    await newPage();
    font(40, true); g.fillStyle = '#18202b'; g.fillText('학교생활기록부 점검표', M, y); y += 60;
    font(21); g.fillStyle = '#66717f';
    g.fillText('필수: 반드시 수정 / 검토: 담임·교과 확인. 지난 학년도 기록은 정정 절차를 확인하세요. 결과는 초안입니다.', M, y); y += 50;
    const count = (s, sev) => s.findings.filter(f => f.severity === sev).length;
    await table(['학번', '필수', '검토', '확인할 쪽'], students.map(s => [
      { text: s.id, bold: true }, { text: `${count(s, '필수')}`, color: '#c02626' }, { text: `${count(s, '검토')}`, color: '#9a6b00' },
      { text: [[...new Set(s.findings.map(f => f.page))].sort((a, b) => a - b).map(p => `${p}/${s.pages}`).join(', ') || '수정 사항 없음', s.error && `AI 점검 실패: ${s.error}`].filter(Boolean).join('\n') },
    ]), [260, 140, 140, 1074]);

    let first = true;
    for (const s of students.filter(s => s.findings.length)) {
      if (first) { await newPage(); first = false; }
      await table(['쪽', '구분', '영역', '현재', '수정', '이유'], s.findings.map(f => [
        { text: `${f.page}/${s.pages}` }, { text: f.severity, bold: true, color: f.severity === '필수' ? '#c02626' : '#9a6b00' },
        { text: f.area }, { text: f.current, color: '#66717f' }, { text: f.fixed, bold: true }, { text: f.reason },
      ]), [90, 90, 200, 474, 420, 340], `학번 ${s.id}`);
    }
    await flush();
    return build(pages);
  }

  return { fromCanvas, build, download, report };
})();
