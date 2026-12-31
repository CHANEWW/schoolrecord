# 시험용 가짜 생기부 (모든 인물·학교는 지어낸 것). 사용: python3 test/make-sample.py
import base64, pathlib, subprocess, tempfile, zlib, struct
here = pathlib.Path(__file__).resolve().parent

def png():
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    raw = b''.join(b'\0' + bytes([200, 120, 90]) * 30 for _ in range(40))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 30, 40, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

photo = 'data:image/png;base64,' + base64.b64encode(png()).decode()
t = lambda x, y, s: f'<div style="left:{x}pt;top:{y}pt">{s}</div>'

def student(name, sex, rrn, addr, cls, num, texts):
    foot = t(40, 800, f'가람중학교/2026.12.31/192.168.*.*/박교사') + t(420, 800, f'반 {cls} 번호 {num} 성명 {name}')
    one = [t(230, 30, '학교생활기록부'), f'<img src="{photo}" style="left:480pt;top:40pt;width:60pt;height:80pt">',
           t(60, 70, '학년'), t(120, 70, '학과'), t(200, 70, '반'), t(250, 70, '번호'), t(320, 70, '담임성명'),
           t(63, 88, '1'), t(202, 88, '2'), t(255, 88, '7'), t(325, 88, '이선생'),
           t(63, 104, '2'), t(202, 104, cls), t(255, 104, num), t(325, 104, '박교사'),
           t(40, 150, '학생정보'), t(120, 140, f'성명 : {name}'), t(260, 140, f'성별 : {sex}'), t(360, 140, f'주민등록번호 : {rrn}'), t(120, 156, f'주소 : {addr}'),
           t(40, 200, '1. 인적·학적사항'), t(60, 220, '2025년 03월 02일 가람중학교 제1학년 입학'),
           t(40, 260, '3. 수상경력'), t(60, 280, '교내 독서 대회 최우수상'), foot]
    two = [t(40, 40, '5. 창의적 체험활동상황')] + [t(60, 65 + i * 18, s) for i, s in enumerate(texts)] + [foot]
    return ''.join(f'<section>{"".join(p)}</section>' for p in (one, two))

html = '<!DOCTYPE html><meta charset="utf-8"><style>@page{size:595pt 842pt;margin:0}body{margin:0;font:10pt "Apple SD Gothic Neo"}section{position:relative;width:595pt;height:841pt;page-break-after:always;overflow:hidden}section>*{position:absolute;white-space:nowrap}</style>'
html += student('김하늘', '여', '120101-4123456', '서울특별시 가상구 시험로 1', '4', '7', [
    '학급 회의에서 의견을 조리 있게 발표하고 유튜브 자료를 활용함.',
    '과학 탐구 대회에 참가하여 PPT를 만들었다.', '김하늘은 모둠 활동에서 친구를 도움. 가람중학교 축제를 준비함.'])
html += student('최바다', '남', '120505-3123456', '서울특별시 가상구 시험로 2', '4', '21', [
    '환경 보호 캠페인에 성실하게 참여하는 태도를 보임.'])

with tempfile.TemporaryDirectory() as d:
    src = pathlib.Path(d, 's.html'); src.write_text(html, encoding='utf-8')
    subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '--headless', f'--user-data-dir={d}/profile', '--no-pdf-header-footer',
                    f'--print-to-pdf={here / "sample.pdf"}', src.as_uri()], check=True, capture_output=True, timeout=90)
print(here / 'sample.pdf')
