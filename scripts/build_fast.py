#!/usr/bin/env python3
"""빠른 환승 자료를 Code.gs 안에 넣는다 (서버 배포가 Code.gs 한 파일만 올리므로 자료도 그 안에).

  python3 scripts/build_fast.py <빠른환승.csv> <역사표준데이터.xlsx>

  - 빠른환승.csv : data.go.kr 15151816 '국토교통부_철도역 빠른 환승 정보' (CP949)
  - 역사표준데이터.xlsx : '전국도시철도역사정보표준데이터' (역 이름·노선·위경도)
Code.gs 의 `/* FAST_DATA 시작 */ … /* FAST_DATA 끝 */` 사이를 새로 쓴다. 자료가 바뀌면(1년에 한두 번) 다시 돌린다.
"""
import csv, io, json, re, sys, pathlib
import openpyxl

ROOT = pathlib.Path(__file__).resolve().parent.parent
csv_path, xlsx_path = sys.argv[1], sys.argv[2]

def nm(s):
    """역 이름 맞추기: 괄호·'역'·빈칸 빼기 (부전(부산시민공원) → 부전, 서울역 → 서울)"""
    s = re.sub(r'\(.*?\)', '', str(s or '')).strip()
    s = re.sub(r'\s+', '', s)
    return re.sub(r'역$', '', s) if len(s) > 2 else s

# 역사 표준데이터의 노선 이름 → 빠른환승 자료의 '운영기관|노선' (같은 열차가 다니는 노선끼리 묶음)
XL = {
    '1호선': '서울교통공사|1호선', '2호선': '서울교통공사|2호선', '3호선': '서울교통공사|3호선', '4호선': '서울교통공사|4호선',
    '5호선': '서울교통공사|5호선', '6호선': '서울교통공사|6호선', '7호선': '서울교통공사|7호선', '8호선': '서울교통공사|8호선',
    '경부선': '한국철도공사|1호선', '경원선': '한국철도공사|1호선', '경인선': '한국철도공사|1호선', '장항선': '한국철도공사|1호선',
    '일산선': '한국철도공사|3호선', '안산과천선': '한국철도공사|4호선', '진접선': '한국철도공사|4호선',
    '분당선': '한국철도공사|수인분당', '수인선': '한국철도공사|수인분당', '경의중앙선': '한국철도공사|경의중앙',
    '경춘선': '한국철도공사|경춘', '경강선': '한국철도공사|경강', '동해선': '한국철도공사|동해', '대경선': '한국철도공사|대경선',
    '인천국제공항선': '공항철도주식회사|공항철도', '서울 도시철도 9호선': '서울시메트로9호선주식회사|9호선',
    '수도권  도시철도 9호선': '서울시메트로9호선주식회사|9호선', '신분당선': '네오트랜스주식회사|신분당선',
    '우이신설선': '우이신설경전철주식회사|우이신설', '의정부': '의정부경량전철주식회사|의정부경전철',
    '에버라인': '용인경량전철주식회사|용인에버라인', '인천지하철 1호선': '인천교통공사|인천1호선',
    '인천지하철 2호선': '인천교통공사|인천2호선', '도시철도 7호선': '인천교통공사|7호선',
    '부산 도시철도 1호선': '부산교통공사|1호선', '부산 도시철도 2호선': '부산교통공사|2호선',
    '부산 도시철도 3호선': '부산교통공사|3호선', '부산 경량도시철도 4호선': '부산교통공사|4호선',
    '부산김해경전철': '부산김해경전철주식회사|부산김해경전철', '대구 도시철도 1호선': '대구교통공사|1호선',
    '대구 도시철도 2호선': '대구교통공사|2호선', '대구 도시철도 3호선': '대구교통공사|3호선',
    '자기부상철도': '인천국제공항공사|자기부상', '수도권 광역철도 8호선': '서울교통공사|8호선',
}

# 노선 번호 (자료를 짧게): '지역|노선' → 숫자. 같은 노선을 운영기관별로 나눈 것(서울역 1호선=서울교통공사, 수원 1호선=코레일)은 하나로
def region(op, ln=''): return '부산' if '부산' in op or ln in ('동해', '동해선') else '대구' if '대구' in op or ln == '대경선' else '수도권'
lines, lid = [], {}
def L(k):
    op, ln = k.split('|'); k = region(op, ln) + '|' + ln
    if k not in lid: lid[k] = len(lines); lines.append(k)
    return lid[k]

# 역: 이름 → [위도, 경도, 노선번호…]. 부산·대구 역은 '부산|시청'처럼 지역을 붙인다 (서울 시청과 겹치지 않게)
def key(region_, n): return n if region_ == '수도권' else region_ + '|' + n
st = {}
wb = openpyxl.load_workbook(xlsx_path, read_only=True)
for r in list(wb.active.iter_rows(values_only=True))[1:]:
    n, ln, lat, lon = nm(r[1]), r[3], r[9], r[10]
    if not n or ln not in XL or lat is None: continue
    i = L(XL[ln])
    s = st.setdefault(key(lines[i].split('|')[0], n), [round(float(lat), 4), round(float(lon), 4)])
    if i not in s[2:]: s.append(i)

# 빠른환승 줄: [노선, 역, 종착역, 갈아탈 노선, 갈아탄 뒤 첫 역, '칸-문']
raw = pathlib.Path(csv_path).read_bytes()
try: text = raw.decode('utf-8-sig')
except UnicodeDecodeError: text = raw.decode('cp949')
rows, seen = [], set()
for r in list(csv.reader(io.StringIO(text)))[1:]:
    if len(r) < 10 or not r[8].strip(): continue
    op, ln, s, term, op2, ln2, after, _, car, door = [x.strip() for x in r[:10]]
    rg = region(op, ln)
    row = [L(op + '|' + ln), key(rg, nm(s)), key(rg, nm(term)) if term else '', L(op2 + '|' + ln2), key(rg, nm(after)) if after else '', f'{car}-{door}' if door else car]
    if json.dumps(row) in seen: continue
    seen.add(json.dumps(row)); rows.append(row)

missing = sorted({lines[r[0]] for r in rows} - {lines[i] for s in st.values() for i in s[2:]})
data = {'L': lines, 'S': st, 'F': rows}
js = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
block = ('/* FAST_DATA 시작 — scripts/build_fast.py 가 만든다. 손으로 고치지 않기.\n'
         ' *  L: 노선(지역|노선), S: 역 이름(부산·대구는 "부산|서면") → [위도, 경도, 노선번호…], F: [노선, 역, 종착역, 갈아탈 노선, 갈아탄 뒤 첫 역, 칸-문] */\n'
         f'var FAST_DATA_ = {js};\n/* FAST_DATA 끝 */')
code = (ROOT / 'Code.gs').read_text(encoding='utf-8')
if '/* FAST_DATA 시작' in code:
    code = re.sub(r'/\* FAST_DATA 시작.*?/\* FAST_DATA 끝 \*/', lambda m: block, code, flags=re.S)
else:
    code = code.rstrip() + '\n\n' + block + '\n'
(ROOT / 'Code.gs').write_text(code, encoding='utf-8')
print(f'노선 {len(lines)} · 역 {len(st)} · 빠른환승 {len(rows)}줄 · {len(js) // 1024}KB')
if missing: print('역 자료에 없는 노선(방향 판단 못 함):', ', '.join(missing))
