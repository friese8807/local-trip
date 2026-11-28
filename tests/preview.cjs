#!/usr/bin/env node
/* 데스크톱 미리보기 — 앱(index.html, 작업 중인 최신 코드)을 아이폰 모양 틀에 넣어 HTML 한 장으로 만든다.
 * Claude 데스크톱 오른쪽 패널(눈 아이콘 = 미리보기)이나 브라우저에서 열면 탭·시트를 실제처럼 눌러 볼 수 있다.
 *
 *   node tests/preview.cjs [--out 파일.html] [--dv A]                       실제 데이터: 미리보기의 설정 탭에서 서버 주소·연결 암호로 한 번 연결
 *   node tests/preview.cjs --demo [--now 2026-12-03T07:40] [--cals 파일.cjs]  예시 일정(tests/fake-gas.cjs)
 *
 *   연결 암호는 미리보기 안(그 패널의 저장소)에만 남고 이 파일·저장소·채팅에는 들어가지 않는다.
 *   --now   한국 시각 (앱과 가짜 서버가 이 시각이라고 믿음, 비우면 지금)
 *   --cals  가짜 캘린더 파일 (fixtures.cjs 모양) — 특정 상황 재현
 *   --out   만들 파일 (기본: 운영체제 임시 폴더) — 저장소 안에 만들지 않기 */
const fs = require('fs'), os = require('os'), path = require('path');
const gas = require('./fake-gas.cjs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16);
const demo = !!arg('demo', false) || !!arg('cals') || !!arg('now');
const now = arg('now', kst), calsFile = arg('cals'), dark = !!arg('dark', false), dv = arg('dv');
const out = arg('out', path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'local-trip-')), 'preview.html'));

const server = demo ? gas({ now, ...(calsFile ? { cals: require(path.resolve(calsFile))(gas.event) } : {}) }) : null;
const DATA = demo ? { load: server.load_(), widget: server.widget_() } : null;
const app = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

/* 앱보다 먼저 도는 흉내: 시계 고정 · 저장소(메모리) · 서비스 워커 끔 · 서버 요청은 가짜 일정으로 */
/* 앱보다 먼저 도는 준비. 공통: 서비스 워커 끔(미리보기는 늘 최신 코드), version.txt·저장소 안 파일 요청은 조용히 넘김 */
const common = `
  try { Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true }); } catch (e) {}
  /* 주간·야간: 바깥 미리보기 페이지가 postMessage 로 알려 주면 앱 CSS 의 (prefers-color-scheme) 규칙을 직접 켜고 끔 */
  let MODE = '', RULES = null;   // [규칙, 어두운 화면 규칙인가] — 처음 한 번 모아 둠 (바꾼 뒤엔 원래 조건 글이 사라짐)
  const theme = () => { if (!MODE) return;
    if (!RULES) { RULES = []; const walk = rules => { for (const r of rules) {
        if (r.media && /prefers-color-scheme/.test(r.media.mediaText)) RULES.push([r, /dark/.test(r.media.mediaText)]);
        else if (r.cssRules) walk(r.cssRules); } };
      for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch (e) {} } }
    RULES.forEach(([r, dk]) => { r.media.mediaText = (dk === (MODE === 'dark')) ? 'all' : 'not all'; });
    document.documentElement.style.colorScheme = MODE; };
  addEventListener('message', e => { if (e.data && e.data.previewMode) { MODE = e.data.previewMode; theme(); } });
  /* 휴대폰처럼: 스크롤 막대 숨김 + 마우스로 누른 채 끌어서 위아래로 (살짝 누르면 그냥 누르기) */
  addEventListener('DOMContentLoaded', () => { const st = document.createElement('style');
    st.textContent = '*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}html,body{cursor:grab}';
    document.head.appendChild(st); });
  const scroller = el => { for (; el && el !== document.documentElement; el = el.parentElement) { const cs = getComputedStyle(el);
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) return el; }
    return document.scrollingElement; };
  let drag = null, moved = false;
  addEventListener('mousedown', e => { if (e.button || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const el = scroller(e.target); drag = { el, x: e.clientX, y: e.clientY, t: el.scrollTop, l: el.scrollLeft, vy: 0, ly: e.clientY, lt: performance.now() }; moved = false; }, true);
  addEventListener('mousemove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 6) return; moved = true; document.documentElement.style.cursor = 'grabbing';
    drag.el.scrollTop = drag.t - dy; drag.el.scrollLeft = drag.l - dx;
    const now = performance.now(); drag.vy = (e.clientY - drag.ly) / Math.max(1, now - drag.lt); drag.ly = e.clientY; drag.lt = now; e.preventDefault(); }, true);
  addEventListener('mouseup', () => { if (!drag) return; const d = drag; drag = null; document.documentElement.style.cursor = '';
    if (moved) { let v = d.vy * 16; const glide = () => { if (Math.abs(v) < .5) return; d.el.scrollTop -= v; v *= .92; requestAnimationFrame(glide); }; glide(); } }, true);
  addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  addEventListener('DOMContentLoaded', () => { theme(); parent.postMessage({ previewReady: 1 }, '*'); });
  ${dv ? `window.__DV = ${JSON.stringify(dv)};` : ''}
  const F = window.fetch.bind(window), local = u => /version\\.txt/.test(u) ? Promise.resolve(new Response('preview')) : !/^https?:/.test(u) ? Promise.resolve(new Response('', { status: 404 })) : null;`;
const shim = demo ? `<script>(() => {${common}
  const NOW = new Date(${JSON.stringify(now)} + ':00+09:00').getTime(), RD = Date, T0 = RD.now();
  window.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(NOW + (RD.now() - T0)); } static now() { return NOW + (RD.now() - T0); } };
  const mem = {}, st = { getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, clear: () => { for (const k in mem) delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
  try { Object.defineProperty(window, 'localStorage', { value: st, configurable: true }); } catch (e) {}
  st.setItem('local-trip.srv', JSON.stringify('https://srv.test/exec')); st.setItem('local-trip.tok', JSON.stringify('tok'));
  const D = ${JSON.stringify(DATA)};
  const ok = d => new Response(JSON.stringify({ ok: true, data: d }), { headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (u, o) => { u = String(u && u.url || u);
    if (u.startsWith('https://srv.test')) { const b = JSON.parse((o && o.body) || '{}');
      return b.action === 'widget' ? ok(D.widget) : b.action === 'arrival' ? ok({ list: [], at: '' }) : b.action === 'load' || !b.action ? ok(D.load) : ok({}); }
    return local(u) || F(u, o).catch(() => new Response('', { status: 404 })); };
})();</script>` : `<script>(() => {${common}
  /* 실제 데이터: 저장소가 막혀 있으면(패널에 따라) 이 화면을 여는 동안만 기억 */
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); } catch (e) {
    const mem = {}; Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, clear() {}, key: () => null, length: 0 } }); }
  window.fetch = (u, o) => { const s = String(u && u.url || u); return local(s) || F(u, o); };
})();</script>`;
const inner = app.replace(/<head>/i, '<head>' + shim);

const page = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>지방 출장 미리보기</title>
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:10px;padding:14px 10px;box-sizing:border-box;
  background:#e9eef5;font:13px/1.4 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Pretendard',sans-serif;color:#3c4a5c;transition:background .25s,color .25s}
body.dk{background:#0d1117;color:#c9d1d9}
.mode{display:flex;gap:4px;background:rgba(127,127,127,.18);border-radius:999px;padding:4px}
.mode button{border:0;border-radius:999px;padding:7px 16px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;background:transparent;color:inherit}
.mode button.on{background:#fff;color:#1b2a3c;box-shadow:0 1px 4px rgba(0,0,0,.18)}body.dk .mode button.on{background:#2b3442;color:#fff}
.cap{font-weight:700}.cap small{font-weight:500;opacity:.75;margin-left:6px}
.phone{width:min(390px,94vw);aspect-ratio:390/844;border-radius:54px;padding:12px;background:#111;box-shadow:0 18px 50px rgba(0,0,0,.28),inset 0 0 0 2px #333;position:relative}
.phone::before{content:'';position:absolute;top:22px;left:50%;transform:translateX(-50%);width:120px;height:34px;border-radius:20px;background:#000;z-index:2}
.scr{width:100%;height:100%;border-radius:42px;overflow:hidden;background:#d6e6f5;display:flex;flex-direction:column}
.sb{height:50px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:6px 30px 0;font-weight:700;font-size:15px;color:#111}
body.dk .scr{background:#0f1722}body.dk .sb{color:#fff}
iframe{width:100%;flex:1;border:0;background:#fff;display:block}
</style></head><body>
<div class="mode" role="group" aria-label="화면 모드"><button type="button" data-m="light">☀️ 주간</button><button type="button" data-m="dark">🌙 야간</button></div>
<div class="cap">지방 출장 · 미리보기<small>${demo ? now.replace('T', ' ') + ' 기준 · ' + (calsFile ? '캘린더 스냅숏' : '예시 일정') : '실제 데이터 · 처음 한 번 설정 탭에서 서버 연결'}${dark ? ' · 어두운 화면' : ''}</small></div>
<div class="phone"><div class="scr"><div class="sb"><span>${demo ? now.slice(11) : '지방 출장'}</span><span>LTE ▮▮▮</span></div><iframe title="앱 미리보기" srcdoc="${inner.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe></div></div>
<script>
/* 주간·야간: 앱 CSS 의 (prefers-color-scheme) 규칙을 직접 켜고 꺼서 기기 설정과 상관없이 바로 바꿈 */
(() => {
  const fr = document.querySelector('iframe'), K = 'local-trip-preview-mode';
  let mode = ${JSON.stringify(dark ? 'dark' : 'light')}; try { mode = localStorage.getItem(K) || mode; } catch (e) {}
  const apply = () => {
    document.body.classList.toggle('dk', mode === 'dark');
    document.querySelectorAll('.mode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    try { fr.contentWindow.postMessage({ previewMode: mode }, '*'); } catch (e) {}
  };
  addEventListener('message', e => { if (e.data && e.data.previewReady) apply(); });
  document.querySelectorAll('.mode button').forEach(b => b.onclick = () => { mode = b.dataset.m; try { localStorage.setItem(K, mode); } catch (e) {} apply(); });
  fr.addEventListener('load', () => { apply(); setTimeout(apply, 300); });
  apply();
})();
</script>
</body></html>`;
fs.writeFileSync(out, page);
console.log(out);
