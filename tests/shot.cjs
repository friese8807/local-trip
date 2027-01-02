#!/usr/bin/env node
/* 화면 사진 찍기 — 가짜 서버(tests/fake-gas.cjs 일정)를 붙여 원하는 날짜·시각의 앱 화면을 아이폰 크기로 찍는다.
 *
 *   node tests/shot.cjs --now 2026-12-03T07:40 [--day 2026-12-03] [--leg "2026-12-03|3"] [--tab plan|trips|set]
 *                       [--scroll 400] [--dark] [--dv A] [--out 폴더]
 *
 *   --now    한국 시각 (앱과 서버가 모두 이 시각이라고 믿음)
 *   --day    출장 화면에서 고를 날짜 칩
 *   --leg    열 상세 시트 '날짜|순번' (순번은 그날 일정 0부터, 추천 지하철 포함)
 *   --scroll 화면을 이만큼 내려서 찍기
 *   --dv     시안 스위치 window.__DV 값 (/mockup 할 때)
 *   --click  찍기 전에 누를 곳(선택자), --clicks n 번
 *   --sheet  열 시트 (mates·edit 등 openSheet 이름)
 *   --cals   가짜 캘린더 파일(.cjs, fixtures.cjs 와 같은 모양) — 실제 상황 재현용
 *   --out    사진 폴더 (기본: 운영체제 임시 폴더) — 저장소 안에 찍지 않는다(사진이 커밋에 섞임)
 *
 * 필요: npm i (playwright) · 처음 한 번 npx playwright install chromium */
const { chromium, devices } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const gas = require('./fake-gas.cjs');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const now = arg('now', '2026-12-03T07:40'), day = arg('day'), leg = arg('leg'), tab = arg('tab', 'plan');
const dv = arg('dv'), sheet = arg('sheet');
const out = arg('out', fs.mkdtempSync(path.join(os.tmpdir(), 'local-trip-'))), dark = !!arg('dark', false), scroll = +arg('scroll', 0);

(async () => {
  const calsFile = arg('cals');   // --cals 파일.cjs : (E) => 캘린더 묶음 (fixtures.cjs 모양) — 특정 상황 재현용
  const server = gas({ now, ...(calsFile ? { cals: require(path.resolve(calsFile))(gas.event) } : {}), ...(arg('tt') ? { tt: require(path.resolve(arg('tt'))) } : {}) });   // --tt 파일.json: 지하철 시간표 흉내
  const load = JSON.stringify({ ok: true, data: server.load_() });
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 14'], colorScheme: dark ? 'dark' : 'light', timezoneId: 'Asia/Seoul' });   // 컨테이너가 UTC 여도 한국 날짜로
  const p = await c.newPage();
  await p.route('https://app.test/**', r => r.request().url().endsWith('sw.js') ? r.abort() : r.fulfill({ body: html, contentType: 'text/html' }));
  await p.route('https://srv.test/**', r => {
    const body = JSON.parse(r.request().postData() || '{}');
    if (body.action === 'widget') return r.fulfill({ body: JSON.stringify({ ok: true, data: server.widget_() }), contentType: 'application/json' });
    if (body.action === 'arrival') {   // 기흥역은 가짜 열차 몇 대(노선 띠 모양 보기용), 다른 역은 빈 목록
      const A = (line, msg, at, cd, away, updn, exp) => ({ line, msg, at, cd, away, sec: away * 120, updn, exp: !!exp, sid: '1075', no: line + at });
      const list = body.station === '기흥' ? [A('왕십리행 - 신갈방면', '[2]번째 전역 (청명)', '청명', 99, 2, '상행'), A('청량리행 - 신갈방면', '[5]번째 전역 (매탄권선)', '매탄권선', 99, 5, '상행', 1),
        A('인천행 - 상갈방면', '전역 출발', '신갈', 3, 1, '하행'), A('고색행 - 상갈방면', '[3]번째 전역 (보정)', '보정', 99, 3, '하행')] : [];
      return r.fulfill({ body: JSON.stringify({ ok: true, data: { list, at: now.slice(11) } }), contentType: 'application/json' });
    }
    return r.fulfill({ body: load, contentType: 'application/json' });
  });
  if (dv) await p.addInitScript(v => { window.__DV = v; }, dv);
  await p.addInitScript(n => {
    const T = new Date(n + ':00+09:00').getTime(), D = Date;
    Date = class extends D { constructor(...a) { a.length ? super(...a) : super(T); } static now() { return T; } };
    localStorage.setItem('local-trip.srv', JSON.stringify('https://srv.test/exec'));
    localStorage.setItem('local-trip.tok', JSON.stringify('tok'));
  }, now);
  p.on('pageerror', e => { if (!/ServiceWorker/.test(e.message)) console.log('앱 오류:', e.message); });   // sw.js 는 일부러 막음
  await p.goto('https://app.test/index.html'); await p.waitForTimeout(1500);
  if (tab !== 'plan') { await p.click(`[data-tab="${tab}"]`); await p.waitForTimeout(400); }
  if (day) { await p.click(`[data-day="${day}"]`); await p.waitForTimeout(400); }
  for (let i = 0, k = arg('click'); k && i < +arg('clicks', 1); i++) { await p.click(k); await p.waitForTimeout(300); }   // --click 선택자 [--clicks n]: 찍기 전에 눌러 봄 (달력 ‹ 등)
  if (scroll) await p.evaluate(y => { document.getElementById('sc').scrollTop = y; }, scroll);
  if (leg) { await p.evaluate(k => legSheet(k), leg); await p.waitForTimeout(600); }
  if (sheet) { await p.evaluate(k => openSheet(k), sheet); await p.waitForTimeout(600); }
  const file = path.join(out, `shot-${now.replace(/[:T]/g, '')}${day ? '-' + day.slice(5) : ''}${leg ? '-leg' : ''}${dark ? '-dark' : ''}${dv ? '-' + dv : ''}${sheet ? '-' + sheet : ''}${tab !== 'plan' ? '-' + tab : ''}${scroll ? '-s' + scroll : ''}.png`);
  await p.screenshot({ path: file });
  console.log(file);
  await b.close();
})();
