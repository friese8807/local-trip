#!/usr/bin/env node
/* 데스크톱 미리보기 — 앱(index.html)을 아이폰 모양 틀에 넣어 HTML 한 장으로 만든다.
 * Claude 데스크톱 오른쪽 패널(또는 브라우저)에서 열면 탭·시트를 실제처럼 눌러 볼 수 있다. 서버 대신 가짜 일정(tests/fake-gas.cjs)을 쓴다.
 *
 *   node tests/preview.cjs [--now 2026-12-03T07:40] [--cals 파일.cjs] [--dark] [--out 파일.html] [--dv A]
 *
 *   --now   한국 시각 (앱과 가짜 서버가 이 시각이라고 믿음, 비우면 지금)
 *   --cals  가짜 캘린더 파일 (fixtures.cjs 모양) — 특정 상황 재현
 *   --out   만들 파일 (기본: 운영체제 임시 폴더) — 저장소 안에 만들지 않기 */
const fs = require('fs'), os = require('os'), path = require('path');
const gas = require('./fake-gas.cjs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16);
const now = arg('now', kst), calsFile = arg('cals'), dark = !!arg('dark', false), dv = arg('dv');
const out = arg('out', path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'local-trip-')), 'preview.html'));

const server = gas({ now, ...(calsFile ? { cals: require(path.resolve(calsFile))(gas.event) } : {}) });
const DATA = { load: server.load_(), widget: server.widget_() };
const app = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

/* 앱보다 먼저 도는 흉내: 시계 고정 · 저장소(메모리) · 서비스 워커 끔 · 서버 요청은 가짜 일정으로 */
const shim = `<script>(() => {
  const NOW = new Date(${JSON.stringify(now)} + ':00+09:00').getTime(), RD = Date, T0 = RD.now();
  window.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(NOW + (RD.now() - T0)); } static now() { return NOW + (RD.now() - T0); } };
  const mem = {}, st = { getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, clear: () => { for (const k in mem) delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
  try { Object.defineProperty(window, 'localStorage', { value: st, configurable: true }); } catch (e) {}
  st.setItem('local-trip.srv', JSON.stringify('https://srv.test/exec')); st.setItem('local-trip.tok', JSON.stringify('tok'));
  try { Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true }); } catch (e) {}
  ${dv ? `window.__DV = ${JSON.stringify(dv)};` : ''}
  const D = ${JSON.stringify(DATA)};
  const ok = d => new Response(JSON.stringify({ ok: true, data: d }), { headers: { 'Content-Type': 'application/json' } });
  const F = window.fetch.bind(window);
  window.fetch = async (u, o) => { u = String(u && u.url || u);
    if (u.startsWith('https://srv.test')) { const b = JSON.parse((o && o.body) || '{}');
      return b.action === 'widget' ? ok(D.widget) : b.action === 'arrival' ? ok({ list: [], at: '' }) : b.action === 'load' || !b.action ? ok(D.load) : ok({}); }
    if (/version\\.txt/.test(u)) return new Response('preview');
    if (!/^https?:/.test(u)) return new Response('', { status: 404 });   // 저장소 안 파일(위젯 로더 등)은 미리보기에서 없음
    try { return await F(u, o); } catch (e) { return new Response('', { status: 404 }); } };
})();</script>`;
const inner = app.replace(/<head>/i, '<head>' + shim);

const page = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>지방 출장 미리보기</title>
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:10px;padding:18px 10px;box-sizing:border-box;
  background:${dark ? '#0d1117' : '#e9eef5'};font:13px/1.4 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Pretendard',sans-serif;color:${dark ? '#c9d1d9' : '#3c4a5c'}}
.cap{font-weight:700}.cap small{font-weight:500;opacity:.75;margin-left:6px}
.phone{width:min(390px,94vw);aspect-ratio:390/844;border-radius:54px;padding:12px;background:#111;box-shadow:0 18px 50px rgba(0,0,0,.28),inset 0 0 0 2px #333;position:relative}
.phone::before{content:'';position:absolute;top:22px;left:50%;transform:translateX(-50%);width:120px;height:34px;border-radius:20px;background:#000;z-index:2}
.scr{width:100%;height:100%;border-radius:42px;overflow:hidden;background:${dark ? '#0f1722' : '#d6e6f5'};display:flex;flex-direction:column}
.sb{height:50px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:6px 30px 0;font-weight:700;font-size:15px;color:${dark ? '#fff' : '#111'}}
iframe{width:100%;flex:1;border:0;background:#fff;display:block}
</style></head><body>
<div class="cap">지방 출장 · 미리보기<small>${now.replace('T', ' ')} 기준 · 예시 일정${dark ? ' · 어두운 화면' : ''}</small></div>
<div class="phone"><div class="scr"><div class="sb"><span>${now.slice(11)}</span><span>LTE ▮▮▮</span></div><iframe title="앱 미리보기" srcdoc="${inner.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe></div></div>
</body></html>`;
fs.writeFileSync(out, page);
console.log(out);
